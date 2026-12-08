use crate::models::{
    GraphEdgeIR, GraphLayoutResult, GraphNodeIR, LayoutConfigInput, Point2D, PositionedNode,
    RoutedEdge,
};
use std::collections::{HashMap, HashSet, VecDeque};

fn estimate_node_size(node: &GraphNodeIR, cfg: &LayoutConfigInput) -> (f64, f64) {
    let mut max_text_chars = node.title.chars().count();
    for entry in node.entries.iter().take(cfg.max_entries_per_node) {
        let row_chars = entry.key.chars().count() + entry.value.chars().count() + 4;
        if row_chars > max_text_chars {
            max_text_chars = row_chars;
        }
    }

    let estimated_width = (max_text_chars as f64 * 7.2 + 48.0).clamp(cfg.min_width, cfg.max_width);
    let width = estimated_width.max(cfg.default_width.min(cfg.max_width));

    let badge_extra = if node.badge.is_some() {
        cfg.badge_height
    } else {
        0.0
    };
    let visible_entries = node.entries.len().min(cfg.max_entries_per_node);
    let table_extra = if visible_entries > 0 {
        let title_h = if node.table_title.is_some() {
            cfg.table_title_height
        } else {
            0.0
        };
        title_h + cfg.table_header_height + (visible_entries as f64 * cfg.row_height)
    } else {
        cfg.empty_state_height
    };

    let height = cfg.header_height + badge_extra + table_extra + cfg.footer_padding;
    (width, height)
}

