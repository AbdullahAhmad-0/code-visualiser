import { APP_CONFIG } from '../config';
import {
  buildAnalysisResult,
  createDiagnostic,
  filterFilesByPatterns,
} from '../utils';
import {
  getAnalysisWorkerClient,
  getPyodideTraceWorkerClient,
} from '../workers/worker-clients';
import { defineConfigBackedExtension } from './base-extension';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

const spec = getExtensionSpecOrThrow('python-core');

export const pythonCoreExtension = defineConfigBackedExtension('python-core', {
  async analyze(ctx) {
    const pyFiles = filterFilesByPatterns(ctx.files, spec.filePatterns);

    if (ctx.mode === 'full_project') {
      const response = await getAnalysisWorkerClient().request((id) => ({
        id,
        type: 'analyze_wasm',
        kind: 'python',
        mode: 'full_project',
        files: pyFiles,
      }));
      if (!response.ok || !response.analysisResult) {
        throw new Error(response.ok ? 'Missing Python project analysis' : response.error);
      }
      return response.analysisResult;
    }

    const active = ctx.activeFile ?? pyFiles[0];
    if (!active) {
      return buildAnalysisResult('static_ast', [], []);
    }

    if (APP_CONFIG.enablePyodideTrace && ctx.preferredViewMode === 'runtime_trace') {
      try {
        const pyodideResp = await getPyodideTraceWorkerClient().request((id) => ({
          id,
          type: 'trace_python',
          code: active.content,
          filePath: active.path,
          maxSteps: APP_CONFIG.maxTraceSteps,
          pyodideIndexUrl: APP_CONFIG.pyodideIndexUrl,
        }));
        if (pyodideResp.ok) {
          return pyodideResp.result;
        }
        const staticFallback = await runRustPythonSingle(active.path, active.content);
        staticFallback.diagnostics.unshift(
          createDiagnostic(
            active.path,
            1,
            `Pyodide runtime trace unavailable (${pyodideResp.error}); showing Rust/WASM static AST flow.`,
            'warning',
          ),
        );
        return staticFallback;
      } catch (err) {
        const staticFallback = await runRustPythonSingle(active.path, active.content);
        staticFallback.diagnostics.unshift(
          createDiagnostic(
            active.path,
            1,
            `Pyodide runtime trace fell back to Rust/WASM static AST (${err instanceof Error ? err.message : String(err)}).`,
            'warning',
          ),
        );
        return staticFallback;
      }
    }

    return runRustPythonSingle(active.path, active.content);
  },
});

async function runRustPythonSingle(filePath: string, content: string) {
  const response = await getAnalysisWorkerClient().request((id) => ({
    id,
    type: 'analyze_wasm',
    kind: 'python',
    mode: 'single_file',
    files: [{ path: filePath, content }],
    activeFilePath: filePath,
  }));
  if (!response.ok || !response.analysisResult) {
    throw new Error(response.ok ? 'Missing Python static analysis' : response.error);
  }
  return response.analysisResult;
}
