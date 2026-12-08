import { derived, get, writable } from 'svelte/store';
import { APP_CONFIG } from '../config';
import { createDefaultExtensionRegistry } from '../extensions';
import { computeFrameLayout, runUnifiedAnalysis } from '../services/analysis.service';
import { SAMPLE_PRESETS, type SamplePreset } from '../services/samples';
import type {
  AnalysisMode,
  AnalysisResultIR,
  ExecutionFrameIR,
  ExtensionStateSnapshot,
  GraphLayoutResult,
  LayoutDirection,
  ProjectFile,
  ViewMode,
} from '../types';
import type { ProjectScanSummary } from '../utils/wasm-bridge';
import { normalizePath } from '../utils';

export const extensionRegistry = createDefaultExtensionRegistry();

export interface VisualizerState {
  files: ProjectFile[];
  activeFilePath: string;
  mode: AnalysisMode;
  preferredViewMode: ViewMode;
  layoutDirection: LayoutDirection;
  analysisResult: AnalysisResultIR;
  currentStepIndex: number;
  currentLayout: GraphLayoutResult | null;
  selectedNodeId: string | null;
  isAnalyzing: boolean;
  errorMessage: string | null;
  isPlaying: boolean;
  playbackSpeed: number;
  scanSummary: ProjectScanSummary | null;
  matchedExtensions: string[];
  activePresetId: string;
}

const initialPreset = SAMPLE_PRESETS[0];

const initialState: VisualizerState = {
  files: initialPreset.files,
  activeFilePath: initialPreset.activeFilePath,
  mode: initialPreset.defaultMode,
  preferredViewMode: initialPreset.defaultViewMode,
  layoutDirection: APP_CONFIG.defaultLayoutDirection,
  analysisResult: {
    viewMode: initialPreset.defaultViewMode,
    frames: [],
    diagnostics: [],
  },
  currentStepIndex: 0,
  currentLayout: null,
  selectedNodeId: null,
  isAnalyzing: false,
  errorMessage: null,
  isPlaying: false,
  playbackSpeed: 1,
  scanSummary: null,
  matchedExtensions: [],
  activePresetId: initialPreset.id,
};

export const visualizerStore = writable<VisualizerState>(initialState);
export const extensionSnapshots = writable<ExtensionStateSnapshot[]>(
  extensionRegistry.getSnapshots(),
);

export const currentFrame = derived(visualizerStore, ($state): ExecutionFrameIR | null => {
  const frames = $state.analysisResult.frames;
  if (frames.length === 0) return null;
  const clamped = Math.min(Math.max(0, $state.currentStepIndex), frames.length - 1);
  return frames[clamped] ?? null;
});

export const activeFile = derived(visualizerStore, ($state): ProjectFile | null => {
  return (
    $state.files.find((f) => f.path === $state.activeFilePath) ?? $state.files[0] ?? null
  );
});

let playbackTimer: ReturnType<typeof setInterval> | null = null;
let layoutRequestSeq = 0;

function stopPlaybackTimer(): void {
  if (playbackTimer !== null) {
    clearInterval(playbackTimer);
    playbackTimer = null;
  }
}

async function refreshCurrentLayout(
  frame: ExecutionFrameIR | undefined,
  direction: LayoutDirection,
): Promise<void> {
  const seq = ++layoutRequestSeq;
  if (!frame || frame.nodes.length === 0) {
    visualizerStore.update((s) => ({
      ...s,
      currentLayout: { width: 640, height: 420, nodes: {}, edges: {} },
    }));
    return;
  }
  try {
    const layout = await computeFrameLayout(frame, direction);
    if (seq !== layoutRequestSeq) return;
    visualizerStore.update((s) => ({ ...s, currentLayout: layout }));
  } catch (err) {
    if (seq !== layoutRequestSeq) return;
    visualizerStore.update((s) => ({
      ...s,
      errorMessage: err instanceof Error ? err.message : String(err),
    }));
  }
}

export async function runAnalysis(): Promise<void> {
  stopPlaybackTimer();
  const snapshot = get(visualizerStore);

  visualizerStore.update((s) => ({
    ...s,
    isAnalyzing: true,
    isPlaying: false,
    errorMessage: null,
  }));

  try {
    const { result, scanSummary, matchedExtensions } = await runUnifiedAnalysis({
      registry: extensionRegistry,
      mode: snapshot.mode,
      files: snapshot.files,
      activeFilePath: snapshot.activeFilePath,
      preferredViewMode: snapshot.preferredViewMode,
    });

    const initialStep =
      result.viewMode === 'runtime_trace' && result.frames.length > 0
        ? result.frames.length - 1
        : 0;
    const frame = result.frames[initialStep];

    visualizerStore.update((s) => ({
      ...s,
      analysisResult: result,
      currentStepIndex: initialStep,
      selectedNodeId: frame?.activeNodeId ?? frame?.nodes[0]?.id ?? null,
      isAnalyzing: false,
      scanSummary,
      matchedExtensions,
    }));

    await refreshCurrentLayout(frame, snapshot.layoutDirection);
  } catch (err) {
    visualizerStore.update((s) => ({
      ...s,
      isAnalyzing: false,
      errorMessage: err instanceof Error ? err.message : String(err),
    }));
  }
}

