import type { LayoutDirection } from '../types';

export interface AppConfig {
  readonly appName: string;
  readonly defaultLayoutDirection: LayoutDirection;
  readonly maxTraceSteps: number;
  readonly maxProjectFiles: number;
  readonly enablePyodideTrace: boolean;
  readonly workerTimeoutMs: number;
  readonly pyodideIndexUrl: string;
  readonly playbackSpeedOptions: readonly number[];
  readonly defaultPlaybackIntervalMs: number;
  readonly maxDisplayedEntriesPerNode: number;
  readonly maxValuePreviewLength: number;
}

const rawEnv: Record<string, string | boolean | undefined> =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | boolean | undefined>)
    : {};

function readString(key: string, fallback: string): string {
  const value = rawEnv[key];
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return fallback;
}

function readPositiveInt(key: string, fallback: number, min: number, max: number): number {
  const raw = rawEnv[key];
  if (typeof raw !== 'string') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

function readBoolean(key: string, fallback: boolean): boolean {
  const raw = rawEnv[key];
  if (typeof raw === 'boolean') return raw;
  if (typeof raw !== 'string') return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return fallback;
}

function readLayoutDirection(key: string, fallback: LayoutDirection): LayoutDirection {
  const raw = readString(key, fallback).toUpperCase();
  return raw === 'LR' ? 'LR' : 'TB';
}

export const APP_CONFIG: AppConfig = Object.freeze({
  appName: readString('VITE_APP_NAME', 'Code & Config Flow Visualizer'),
  defaultLayoutDirection: readLayoutDirection('VITE_DEFAULT_LAYOUT_DIRECTION', 'TB'),
  maxTraceSteps: readPositiveInt('VITE_MAX_TRACE_STEPS', 500, 10, 5000),
  maxProjectFiles: readPositiveInt('VITE_MAX_PROJECT_FILES', 2000, 1, 10000),
  enablePyodideTrace: readBoolean('VITE_ENABLE_PYODIDE_TRACE', true),
  workerTimeoutMs: readPositiveInt('VITE_WORKER_TIMEOUT_MS', 15000, 1000, 120000),
  pyodideIndexUrl: readString(
    'VITE_PYODIDE_INDEX_URL',
    'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/',
  ),
  playbackSpeedOptions: Object.freeze([0.5, 1, 1.5, 2, 4]),
  defaultPlaybackIntervalMs: 750,
  maxDisplayedEntriesPerNode: 18,
  maxValuePreviewLength: 48,
});
