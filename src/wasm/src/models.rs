use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyValueEntry {
    pub key: String,
    pub value: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub value_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub changed: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceSpan {
    pub file_path: String,
    pub start_line: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end_line: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNodeIR {
    pub id: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<String>,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub badge: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub table_title: Option<String>,
    pub entries: Vec<KeyValueEntry>,
    pub state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<SourceSpan>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<HashMap<String, serde_json::Value>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdgeIR {
    pub id: String,
    pub source_id: String,
    pub target_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub badge_text: Option<String>,
    pub state: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub animated: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecutionFrameIR {
    pub step_index: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_node_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active_edge_id: Option<String>,
    pub nodes: Vec<GraphNodeIR>,
    pub edges: Vec<GraphEdgeIR>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticItem {
    pub file_path: String,
    pub line: usize,
    pub message: String,
    pub severity: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisResultIR {
    pub view_mode: String,
    pub frames: Vec<ExecutionFrameIR>,
    pub diagnostics: Vec<DiagnosticItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectFileInput {
    pub path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectScanSummary {
    pub total_files: usize,
    pub analyzed_files: usize,
    pub truncated: bool,
    pub total_lines: usize,
    pub total_bytes: usize,
    pub extension_counts: HashMap<String, usize>,
    pub entrypoints: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Point2D {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PositionedNode {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub depth: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoutedEdge {
    pub id: String,
    pub source_id: String,
    pub target_id: String,
    pub points: Vec<Point2D>,
    pub label_position: Point2D,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphLayoutResult {
    pub width: f64,
    pub height: f64,
    pub nodes: HashMap<String, PositionedNode>,
    pub edges: HashMap<String, RoutedEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutConfigInput {
    pub direction: String,
    pub min_width: f64,
    pub max_width: f64,
    pub default_width: f64,
    pub header_height: f64,
    pub badge_height: f64,
    pub table_title_height: f64,
    pub table_header_height: f64,
    pub row_height: f64,
    pub empty_state_height: f64,
    pub footer_padding: f64,
    pub horizontal_gap: f64,
    pub vertical_gap: f64,
    pub canvas_margin: f64,
    pub parallel_edge_offset: f64,
    pub barycenter_iterations: usize,
    pub max_entries_per_node: usize,
}

pub fn make_entry(key: impl Into<String>, value: impl Into<String>, value_type: Option<&str>) -> KeyValueEntry {
    KeyValueEntry {
        key: key.into(),
        value: value.into(),
        value_type: value_type.map(str::to_string),
        changed: Some(false),
    }
}

pub fn make_node(
    id: impl Into<String>,
    kind: impl Into<String>,
    parent_id: Option<String>,
    title: impl Into<String>,
    badge: Option<&str>,
    table_title: Option<&str>,
    entries: Vec<KeyValueEntry>,
    state: &str,
    source: Option<SourceSpan>,
) -> GraphNodeIR {
    GraphNodeIR {
        id: id.into(),
        kind: kind.into(),
        parent_id,
        title: title.into(),
        badge: badge.map(str::to_string),
        table_title: table_title.map(str::to_string),
        entries,
        state: state.to_string(),
        source,
        meta: None,
    }
}

pub fn make_edge(
    id: impl Into<String>,
    source_id: impl Into<String>,
    target_id: impl Into<String>,
    label: Option<String>,
    badge_text: Option<String>,
    state: &str,
) -> GraphEdgeIR {
    GraphEdgeIR {
        id: id.into(),
        source_id: source_id.into(),
        target_id: target_id.into(),
        label,
        badge_text,
        state: state.to_string(),
        animated: Some(state == "active"),
    }
}

pub fn sanitize_id(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut prev_underscore = false;
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' {
            out.push(ch);
            prev_underscore = false;
        } else if !prev_underscore && !out.is_empty() {
            out.push('_');
            prev_underscore = true;
        }
    }
    let trimmed = out.trim_matches('_');
    if trimmed.is_empty() {
        "node".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn truncate_preview(raw: &str, max_len: usize) -> String {
    let trimmed = raw.trim();
    if trimmed.chars().count() <= max_len {
        return trimmed.to_string();
    }
    let mut result: String = trimmed.chars().take(max_len.saturating_sub(3)).collect();
    result.push_str("...");
    result
}
