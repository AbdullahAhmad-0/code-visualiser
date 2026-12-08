use crate::models::{
    make_edge, make_entry, make_node, sanitize_id, truncate_preview, AnalysisResultIR,
    DiagnosticItem, ExecutionFrameIR, GraphEdgeIR, GraphNodeIR, KeyValueEntry, ProjectFileInput,
    SourceSpan,
};
use crate::scanner::normalize_path;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
struct PyScope {
    id: String,
    kind: String,
    parent_id: Option<String>,
    title: String,
    badge: String,
    indent: usize,
    start_line: usize,
    end_line: usize,
    entries: Vec<KeyValueEntry>,
    calls: Vec<(String, usize)>,
}

fn leading_spaces(line: &str) -> usize {
    line.chars()
        .take_while(|c| *c == ' ' || *c == '\t')
        .map(|c| if c == '\t' { 4 } else { 1 })
        .sum()
}

fn parse_def_signature(trimmed: &str) -> Option<(String, String, bool)> {
    let (is_async, rest) = if let Some(after) = trimmed.strip_prefix("async def ") {
        (true, after)
    } else if let Some(after) = trimmed.strip_prefix("def ") {
        (false, after)
    } else {
        return None;
    };

    let open_paren = rest.find('(')?;
    let name = rest[..open_paren].trim().to_string();
    let close_paren = rest.rfind(')')?;
    let params = rest[open_paren + 1..close_paren].trim().to_string();
    Some((name, params, is_async))
}

fn parse_class_header(trimmed: &str) -> Option<(String, String)> {
    let rest = trimmed.strip_prefix("class ")?;
    let end_name = rest.find(['(', ':']).unwrap_or(rest.len());
    let name = rest[..end_name].trim().to_string();
    let bases = if let (Some(open), Some(close)) = (rest.find('('), rest.rfind(')')) {
        if close > open {
            rest[open + 1..close].trim().to_string()
        } else {
            String::new()
        }
    } else {
        String::new()
    };
    Some((name, bases))
}

fn extract_calls_on_line(trimmed: &str) -> Vec<String> {
    let mut calls = Vec::new();
    let bytes = trimmed.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;
    while i < len {
        if bytes[i] == b'(' && i > 0 {
            let mut start = i;
            while start > 0 {
                let ch = bytes[start - 1] as char;
                if ch.is_ascii_alphanumeric() || ch == '_' || ch == '.' {
                    start -= 1;
                } else {
                    break;
                }
            }
            if start < i {
                let ident = &trimmed[start..i];
                let short = ident.rsplit('.').next().unwrap_or(ident);
                if !matches!(
                    short,
                    "if" | "elif" | "while" | "for" | "return" | "yield" | "assert" | "print" | "len" | "range" | "str" | "int" | "float" | "list" | "dict" | "set" | "tuple" | "bool" | "isinstance" | "super"
                ) && !short.is_empty()
                {
                    calls.push(short.to_string());
                }
            }
        }
        i += 1;
    }
    calls
}

fn parse_assignment(trimmed: &str) -> Option<(String, String)> {
    if trimmed.starts_with("if ")
        || trimmed.starts_with("elif ")
        || trimmed.starts_with("while ")
        || trimmed.starts_with("return ")
        || trimmed.starts_with("assert ")
        || trimmed.starts_with("def ")
        || trimmed.starts_with("class ")
    {
        return None;
    }
    let eq_idx = trimmed.find('=')?;
    if eq_idx == 0 {
        return None;
    }
    let before = trimmed.as_bytes()[eq_idx - 1];
    let after = trimmed.as_bytes().get(eq_idx + 1).copied();
    if matches!(before, b'!' | b'<' | b'>' | b'=') || after == Some(b'=') {
        return None;
    }

    let lhs_raw = trimmed[..eq_idx].trim();
    let lhs = lhs_raw.split(':').next().unwrap_or(lhs_raw).trim();
    if lhs.is_empty() || lhs.contains('(') || lhs.contains(' ') {
        return None;
    }
    let rhs = trimmed[eq_idx + 1..].trim();
    Some((lhs.to_string(), truncate_preview(rhs, 40)))
}

