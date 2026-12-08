use crate::models::{ProjectFileInput, ProjectScanSummary};
use std::collections::HashMap;

pub fn normalize_path(path: &str) -> String {
    let replaced = path.replace('\\', "/");
    let stripped = replaced.strip_prefix("./").unwrap_or(&replaced);
    let mut parts: Vec<&str> = Vec::new();
    for seg in stripped.split('/') {
        if !seg.is_empty() && seg != "." {
            parts.push(seg);
        }
    }
    parts.join("/")
}

pub fn file_extension(path: &str) -> String {
    let norm = normalize_path(path);
    let file_name = norm.rsplit('/').next().unwrap_or(&norm);
    let lower = file_name.to_ascii_lowercase();
    if lower == "dockerfile" || lower.starts_with("dockerfile.") {
        return "dockerfile".to_string();
    }
    if lower == ".env" || lower.starts_with(".env.") {
        return ".env".to_string();
    }
    if let Some(pos) = lower.rfind('.') {
        if pos > 0 {
            return lower[pos..].to_string();
        }
    }
    "(no ext)".to_string()
}

pub fn is_entrypoint_name(path: &str) -> bool {
    let norm = normalize_path(path);
    let lower = norm.rsplit('/').next().unwrap_or(&norm).to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "main.py"
            | "app.py"
            | "__main__.py"
            | "index.js"
            | "index.ts"
            | "main.js"
            | "main.ts"
            | "app.js"
            | "app.ts"
            | "package.json"
            | "pyproject.toml"
            | "dockerfile"
            | "docker-compose.yml"
            | "docker-compose.yaml"
            | "compose.yml"
            | "compose.yaml"
            | ".env"
            | "readme.md"
    )
}

pub fn scan_project(files: &[ProjectFileInput], max_files: usize) -> ProjectScanSummary {
    let total_files = files.len();
    let truncated = total_files > max_files;
    let slice = if truncated { &files[..max_files] } else { files };

    let mut total_lines = 0usize;
    let mut total_bytes = 0usize;
    let mut extension_counts: HashMap<String, usize> = HashMap::new();
    let mut entrypoints: Vec<String> = Vec::new();

    for file in slice {
        total_bytes += file.content.len();
        total_lines += file.content.lines().count().max(1);
        let ext = file_extension(&file.path);
        *extension_counts.entry(ext).or_insert(0) += 1;
        if is_entrypoint_name(&file.path) {
            entrypoints.push(normalize_path(&file.path));
        }
    }

    ProjectScanSummary {
        total_files,
        analyzed_files: slice.len(),
        truncated,
        total_lines,
        total_bytes,
        extension_counts,
        entrypoints,
    }
}
