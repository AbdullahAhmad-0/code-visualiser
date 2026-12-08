export type AnalysisMode = 'single_file' | 'full_project';
export type ViewMode = 'runtime_trace' | 'static_ast' | 'project_graph' | 'config_tree';
export type NodeVisualState = 'default' | 'active' | 'completed' | 'error';
export type EdgeVisualState = 'default' | 'active';
export type LayoutDirection = 'TB' | 'LR';

export interface KeyValueEntry {
  key: string;
  value: string;
  valueType?: string;
  changed?: boolean;
}

export interface SourceSpan {
  filePath: string;
  startLine: number;
  endLine?: number;
}

export interface GraphNodeIR {
  id: string;
  kind: string;
  parentId?: string;
  title: string;
  badge?: string;
  tableTitle?: string;
  entries: KeyValueEntry[];
  state: NodeVisualState;
  source?: SourceSpan;
  meta?: Record<string, string | number | boolean>;
}

export interface GraphEdgeIR {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  badgeText?: string;
  state: EdgeVisualState;
  animated?: boolean;
}

export interface ExecutionFrameIR {
  stepIndex: number;
  activeNodeId?: string;
  activeEdgeId?: string;
  nodes: GraphNodeIR[];
  edges: GraphEdgeIR[];
}

export interface DiagnosticItem {
  filePath: string;
  line: number;
  message: string;
  severity: 'info' | 'warning' | 'error';
}

export interface AnalysisResultIR {
  viewMode: ViewMode;
  frames: ExecutionFrameIR[];
  diagnostics: DiagnosticItem[];
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
}

export interface RoutedEdge {
  id: string;
  sourceId: string;
  targetId: string;
  points: Point2D[];
  labelPosition: Point2D;
}

export interface GraphLayoutResult {
  width: number;
  height: number;
  nodes: Record<string, PositionedNode>;
  edges: Record<string, RoutedEdge>;
}
