mod js_parser;
mod layout;
mod models;
mod python_parser;
mod scanner;

use crate::js_parser::analyze_js_project;
use crate::layout::compute_dag_layout;
use crate::models::{GraphEdgeIR, GraphNodeIR, LayoutConfigInput, ProjectFileInput};
use crate::python_parser::{analyze_python_project, analyze_python_single};
use crate::scanner::scan_project;
use serde::Deserialize;
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LayoutRequest {
    nodes: Vec<GraphNodeIR>,
    edges: Vec<GraphEdgeIR>,
    config: LayoutConfigInput,
}

#[wasm_bindgen]
pub fn wasm_healthcheck() -> String {
    "code-visualiser-wasm:ready".to_string()
}

#[wasm_bindgen]
pub fn scan_project_json(files_json: &str, max_files: usize) -> Result<String, JsValue> {
    let files: Vec<ProjectFileInput> = serde_json::from_str(files_json)
        .map_err(|e| JsValue::from_str(&format!("Invalid files payload: {}", e)))?;
    let summary = scan_project(&files, max_files);
    serde_json::to_string(&summary)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize scan summary: {}", e)))
}

#[wasm_bindgen]
pub fn analyze_python_single_json(file_path: &str, content: &str) -> Result<String, JsValue> {
    let result = analyze_python_single(file_path, content);
    serde_json::to_string(&result)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize python AST: {}", e)))
}

#[wasm_bindgen]
pub fn analyze_python_project_json(files_json: &str) -> Result<String, JsValue> {
    let files: Vec<ProjectFileInput> = serde_json::from_str(files_json)
        .map_err(|e| JsValue::from_str(&format!("Invalid python project payload: {}", e)))?;
    let result = analyze_python_project(&files);
    serde_json::to_string(&result)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize python project: {}", e)))
}

#[wasm_bindgen]
pub fn analyze_js_project_json(files_json: &str) -> Result<String, JsValue> {
    let files: Vec<ProjectFileInput> = serde_json::from_str(files_json)
        .map_err(|e| JsValue::from_str(&format!("Invalid JS project payload: {}", e)))?;
    let result = analyze_js_project(&files);
    serde_json::to_string(&result)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize JS project: {}", e)))
}

#[wasm_bindgen]
pub fn compute_layout_json(payload_json: &str) -> Result<String, JsValue> {
    let req: LayoutRequest = serde_json::from_str(payload_json)
        .map_err(|e| JsValue::from_str(&format!("Invalid layout request: {}", e)))?;
    let layout = compute_dag_layout(&req.nodes, &req.edges, &req.config);
    serde_json::to_string(&layout)
        .map_err(|e| JsValue::from_str(&format!("Failed to serialize layout: {}", e)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::make_edge;
    use crate::models::make_entry;
    use crate::models::make_node;

    fn sample_layout_config(direction: &str) -> LayoutConfigInput {
        LayoutConfigInput {
            direction: direction.to_string(),
            min_width: 260.0,
            max_width: 340.0,
            default_width: 290.0,
            header_height: 46.0,
            badge_height: 20.0,
            table_title_height: 26.0,
            table_header_height: 24.0,
            row_height: 25.0,
            empty_state_height: 28.0,
            footer_padding: 12.0,
            horizontal_gap: 92.0,
            vertical_gap: 84.0,
            canvas_margin: 48.0,
            parallel_edge_offset: 24.0,
            barycenter_iterations: 4,
            max_entries_per_node: 18,
        }
    }

    #[test]
    fn test_scan_project_and_truncation() {
        let files = vec![
            ProjectFileInput {
                path: "src/index.js".to_string(),
                content: "console.log(1);\nconsole.log(2);".to_string(),
            },
            ProjectFileInput {
                path: "Dockerfile".to_string(),
                content: "FROM node:22-alpine".to_string(),
            },
        ];
        let summary = scan_project(&files, 1);
        assert_eq!(summary.total_files, 2);
        assert_eq!(summary.analyzed_files, 1);
        assert!(summary.truncated);
        assert_eq!(summary.total_lines, 2);
        assert_eq!(summary.entrypoints, vec!["src/index.js"]);
    }

    #[test]
    fn test_python_single_ast_and_calls() {
        let code = r#"
import math

class Worker:
    def run(self, x):
        return helper(x)

def helper(val):
    result = math.sqrt(val)
    return result
"#;
        let result = analyze_python_single("worker.py", code);
        assert_eq!(result.view_mode, "static_ast");
        assert!(!result.frames.is_empty());
        let final_frame = result.frames.last().unwrap();
        assert!(final_frame.nodes.iter().any(|n| n.title == "Worker"));
        assert!(final_frame.nodes.iter().any(|n| n.title.starts_with("helper(")));
        assert!(final_frame.edges.iter().any(|e| e.label.as_deref() == Some("calls")));
    }

    #[test]
    fn test_js_and_python_project_resolution() {
        let js_files = vec![
            ProjectFileInput {
                path: "src/index.js".to_string(),
                content: "import { add } from './math';\nexport function main() { return add(1, 2); }".to_string(),
            },
            ProjectFileInput {
                path: "src/math.js".to_string(),
                content: "export function add(a, b) { return a + b; }".to_string(),
            },
        ];
        let js_res = analyze_js_project(&js_files);
        assert_eq!(js_res.frames[0].nodes.len(), 2);
        assert_eq!(js_res.frames[0].edges.len(), 1);

        let py_files = vec![
            ProjectFileInput {
                path: "app/main.py".to_string(),
                content: "from app.utils import greet\n".to_string(),
            },
            ProjectFileInput {
                path: "app/utils.py".to_string(),
                content: "def greet():\n    return 'hi'\n".to_string(),
            },
        ];
        let py_res = analyze_python_project(&py_files);
        assert_eq!(py_res.frames[0].nodes.len(), 2);
        assert_eq!(py_res.frames[0].edges.len(), 1);
    }

    #[test]
    fn test_dag_layout_tb_and_lr() {
        let nodes = vec![
            make_node(
                "n1",
                "module",
                None,
                "Main Block",
                Some("module"),
                Some("Variables"),
                vec![make_entry("num", "4", Some("number"))],
                "active",
                None,
            ),
            make_node(
                "n2",
                "scope",
                None,
                "factorial(4)",
                Some("function"),
                Some("Variables"),
                vec![make_entry("n", "4", Some("number"))],
                "default",
                None,
            ),
        ];
        let edges = vec![make_edge(
            "e1",
            "n1",
            "n2",
            Some("Calls function with arguments".to_string()),
            Some("4".to_string()),
            "active",
        )];

        let tb = compute_dag_layout(&nodes, &edges, &sample_layout_config("TB"));
        assert!(tb.nodes["n2"].y > tb.nodes["n1"].y);
        assert_eq!(tb.edges["e1"].points.len(), 4);

        let lr = compute_dag_layout(&nodes, &edges, &sample_layout_config("LR"));
        assert!(lr.nodes["n2"].x > lr.nodes["n1"].x);
    }
}