fn extract_python_imports(trimmed: &str) -> Vec<(String, String)> {
    let mut results = Vec::new();
    if let Some(rest) = trimmed.strip_prefix("import ") {
        for part in rest.split(',') {
            let clean = part.split(" as ").next().unwrap_or(part).trim();
            if !clean.is_empty() {
                results.push((clean.to_string(), format!("import {}", clean)));
            }
        }
    } else if let Some(rest) = trimmed.strip_prefix("from ") {
        if let Some((module_part, imported_part)) = rest.split_once(" import ") {
            let module = module_part.trim();
            let symbols = truncate_preview(imported_part.trim(), 36);
            if !module.is_empty() {
                results.push((module.to_string(), symbols));
            }
        }
    }
    results
}

pub fn analyze_python_single(file_path: &str, content: &str) -> AnalysisResultIR {
    let norm_path = normalize_path(file_path);
    let module_id = format!("py_mod_{}", sanitize_id(&norm_path));
    let file_name = norm_path.rsplit('/').next().unwrap_or(&norm_path).to_string();

    let mut scopes: Vec<PyScope> = vec![PyScope {
        id: module_id.clone(),
        kind: "module".to_string(),
        parent_id: None,
        title: file_name,
        badge: "module".to_string(),
        indent: 0,
        start_line: 1,
        end_line: content.lines().count().max(1),
        entries: Vec::new(),
        calls: Vec::new(),
    }];

    let mut scope_stack: Vec<usize> = vec![0];
    let mut pending_decorators: Vec<String> = Vec::new();
    let mut defined_names: HashMap<String, String> = HashMap::new();
    let mut diagnostics: Vec<DiagnosticItem> = Vec::new();
    let mut used_ids: HashSet<String> = HashSet::from([module_id.clone()]);

    for (idx, raw_line) in content.lines().enumerate() {
        let line_no = idx + 1;
        let trimmed = raw_line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }

        let indent = leading_spaces(raw_line);
        while scope_stack.len() > 1 {
            let top_idx = *scope_stack.last().unwrap();
            if indent <= scopes[top_idx].indent {
                scopes[top_idx].end_line = line_no.saturating_sub(1);
                scope_stack.pop();
            } else {
                break;
            }
        }

        if trimmed.starts_with('@') {
            pending_decorators.push(trimmed.to_string());
            continue;
        }

        let current_idx = *scope_stack.last().unwrap();

        let imports = extract_python_imports(trimmed);
        if !imports.is_empty() {
            for (module, detail) in imports {
                scopes[current_idx]
                    .entries
                    .push(make_entry(format!("import {}", module), detail, Some("import")));
            }
            pending_decorators.clear();
            continue;
        }

        if let Some((class_name, bases)) = parse_class_header(trimmed) {
            let parent_scope_id = scopes[current_idx].id.clone();
            let mut node_id = format!("py_cls_{}", sanitize_id(&class_name));
            if used_ids.contains(&node_id) {
                node_id = format!("{}_{}", node_id, line_no);
            }
            used_ids.insert(node_id.clone());

            let mut entries = Vec::new();
            if !bases.is_empty() {
                entries.push(make_entry("bases", bases, Some("inheritance")));
            }
            if !pending_decorators.is_empty() {
                entries.push(make_entry(
                    "decorators",
                    pending_decorators.join(", "),
                    Some("decorator"),
                ));
            }
            pending_decorators.clear();

            defined_names.insert(class_name.clone(), node_id.clone());
            scopes.push(PyScope {
                id: node_id,
                kind: "class".to_string(),
                parent_id: Some(parent_scope_id),
                title: class_name,
                badge: "class".to_string(),
                indent,
                start_line: line_no,
                end_line: line_no,
                entries,
                calls: Vec::new(),
            });
            scope_stack.push(scopes.len() - 1);
            continue;
        }

        if let Some((fn_name, params, is_async)) = parse_def_signature(trimmed) {
            let parent_scope_id = scopes[current_idx].id.clone();
            let is_method = scopes[current_idx].kind == "class";
            let kind = if is_method { "method" } else { "function" };
            let badge = if is_async {
                if is_method { "async method" } else { "async def" }
            } else if is_method {
                "method"
            } else {
                "function"
            };

            let mut node_id = format!("py_fn_{}_{}", sanitize_id(&fn_name), line_no);
            while used_ids.contains(&node_id) {
                node_id.push('_');
            }
            used_ids.insert(node_id.clone());

            let mut entries = Vec::new();
            if !params.is_empty() {
                entries.push(make_entry("params", format!("({})", params), Some("signature")));
            }
            if !pending_decorators.is_empty() {
                entries.push(make_entry(
                    "decorators",
                    pending_decorators.join(", "),
                    Some("decorator"),
                ));
            }
            pending_decorators.clear();

            defined_names.entry(fn_name.clone()).or_insert_with(|| node_id.clone());
            let title = if params.is_empty() {
                format!("{}()", fn_name)
            } else {
                format!("{}({})", fn_name, truncate_preview(&params, 24))
            };

            scopes.push(PyScope {
                id: node_id,
                kind: kind.to_string(),
                parent_id: Some(parent_scope_id),
                title,
                badge: badge.to_string(),
                indent,
                start_line: line_no,
                end_line: line_no,
                entries,
                calls: Vec::new(),
            });
            scope_stack.push(scopes.len() - 1);
            continue;
        }

        pending_decorators.clear();

        if let Some((var_name, val_preview)) = parse_assignment(trimmed) {
            scopes[current_idx]
                .entries
                .push(make_entry(var_name, val_preview, Some("variable")));
        }

        for call_name in extract_calls_on_line(trimmed) {
            scopes[current_idx].calls.push((call_name, line_no));
        }
    }

    if scopes.len() == 1 && scopes[0].entries.is_empty() {
        diagnostics.push(DiagnosticItem {
            file_path: norm_path.clone(),
            line: 1,
            message: "No top-level Python definitions, imports, or assignments detected.".to_string(),
            severity: "info".to_string(),
        });
    }

    let mut nodes: Vec<GraphNodeIR> = Vec::with_capacity(scopes.len());
    let mut edges: Vec<GraphEdgeIR> = Vec::new();
    let mut seen_edges: HashSet<String> = HashSet::new();

    for scope in &scopes {
        let table_title = match scope.kind.as_str() {
            "module" => "Module Scope",
            "class" => "Class Attributes",
            _ => "Variables & Params",
        };
        nodes.push(make_node(
            &scope.id,
            &scope.kind,
            scope.parent_id.clone(),
            &scope.title,
            Some(&scope.badge),
            Some(table_title),
            scope.entries.iter().take(18).cloned().collect(),
            if scope.parent_id.is_none() { "active" } else { "default" },
            Some(SourceSpan {
                file_path: norm_path.clone(),
                start_line: scope.start_line,
                end_line: Some(scope.end_line.max(scope.start_line)),
            }),
        ));

        if let Some(ref parent_id) = scope.parent_id {
            let edge_id = format!("def_{}_to_{}", parent_id, scope.id);
            if seen_edges.insert(edge_id.clone()) {
                edges.push(make_edge(
                    edge_id,
                    parent_id.clone(),
                    scope.id.clone(),
                    Some(format!("defines {}", scope.kind)),
                    None,
                    "default",
                ));
            }
        }
    }

    for scope in &scopes {
        for (callee, line_no) in &scope.calls {
            if let Some(target_id) = defined_names.get(callee) {
                if target_id != &scope.id {
                    let edge_id = format!("call_{}_to_{}", scope.id, target_id);
                    if seen_edges.insert(edge_id.clone()) {
                        edges.push(make_edge(
                            edge_id,
                            scope.id.clone(),
                            target_id.clone(),
                            Some("calls".to_string()),
                            Some(format!("L{}", line_no)),
                            "default",
                        ));
                    }
                }
            }
        }
    }

    let mut frames = Vec::new();
    for (step_idx, node) in nodes.iter().enumerate() {
        let mut frame_nodes = nodes.clone();
        for (i, n) in frame_nodes.iter_mut().enumerate() {
            n.state = if i == step_idx {
                "active".to_string()
            } else if i < step_idx {
                "completed".to_string()
            } else {
                "default".to_string()
            };
        }
        let mut active_edge_id = None;
        let mut frame_edges = edges.clone();
        for e in &mut frame_edges {
            if e.target_id == node.id {
                e.state = "active".to_string();
                e.animated = Some(true);
                active_edge_id = Some(e.id.clone());
                break;
            }
        }

        frames.push(ExecutionFrameIR {
            step_index: step_idx,
            active_node_id: Some(node.id.clone()),
            active_edge_id,
            nodes: frame_nodes,
            edges: frame_edges,
        });
    }

    AnalysisResultIR {
        view_mode: "static_ast".to_string(),
        frames,
        diagnostics,
    }
}

