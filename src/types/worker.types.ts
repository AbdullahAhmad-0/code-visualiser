import type {
  AnalysisMode,
  AnalysisResultIR,
  GraphEdgeIR,
  GraphLayoutResult,
  GraphNodeIR,
  LayoutDirection,
  ViewMode,
} from './graph.types';
import type { ProjectFile } from './extension.types';

export type JsTraceWorkerRequest = {
  id: string;
  type: 'trace_js';
  code: string;
  filePath: string;
  maxSteps: number;
};

export type JsTraceWorkerResponse =
  | {
      id: string;
      ok: true;
      result: AnalysisResultIR;
    }
  | {
      id: string;
      ok: false;
      error: string;
      line?: number;
    };

export type PyodideTraceWorkerRequest = {
  id: string;
  type: 'trace_python';
  code: string;
  filePath: string;
  maxSteps: number;
  pyodideIndexUrl: string;
};

export type PyodideTraceWorkerResponse =
  | {
      id: string;
      ok: true;
      result: AnalysisResultIR;
    }
  | {
      id: string;
      ok: false;
      error: string;
      line?: number;
    };

export type AnalysisWorkerRequest =
  | {
      id: string;
      type: 'analyze_wasm';
      kind: 'python' | 'javascript' | 'project_scan' | 'structured_config';
      mode: AnalysisMode;
      files: ProjectFile[];
      activeFilePath?: string;
      preferredViewMode?: ViewMode;
    }
  | {
      id: string;
      type: 'compute_layout';
      nodes: GraphNodeIR[];
      edges: GraphEdgeIR[];
      direction: LayoutDirection;
    };

export type AnalysisWorkerResponse =
  | {
      id: string;
      ok: true;
      analysisResult?: AnalysisResultIR;
      layoutResult?: GraphLayoutResult;
    }
  | {
      id: string;
      ok: false;
      error: string;
    };
