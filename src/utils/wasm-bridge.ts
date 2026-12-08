import { LAYOUT_CONFIG } from '../config';
import type {
  AnalysisResultIR,
  GraphEdgeIR,
  GraphLayoutResult,
  GraphNodeIR,
  LayoutDirection,
  ProjectFile,
} from '../types';

export interface ProjectScanSummary {
  totalFiles: number;
  analyzedFiles: number;
  truncated: boolean;
  totalLines: number;
  totalBytes: number;
  extensionCounts: Record<string, number>;
  entrypoints: string[];
}

type WasmModule = typeof import('../wasm/pkg/code_visualiser_wasm');

let wasmModulePromise: Promise<WasmModule> | null = null;

async function getWasm(): Promise<WasmModule> {
  if (!wasmModulePromise) {
    wasmModulePromise = (async () => {
      const mod = await import('../wasm/pkg/code_visualiser_wasm');
      await mod.default();
      return mod;
    })();
  }
  return wasmModulePromise;
}

export async function wasmHealthcheck(): Promise<string> {
  const wasm = await getWasm();
  return wasm.wasm_healthcheck();
}

export async function wasmScanProject(
  files: readonly ProjectFile[],
  maxFiles: number,
): Promise<ProjectScanSummary> {
  const wasm = await getWasm();
  const raw = wasm.scan_project_json(JSON.stringify(files), maxFiles);
  return JSON.parse(raw) as ProjectScanSummary;
}

export async function wasmAnalyzePythonSingle(
  filePath: string,
  content: string,
): Promise<AnalysisResultIR> {
  const wasm = await getWasm();
  const raw = wasm.analyze_python_single_json(filePath, content);
  return JSON.parse(raw) as AnalysisResultIR;
}

export async function wasmAnalyzePythonProject(
  files: readonly ProjectFile[],
): Promise<AnalysisResultIR> {
  const wasm = await getWasm();
  const raw = wasm.analyze_python_project_json(JSON.stringify(files));
  return JSON.parse(raw) as AnalysisResultIR;
}

export async function wasmAnalyzeJsProject(
  files: readonly ProjectFile[],
): Promise<AnalysisResultIR> {
  const wasm = await getWasm();
  const raw = wasm.analyze_js_project_json(JSON.stringify(files));
  return JSON.parse(raw) as AnalysisResultIR;
}

export async function wasmComputeLayout(
  nodes: readonly GraphNodeIR[],
  edges: readonly GraphEdgeIR[],
  direction: LayoutDirection,
  maxEntriesPerNode: number,
): Promise<GraphLayoutResult> {
  const wasm = await getWasm();
  const payload = {
    nodes,
    edges,
    config: {
      direction,
      minWidth: LAYOUT_CONFIG.node.minWidth,
      maxWidth: LAYOUT_CONFIG.node.maxWidth,
      defaultWidth: LAYOUT_CONFIG.node.defaultWidth,
      headerHeight: LAYOUT_CONFIG.node.headerHeight,
      badgeHeight: LAYOUT_CONFIG.node.badgeHeight,
      tableTitleHeight: LAYOUT_CONFIG.node.tableTitleHeight,
      tableHeaderHeight: LAYOUT_CONFIG.node.tableHeaderHeight,
      rowHeight: LAYOUT_CONFIG.node.rowHeight,
      emptyStateHeight: LAYOUT_CONFIG.node.emptyStateHeight,
      footerPadding: LAYOUT_CONFIG.node.footerPadding,
      horizontalGap: LAYOUT_CONFIG.spacing.horizontalGap,
      verticalGap: LAYOUT_CONFIG.spacing.verticalGap,
      canvasMargin: LAYOUT_CONFIG.spacing.canvasMargin,
      parallelEdgeOffset: LAYOUT_CONFIG.spacing.parallelEdgeOffset,
      barycenterIterations: LAYOUT_CONFIG.algorithm.barycenterIterations,
      maxEntriesPerNode,
    },
  };
  const raw = wasm.compute_layout_json(JSON.stringify(payload));
  return JSON.parse(raw) as GraphLayoutResult;
}