fn resolve_python_module(
    from_file: &str,
    import_spec: &str,
    path_lookup: &HashMap<String, String>,
) -> Option<String> {
    let norm_from = normalize_path(from_file);
    let mut base_parts: Vec<&str> = norm_from.split('/').collect();
    base_parts.pop();

    let leading_dots = import_spec.chars().take_while(|c| *c == '.').count();
    let rest = &import_spec[leading_dots..];

    let candidate_base = if leading_dots > 0 {
        for _ in 1..leading_dots {
            base_parts.pop();
        }
        let mut parts: Vec<String> = base_parts.into_iter().map(str::to_string).collect();
        if !rest.is_empty() {
            parts.extend(rest.split('.').map(str::to_string));
        }
        parts.join("/")
    } else {
        rest.replace('.', "/")
    };

    for suffix in [".py", "/__init__.py"] {
        let candidate = format!("{}{}", candidate_base, suffix);
        if let Some(found) = path_lookup.get(&candidate) {
            return Some(found.clone());
        }
    }
    None
}

pub fn analyze_python_project(files: &[ProjectFileInput]) -> AnalysisResultIR {
    let mut path_lookup: HashMap<String, String> = HashMap::new();
    for f in files {
        let norm = normalize_path(&f.path);
        path_lookup.insert(norm.clone(), norm);
    }

    let mut nodes: Vec<GraphNodeIR> = Vec::new();
    let mut edges: Vec<GraphEdgeIR> = Vec::new();
    let mut seen_edges: HashSet<String> = HashSet::new();

    for (idx, file) in files.iter().enumerate() {
        let norm = normalize_path(&file.path);
        let node_id = format!("py_file_{}", sanitize_id(&norm));
        let mut entries: Vec<KeyValueEntry> = Vec::new();
        let mut imports: Vec<String> = Vec::new();

        for raw_line in file.content.lines() {
            let trimmed = raw_line.trim();
            if trimmed.starts_with('#') || trimmed.is_empty() {
                continue;
            }
            for (module, _) in extract_python_imports(trimmed) {
                imports.push(module);
            }
            if let Some((cls, _)) = parse_class_header(trimmed) {
                entries.push(make_entry("class", cls, Some("symbol")));
            } else if let Some((func, params, _)) = parse_def_signature(trimmed) {
                if leading_spaces(raw_line) == 0 {
                    entries.push(make_entry(
                        "def",
                        format!("{}({})", func, truncate_preview(&params, 20)),
                        Some("symbol"),
                    ));
                }
            }
        }

        if entries.is_empty() {
            entries.push(make_entry(
                "lines",
                file.content.lines().count().max(1).to_string(),
                Some("metric"),
            ));
        }

        nodes.push(make_node(
            &node_id,
            "file",
            None,
            norm.clone(),
            Some("python"),
            Some("Exports & Symbols"),
            entries.into_iter().take(18).collect(),
            if idx == 0 { "active" } else { "default" },
            Some(SourceSpan {
                file_path: norm.clone(),
                start_line: 1,
                end_line: Some(file.content.lines().count().max(1)),
            }),
        ));

        for spec in imports {
            if let Some(target_path) = resolve_python_module(&norm, &spec, &path_lookup) {
                let target_id = format!("py_file_{}", sanitize_id(&target_path));
                let edge_id = format!("py_dep_{}_to_{}", node_id, target_id);
                if target_id != node_id && seen_edges.insert(edge_id.clone()) {
                    edges.push(make_edge(
                        edge_id,
                        node_id.clone(),
                        target_id,
                        Some("imports".to_string()),
                        Some(spec),
                        "default",
                    ));
                }
            }
        }
    }

    AnalysisResultIR {
        view_mode: "project_graph".to_string(),
        frames: vec![ExecutionFrameIR {
            step_index: 0,
            active_node_id: nodes.first().map(|n| n.id.clone()),
            active_edge_id: None,
            nodes,
            edges,
        }],
        diagnostics: Vec::new(),
    }
}
