import { APP_CONFIG } from '../config';
import {
  buildAnalysisResult,
  createDiagnostic,
  filterFilesByPatterns,
} from '../utils';
import { getAnalysisWorkerClient, getJsTraceWorkerClient } from '../workers/worker-clients';
import { defineConfigBackedExtension } from './base-extension';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

const spec = getExtensionSpecOrThrow('js-core');

export const jsCoreExtension = defineConfigBackedExtension('js-core', {
  async analyze(ctx) {
    if (ctx.mode === 'full_project') {
      const jsFiles = filterFilesByPatterns(ctx.files, spec.filePatterns);
      const response = await getAnalysisWorkerClient().request((id) => ({
        id,
        type: 'analyze_wasm',
        kind: 'javascript',
        mode: 'full_project',
        files: jsFiles,
      }));
      if (!response.ok || !response.analysisResult) {
        throw new Error(response.ok ? 'Missing analysis result' : response.error);
      }
      return response.analysisResult;
    }

    const active = ctx.activeFile ?? ctx.files[0];
    if (!active) {
      return buildAnalysisResult('runtime_trace', [], []);
    }

    if (ctx.preferredViewMode === 'static_ast') {
      const response = await getAnalysisWorkerClient().request((id) => ({
        id,
        type: 'analyze_wasm',
        kind: 'javascript',
        mode: 'single_file',
        files: [active],
        activeFilePath: active.path,
      }));
      if (!response.ok || !response.analysisResult) {
        throw new Error(response.ok ? 'Missing analysis result' : response.error);
      }
      return response.analysisResult;
    }

    // If TypeScript syntax is present in single-file mode, strip simple type annotations?
    // For pure JS files, execute directly inside the sandboxed Acorn-instrumented Web Worker.
    if (/\.tsx?$/i.test(active.path)) {
      const staticResp = await getAnalysisWorkerClient().request((id) => ({
        id,
        type: 'analyze_wasm',
        kind: 'javascript',
        mode: 'single_file',
        files: [active],
        activeFilePath: active.path,
      }));
      if (staticResp.ok && staticResp.analysisResult) {
        staticResp.analysisResult.diagnostics.push(
          createDiagnostic(
            active.path,
            1,
            'TypeScript file analyzed statically via Rust/WASM; switch to .js/.mjs for live worker execution tracing.',
            'info',
          ),
        );
        return staticResp.analysisResult;
      }
    }

    const traceResp = await getJsTraceWorkerClient().request((id) => ({
      id,
      type: 'trace_js',
      code: active.content,
      filePath: active.path,
      maxSteps: APP_CONFIG.maxTraceSteps,
    }));

    if (traceResp.ok) {
      return traceResp.result;
    }

    // Fallback to static Rust/WASM module graph with clear syntax/runtime diagnostic.
    const fallbackResp = await getAnalysisWorkerClient().request((id) => ({
      id,
      type: 'analyze_wasm',
      kind: 'javascript',
      mode: 'single_file',
      files: [active],
      activeFilePath: active.path,
    }));

    if (fallbackResp.ok && fallbackResp.analysisResult) {
      fallbackResp.analysisResult.diagnostics.unshift(
        createDiagnostic(active.path, traceResp.line ?? 1, traceResp.error, 'error'),
      );
      return fallbackResp.analysisResult;
    }

    return buildAnalysisResult(
      'runtime_trace',
      [],
      [createDiagnostic(active.path, traceResp.line ?? 1, traceResp.error, 'error')],
    );
  },
});
