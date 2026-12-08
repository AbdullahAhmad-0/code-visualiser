import { APP_CONFIG } from '../config';
import type { AnalysisWorkerRequest, AnalysisWorkerResponse } from '../types/worker.types';
import {
  wasmAnalyzeJsProject,
  wasmAnalyzePythonProject,
  wasmAnalyzePythonSingle,
  wasmComputeLayout,
} from '../utils/wasm-bridge';

self.onmessage = async (event: MessageEvent<AnalysisWorkerRequest>) => {
  const req = event.data;
  if (!req) return;

  try {
    if (req.type === 'compute_layout') {
      const layoutResult = await wasmComputeLayout(
        req.nodes,
        req.edges,
        req.direction,
        APP_CONFIG.maxDisplayedEntriesPerNode,
      );
      const response: AnalysisWorkerResponse = {
        id: req.id,
        ok: true,
        layoutResult,
      };
      self.postMessage(response);
      return;
    }

    if (req.type === 'analyze_wasm') {
      if (req.kind === 'python') {
        const analysisResult =
          req.mode === 'single_file'
            ? await wasmAnalyzePythonSingle(
                req.activeFilePath ?? req.files[0]?.path ?? 'script.py',
                req.files.find((f) => f.path === req.activeFilePath)?.content ??
                  req.files[0]?.content ??
                  '',
              )
            : await wasmAnalyzePythonProject(req.files);

        const response: AnalysisWorkerResponse = {
          id: req.id,
          ok: true,
          analysisResult,
        };
        self.postMessage(response);
        return;
      }

      if (req.kind === 'javascript') {
        const analysisResult = await wasmAnalyzeJsProject(req.files);
        const response: AnalysisWorkerResponse = {
          id: req.id,
          ok: true,
          analysisResult,
        };
        self.postMessage(response);
        return;
      }
    }

    const response: AnalysisWorkerResponse = {
      id: req.id,
      ok: false,
      error: `Unsupported analysis worker request type`,
    };
    self.postMessage(response);
  } catch (err) {
    const response: AnalysisWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