export async function setStepIndex(index: number): Promise<void> {
  const state = get(visualizerStore);
  const total = state.analysisResult.frames.length;
  if (total === 0) return;

  const clamped = Math.min(Math.max(0, index), total - 1);
  const frame = state.analysisResult.frames[clamped];

  visualizerStore.update((s) => ({
    ...s,
    currentStepIndex: clamped,
    selectedNodeId: frame?.activeNodeId ?? s.selectedNodeId,
  }));

  await refreshCurrentLayout(frame, state.layoutDirection);
}

export function stepForward(): void {
  const state = get(visualizerStore);
  if (state.currentStepIndex + 1 < state.analysisResult.frames.length) {
    void setStepIndex(state.currentStepIndex + 1);
  } else if (state.isPlaying) {
    stopPlayback();
  }
}

export function stepBack(): void {
  const state = get(visualizerStore);
  if (state.currentStepIndex > 0) {
    void setStepIndex(state.currentStepIndex - 1);
  }
}

export function resetPlayback(): void {
  stopPlayback();
  void setStepIndex(0);
}

export function stopPlayback(): void {
  stopPlaybackTimer();
  visualizerStore.update((s) => ({ ...s, isPlaying: false }));
}

export function togglePlayback(): void {
  const state = get(visualizerStore);
  if (state.isPlaying) {
    stopPlayback();
    return;
  }

  const total = state.analysisResult.frames.length;
  if (total <= 1) return;

  if (state.currentStepIndex >= total - 1) {
    void setStepIndex(0);
  }

  visualizerStore.update((s) => ({ ...s, isPlaying: true }));
  const intervalMs = Math.max(
    120,
    Math.round(APP_CONFIG.defaultPlaybackIntervalMs / state.playbackSpeed),
  );
  playbackTimer = setInterval(() => {
    stepForward();
  }, intervalMs);
}

export function setPlaybackSpeed(speed: number): void {
  const wasPlaying = get(visualizerStore).isPlaying;
  stopPlayback();
  visualizerStore.update((s) => ({ ...s, playbackSpeed: speed }));
  if (wasPlaying) {
    togglePlayback();
  }
}

export async function setLayoutDirection(direction: LayoutDirection): Promise<void> {
  visualizerStore.update((s) => ({ ...s, layoutDirection: direction }));
  const frame = get(currentFrame) ?? undefined;
  await refreshCurrentLayout(frame, direction);
}

export function setAnalysisMode(mode: AnalysisMode): void {
  visualizerStore.update((s) => ({
    ...s,
    mode,
    preferredViewMode: mode === 'full_project' ? 'project_graph' : s.preferredViewMode,
  }));
  void runAnalysis();
}

export function setPreferredViewMode(viewMode: ViewMode): void {
  visualizerStore.update((s) => ({ ...s, preferredViewMode: viewMode }));
  void runAnalysis();
}

export function selectFile(path: string): void {
  const normalized = normalizePath(path);
  visualizerStore.update((s) => ({ ...s, activeFilePath: normalized }));
  if (get(visualizerStore).mode === 'single_file') {
    void runAnalysis();
  }
}

export function updateActiveFileContent(content: string): void {
  visualizerStore.update((s) => ({
    ...s,
    files: s.files.map((f) =>
      f.path === s.activeFilePath ? { ...f, content } : f,
    ),
  }));
}

export function selectNode(nodeId: string | null): void {
  const state = get(visualizerStore);
  const frame = get(currentFrame);
  const node = frame?.nodes.find((n) => n.id === nodeId);
  const nextActiveFile =
    node?.source?.filePath && state.files.some((f) => f.path === node.source?.filePath)
      ? node.source.filePath
      : state.activeFilePath;

  visualizerStore.update((s) => ({
    ...s,
    selectedNodeId: nodeId,
    activeFilePath: nextActiveFile,
  }));
}

export function loadPreset(preset: SamplePreset): void {
  stopPlayback();
  visualizerStore.update((s) => ({
    ...s,
    files: preset.files.map((f) => ({ ...f })),
    activeFilePath: preset.activeFilePath,
    mode: preset.defaultMode,
    preferredViewMode: preset.defaultViewMode,
    activePresetId: preset.id,
  }));
  void runAnalysis();
}

export function loadCustomFiles(files: ProjectFile[], preferredMode?: AnalysisMode): void {
  if (files.length === 0) return;
  stopPlayback();
  const normalized = files.map((f) => ({
    path: normalizePath(f.path),
    content: f.content,
  }));
  const nextMode: AnalysisMode =
    preferredMode ?? (normalized.length > 1 ? 'full_project' : 'single_file');

  visualizerStore.update((s) => ({
    ...s,
    files: normalized,
    activeFilePath: normalized[0].path,
    mode: nextMode,
    preferredViewMode: nextMode === 'full_project' ? 'project_graph' : 'runtime_trace',
    activePresetId: 'custom',
  }));
  void runAnalysis();
}

export function createBlankFile(filePath: string, content = ''): void {
  const norm = normalizePath(filePath);
  if (!norm) return;
  visualizerStore.update((s) => {
    const exists = s.files.some((f) => f.path === norm);
    const nextFiles = exists
      ? s.files
      : [...s.files, { path: norm, content }];
    return {
      ...s,
      files: nextFiles,
      activeFilePath: norm,
      activePresetId: 'custom',
    };
  });
  void runAnalysis();
}

export function toggleExtensionEnabled(id: string): void {
  extensionRegistry.toggle(id);
  extensionSnapshots.set(extensionRegistry.getSnapshots());
  void runAnalysis();
}

export function resetExtensionDefaults(): void {
  extensionRegistry.resetDefaults();
  extensionSnapshots.set(extensionRegistry.getSnapshots());
  void runAnalysis();
}