pub fn compute_dag_layout(
    nodes: &[GraphNodeIR],
    edges: &[GraphEdgeIR],
    cfg: &LayoutConfigInput,
) -> GraphLayoutResult {
    if nodes.is_empty() {
        return GraphLayoutResult {
            width: 800.0,
            height: 500.0,
            nodes: HashMap::new(),
            edges: HashMap::new(),
        };
    }

    let node_ids: Vec<String> = nodes.iter().map(|n| n.id.clone()).collect();
    let node_set: HashSet<&str> = nodes.iter().map(|n| n.id.as_str()).collect();
    let mut node_sizes: HashMap<String, (f64, f64)> = HashMap::new();
    for node in nodes {
        node_sizes.insert(node.id.clone(), estimate_node_size(node, cfg));
    }

    let mut adj: HashMap<String, Vec<String>> = HashMap::new();
    let mut rev_adj: HashMap<String, Vec<String>> = HashMap::new();
    let mut in_degree: HashMap<String, usize> = HashMap::new();
    for id in &node_ids {
        adj.insert(id.clone(), Vec::new());
        rev_adj.insert(id.clone(), Vec::new());
        in_degree.insert(id.clone(), 0);
    }

    for edge in edges {
        if node_set.contains(edge.source_id.as_str())
            && node_set.contains(edge.target_id.as_str())
            && edge.source_id != edge.target_id
        {
            adj.get_mut(&edge.source_id)
                .unwrap()
                .push(edge.target_id.clone());
            rev_adj
                .get_mut(&edge.target_id)
                .unwrap()
                .push(edge.source_id.clone());
            *in_degree.get_mut(&edge.target_id).unwrap() += 1;
        }
    }

    // Kahn-inspired topological layering that breaks cycles safely.
    let mut layer_of: HashMap<String, usize> = node_ids.iter().map(|id| (id.clone(), 0)).collect();
    let mut queue: VecDeque<String> = VecDeque::new();
    let mut remaining_deg = in_degree.clone();

    for id in &node_ids {
        if remaining_deg[id] == 0 {
            queue.push_back(id.clone());
        }
    }

    let mut processed: HashSet<String> = HashSet::new();
    while processed.len() < node_ids.len() {
        if queue.is_empty() {
            // Break cycle by picking the first unprocessed node with minimum remaining in-degree.
            if let Some(next_id) = node_ids
                .iter()
                .filter(|id| !processed.contains(*id))
                .min_by_key(|id| remaining_deg[*id])
                .cloned()
            {
                queue.push_back(next_id);
            } else {
                break;
            }
        }

        if let Some(curr) = queue.pop_front() {
            if !processed.insert(curr.clone()) {
                continue;
            }
            let curr_layer = layer_of[&curr];
            for next in &adj[&curr] {
                if !processed.contains(next) {
                    let entry = layer_of.get_mut(next).unwrap();
                    if *entry < curr_layer + 1 {
                        *entry = curr_layer + 1;
                    }
                    let deg = remaining_deg.get_mut(next).unwrap();
                    *deg = deg.saturating_sub(1);
                    if *deg == 0 {
                        queue.push_back(next.clone());
                    }
                }
            }
        }
    }

    let max_layer = layer_of.values().copied().max().unwrap_or(0);
    let mut layers: Vec<Vec<String>> = vec![Vec::new(); max_layer + 1];
    for id in &node_ids {
        layers[layer_of[id]].push(id.clone());
    }

    // Barycenter ordering sweep to minimize edge crossings.
    for _ in 0..cfg.barycenter_iterations {
        let mut order_in_layer: HashMap<String, f64> = HashMap::new();
        for layer in &layers {
            for (pos, id) in layer.iter().enumerate() {
                order_in_layer.insert(id.clone(), pos as f64);
            }
        }

        for layer_idx in 1..layers.len() {
            layers[layer_idx].sort_by(|a, b| {
                let score = |id: &String| -> f64 {
                    let parents = &rev_adj[id];
                    if parents.is_empty() {
                        order_in_layer[id]
                    } else {
                        let sum: f64 = parents.iter().map(|p| order_in_layer[p]).sum();
                        sum / parents.len() as f64
                    }
                };
                score(a)
                    .partial_cmp(&score(b))
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
        }
    }

    let is_lr = cfg.direction.eq_ignore_ascii_case("LR");
    let mut positions: HashMap<String, PositionedNode> = HashMap::new();

    // Compute per-layer primary-axis span and cross-axis span.
    let mut layer_primary_sizes: Vec<f64> = Vec::with_capacity(layers.len());
    let mut layer_cross_sizes: Vec<f64> = Vec::with_capacity(layers.len());

    for layer in &layers {
        let mut max_primary = 0.0f64;
        let mut total_cross = 0.0f64;
        for (idx, id) in layer.iter().enumerate() {
            let (w, h) = node_sizes[id];
            let (primary, cross) = if is_lr { (w, h) } else { (h, w) };
            if primary > max_primary {
                max_primary = primary;
            }
            total_cross += cross;
            if idx + 1 < layer.len() {
                total_cross += if is_lr {
                    cfg.vertical_gap
                } else {
                    cfg.horizontal_gap
                };
            }
        }
        layer_primary_sizes.push(max_primary);
        layer_cross_sizes.push(total_cross);
    }

    let max_cross_extent = layer_cross_sizes.iter().copied().fold(0.0f64, f64::max);
    let mut primary_cursor = cfg.canvas_margin;

    for (depth, layer) in layers.iter().enumerate() {
        let layer_cross = layer_cross_sizes[depth];
        let mut cross_cursor = cfg.canvas_margin + ((max_cross_extent - layer_cross) * 0.5).max(0.0);

        for id in layer {
            let (w, h) = node_sizes[id];
            let (x, y) = if is_lr {
                (primary_cursor, cross_cursor)
            } else {
                (cross_cursor, primary_cursor)
            };

            positions.insert(
                id.clone(),
                PositionedNode {
                    id: id.clone(),
                    x,
                    y,
                    width: w,
                    height: h,
                    depth,
                },
            );

            cross_cursor += if is_lr {
                h + cfg.vertical_gap
            } else {
                w + cfg.horizontal_gap
            };
        }

        let primary_gap = if is_lr {
            cfg.horizontal_gap
        } else {
            cfg.vertical_gap
        };
        primary_cursor += layer_primary_sizes[depth] + primary_gap;
    }

    let mut total_width = 0.0f64;
    let mut total_height = 0.0f64;
    for pos in positions.values() {
        total_width = total_width.max(pos.x + pos.width + cfg.canvas_margin);
        total_height = total_height.max(pos.y + pos.height + cfg.canvas_margin);
    }

    // Route edges with clean cubic Bezier anchors and parallel-edge offsets.
    let mut pair_counts: HashMap<(String, String), usize> = HashMap::new();
    let mut routed_edges: HashMap<String, RoutedEdge> = HashMap::new();

    for edge in edges {
        let (Some(src), Some(dst)) = (positions.get(&edge.source_id), positions.get(&edge.target_id)) else {
            continue;
        };

        let pair_key = (edge.source_id.clone(), edge.target_id.clone());
        let occurrence = *pair_counts.get(&pair_key).unwrap_or(&0);
        pair_counts.insert(pair_key, occurrence + 1);
        let lateral_shift = if occurrence == 0 {
            0.0
        } else {
            let sign = if occurrence % 2 == 1 { 1.0 } else { -1.0 };
            sign * ((occurrence + 1) / 2) as f64 * cfg.parallel_edge_offset
        };

        let (start, end, ctrl1, ctrl2) = if is_lr {
            let sx = src.x + src.width;
            let sy = src.y + src.height * 0.5 + lateral_shift;
            let tx = dst.x;
            let ty = dst.y + dst.height * 0.5 + lateral_shift;
            let dx = (tx - sx).abs().max(48.0) * 0.45;
            (
                Point2D { x: sx, y: sy },
                Point2D { x: tx, y: ty },
                Point2D { x: sx + dx, y: sy },
                Point2D { x: tx - dx, y: ty },
            )
        } else {
            let sx = src.x + src.width * 0.5 + lateral_shift;
            let sy = src.y + src.height;
            let tx = dst.x + dst.width * 0.5 + lateral_shift;
            let ty = dst.y;
            let dy = (ty - sy).abs().max(48.0) * 0.45;
            (
                Point2D { x: sx, y: sy },
                Point2D { x: tx, y: ty },
                Point2D { x: sx, y: sy + dy },
                Point2D { x: tx, y: ty - dy },
            )
        };

        // Evaluate cubic Bezier midpoint at t = 0.5 for clean label placement.
        let label_position = Point2D {
            x: 0.125 * start.x + 0.375 * ctrl1.x + 0.375 * ctrl2.x + 0.125 * end.x,
            y: 0.125 * start.y + 0.375 * ctrl1.y + 0.375 * ctrl2.y + 0.125 * end.y,
        };

        routed_edges.insert(
            edge.id.clone(),
            RoutedEdge {
                id: edge.id.clone(),
                source_id: edge.source_id.clone(),
                target_id: edge.target_id.clone(),
                points: vec![start, ctrl1, ctrl2, end],
                label_position,
            },
        );
    }

    GraphLayoutResult {
        width: total_width.max(640.0),
        height: total_height.max(420.0),
        nodes: positions,
        edges: routed_edges,
    }
}
