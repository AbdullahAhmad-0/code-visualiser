import { APP_CONFIG } from '../config';
import type {
  AnalysisResultIR,
  DiagnosticItem,
  EdgeVisualState,
  ExecutionFrameIR,
  GraphEdgeIR,
  GraphNodeIR,
  KeyValueEntry,
  NodeVisualState,
  SourceSpan,
  ViewMode,
} from '../types';

export function formatValuePreview(
  value: unknown,
  maxLength: number = APP_CONFIG.maxValuePreviewLength,
): string {
  let raw: string;
  if (value === undefined) {
    raw = 'undefined';
  } else if (value === null) {
    raw = 'null';
  } else if (typeof value === 'string') {
    raw = JSON.stringify(value);
  } else if (typeof value === 'function') {
    raw = `fn ${value.name || 'anonymous'}()`;
  } else if (typeof value === 'object') {
    try {
      raw = JSON.stringify(value);
    } catch {
      raw = Object.prototype.toString.call(value);
    }
  } else {
    raw = String(value);
  }

  if (raw.length <= maxLength) return raw;
  return `${raw.slice(0, Math.max(0, maxLength - 3))}...`;
}

export function inferValueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'object') return 'object';
  return typeof value;
}

export function createVariableRow(
  key: string,
  value: string,
  options: {
    valueType?: string;
    changed?: boolean;
  } = {},
): KeyValueEntry {
  return {
    key,
    value,
    valueType: options.valueType,
    changed: Boolean(options.changed),
  };
}

export interface CreateScopeNodeOptions {
  id: string;
  kind?: string;
  parentId?: string;
  title: string;
  badge?: string;
  tableTitle?: string;
  entries?: KeyValueEntry[];
  state?: NodeVisualState;
  source?: SourceSpan;
  meta?: Record<string, string | number | boolean>;
}

export function createScopeNode(options: CreateScopeNodeOptions): GraphNodeIR {
  const entries = (options.entries ?? []).slice(0, APP_CONFIG.maxDisplayedEntriesPerNode);
  return {
    id: options.id,
    kind: options.kind ?? 'scope',
    parentId: options.parentId,
    title: options.title,
    badge: options.badge,
    tableTitle: options.tableTitle,
    entries,
    state: options.state ?? 'default',
    source: options.source,
    meta: options.meta,
  };
}

export interface CreateCallEdgeOptions {
  id: string;
  sourceId: string;
  targetId: string;
  label?: string;
  badgeText?: string;
  state?: EdgeVisualState;
  animated?: boolean;
}

export function createCallEdge(options: CreateCallEdgeOptions): GraphEdgeIR {
  return {
    id: options.id,
    sourceId: options.sourceId,
    targetId: options.targetId,
    label: options.label,
    badgeText: options.badgeText,
    state: options.state ?? 'default',
    animated: options.animated ?? options.state === 'active',
  };
}

export function diffVariableEntries(
  previousEntries: readonly KeyValueEntry[] | undefined,
  nextEntries: readonly KeyValueEntry[],
): KeyValueEntry[] {
  const prevMap = new Map<string, string>();
  if (previousEntries) {
    for (const entry of previousEntries) {
      prevMap.set(entry.key, entry.value);
    }
  }

  return nextEntries.map((entry) => {
    const prevValue = prevMap.get(entry.key);
    const changed = prevMap.size > 0 ? prevValue !== entry.value : Boolean(entry.changed);
    return {
      ...entry,
      changed,
    };
  });
}

export function cloneNodes(nodes: readonly GraphNodeIR[]): GraphNodeIR[] {
  return nodes.map((node) => ({
    ...node,
    entries: node.entries.map((entry) => ({ ...entry })),
    source: node.source ? { ...node.source } : undefined,
    meta: node.meta ? { ...node.meta } : undefined,
  }));
}

export function cloneEdges(edges: readonly GraphEdgeIR[]): GraphEdgeIR[] {
  return edges.map((edge) => ({ ...edge }));
}

export function createExecutionFrame(options: {
  stepIndex: number;
  activeNodeId?: string;
  activeEdgeId?: string;
  nodes: readonly GraphNodeIR[];
  edges: readonly GraphEdgeIR[];
}): ExecutionFrameIR {
  return {
    stepIndex: options.stepIndex,
    activeNodeId: options.activeNodeId,
    activeEdgeId: options.activeEdgeId,
    nodes: cloneNodes(options.nodes),
    edges: cloneEdges(options.edges),
  };
}

export function createDiagnostic(
  filePath: string,
  line: number,
  message: string,
  severity: DiagnosticItem['severity'] = 'warning',
): DiagnosticItem {
  return {
    filePath,
    line: Math.max(1, line),
    message,
    severity,
  };
}

export function buildAnalysisResult(
  viewMode: ViewMode,
  frames: ExecutionFrameIR[],
  diagnostics: DiagnosticItem[] = [],
): AnalysisResultIR {
  const normalizedFrames =
    frames.length > 0
      ? frames.map((frame, index) => ({
          ...frame,
          stepIndex: index,
        }))
      : [
          createExecutionFrame({
            stepIndex: 0,
            nodes: [],
            edges: [],
          }),
        ];

  return {
    viewMode,
    frames: normalizedFrames,
    diagnostics,
  };
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'node';
}
