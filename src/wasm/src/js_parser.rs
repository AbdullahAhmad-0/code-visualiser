use crate::models::{
    make_edge, make_entry, make_node, sanitize_id, truncate_preview, AnalysisResultIR,
    ExecutionFrameIR, GraphEdgeIR, GraphNodeIR, KeyValueEntry, ProjectFileInput, SourceSpan,
};
use crate::scanner::normalize_path;
use std::collections::{HashMap, HashSet};

fn extract_quoted_specifier(text: &str) -> Option<String> {
    for quote in ['\'', '"', '`'] {
        if let Some(start) = text.find(quote) {
            let after = &text[start + 1..];
            if let Some(end) = after.find(quote) {
                return Some(after[..end].to_string());
            }
        }
    }
    None
}

fn extract_js_imports_and_symbols(content: &str) -> (Vec<String>, Vec<KeyValueEntry>) {
    let mut imports = Vec::new();
    let mut entries = Vec::new();

    for raw_line in content.lines() {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() || trimmed.starts_with("//") || trimmed.starts_with("/*") {
            continue;
        }

        if trimmed.starts_with("import ") || trimmed.starts_with("export ") && trimmed.contains(" from ") {
            if let Some(idx) = trimmed.find(" from ") {
                if let Some(spec) = extract_quoted_specifier(&trimmed[idx + 6..]) {
                    imports.push(spec.clone());
                    entries.push(make_entry("import", spec, Some("module")));
                }
            } else if trimmed.starts_with("import ") {
                if let Some(spec) = extract_quoted_specifier(trimmed) {
                    imports.push(spec.clone());
                    entries.push(make_entry("import", spec, Some("side-effect")));
                }
            }
        }

        if let Some(req_idx) = trimmed.find("require(") {
            if let Some(spec) = extract_quoted_specifier(&trimmed[req_idx + 8..]) {
                imports.push(spec.clone());
                entries.push(make_entry("require", spec, Some("cjs")));
            }
        }

        let is_export = trimmed.starts_with("export ");
        let body = trimmed
            .strip_prefix("export default ")
            .or_else(|| trimmed.strip_prefix("export "))
            .unwrap_or(trimmed);

        if let Some(after) = body
            .strip_prefix("async function ")
            .or_else(|| body.strip_prefix("function "))
        {
            let name = after
                .split(['(', ' ', '<'])
                .next()
                .unwrap_or("")
                .trim();
            if !name.is_empty() {
                entries.push(make_entry(
                    if is_export { "export fn" } else { "function" },
                    format!("{}()", name),
                    Some("function"),
                ));
            }
        } else if let Some(after) = body.strip_prefix("class ") {
            let name = after
                .split([' ', '{', '<'])
                .next()
                .unwrap_or("")
                .trim();
            if !name.is_empty() {
                entries.push(make_entry(
                    if is_export { "export class" } else { "class" },
                    name,
                    Some("class"),
                ));
            }
        } else if is_export {
            for kw in ["const ", "let ", "var ", "type ", "interface "] {
                if let Some(after) = body.strip_prefix(kw) {
                    let name = after
                        .split(['=', ':', ' ', '<', ';'])
                        .next()
                        .unwrap_or("")
                        .trim();
                    if !name.is_empty() {
                        entries.push(make_entry(
                            format!("export {}", kw.trim()),
                            truncate_preview(name, 32),
                            Some("export"),
                        ));
                    }
                    break;
                }
            }
        }
    }

    (imports, entries)
}

fn resolve_js_module(
    from_file: &str,
    specifier: &str,
    available: &HashMap<String, String>,
) -> Option<String> {
    if !specifier.starts_with('.') {
        return None;
    }
    let norm_from = normalize_path(from_file);
    let mut parts: Vec<String> = norm_from.split('/').map(str::to_string).collect();
    parts.pop();

    for seg in specifier.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            parts.pop();
        } else {
            parts.push(seg.to_string());
        }
    }

    let base = parts.join("/");
    let exts = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"];
    for ext in exts {
        let candidate = format!("{}{}", base, ext);
        if let Some(found) = available.get(&candidate) {
            return Some(found.clone());
        }
    }
    for ext in [".ts", ".tsx", ".js", ".jsx", ".mjs"] {
        let candidate = format!("{}/index{}", base, ext);
        if let Some(found) = available.get(&candidate) {
            return Some(found.clone());
        }
    }
    None
}

pub fn analyze_js_project(files: &[ProjectFileInput]) -> AnalysisResultIR {
    let mut available: HashMap<String, String> = HashMap::new();
    for f in files {
        let norm = normalize_path(&f.path);
        available.insert(norm.clone(), norm);
    }

    let mut nodes: Vec<GraphNodeIR> = Vec::new();
    let mut edges: Vec<GraphEdgeIR> = Vec::new();
    let mut seen_edges: HashSet<String> = HashSet::new();

    for (idx, file) in files.iter().enumerate() {
        let norm = normalize_path(&file.path);
        let node_id = format!("js_file_{}", sanitize_id(&norm));
        let (imports, mut entries) = extract_js_imports_and_symbols(&file.content);

        if entries.is_empty() {
            entries.push(make_entry(
                "lines",
                file.content.lines().count().max(1).to_string(),
                Some("metric"),
            ));
        }

        let badge = if norm.ends_with(".ts") || norm.ends_with(".tsx") {
            "typescript"
        } else {
            "javascript"
        };

        nodes.push(make_node(
            &node_id,
            "file",
            None,
            norm.clone(),
            Some(badge),
            Some("Imports & Exports"),
            entries.into_iter().take(18).collect(),
            if idx == 0 { "active" } else { "default" },
            Some(SourceSpan {
                file_path: norm.clone(),
                start_line: 1,
                end_line: Some(file.content.lines().count().max(1)),
            }),
        ));

        for spec in imports {
            if let Some(target_path) = resolve_js_module(&norm, &spec, &available) {
                let target_id = format!("js_file_{}", sanitize_id(&target_path));
                let edge_id = format!("js_dep_{}_to_{}", node_id, target_id);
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
