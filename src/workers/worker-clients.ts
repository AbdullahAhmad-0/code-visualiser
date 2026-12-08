import { APP_CONFIG } from '../config';
import type {
  AnalysisWorkerRequest,
  AnalysisWorkerResponse,
  JsTraceWorkerRequest,
  JsTraceWorkerResponse,
  PyodideTraceWorkerRequest,
  PyodideTraceWorkerResponse,
} from '../types';
import { TypedWorkerClient } from '../utils/worker-client';

let analysisWorkerClient: TypedWorkerClient<AnalysisWorkerRequest, AnalysisWorkerResponse> | null =
  null;
let jsTraceWorkerClient: TypedWorkerClient<JsTraceWorkerRequest, JsTraceWorkerResponse> | null =
  null;
let pyodideTraceWorkerClient: TypedWorkerClient<
  PyodideTraceWorkerRequest,
  PyodideTraceWorkerResponse
> | null = null;

export function getAnalysisWorkerClient(): TypedWorkerClient<
  AnalysisWorkerRequest,
  AnalysisWorkerResponse
> {
  if (!analysisWorkerClient) {
    analysisWorkerClient = new TypedWorkerClient(
      () => new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' }),
      APP_CONFIG.workerTimeoutMs,
    );
  }
  return analysisWorkerClient;
}

export function getJsTraceWorkerClient(): TypedWorkerClient<
  JsTraceWorkerRequest,
  JsTraceWorkerResponse
> {
  if (!jsTraceWorkerClient) {
    jsTraceWorkerClient = new TypedWorkerClient(
      () => new Worker(new URL('./js-trace.worker.ts', import.meta.url), { type: 'module' }),
      APP_CONFIG.workerTimeoutMs,
    );
  }
  return jsTraceWorkerClient;
}

export function getPyodideTraceWorkerClient(): TypedWorkerClient<
  PyodideTraceWorkerRequest,
  PyodideTraceWorkerResponse
> {
  if (!pyodideTraceWorkerClient) {
    pyodideTraceWorkerClient = new TypedWorkerClient(
      () => new Worker(new URL('./pyodide-trace.worker.ts', import.meta.url), { type: 'module' }),
      Math.max(APP_CONFIG.workerTimeoutMs, 45000),
    );
  }
  return pyodideTraceWorkerClient;
}
