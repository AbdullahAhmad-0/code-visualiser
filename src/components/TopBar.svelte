<script lang="ts">
  import { APP_CONFIG } from '../config';
  import type { AnalysisMode, LayoutDirection, ViewMode } from '../types';
  import {
    extensionSnapshots,
    setAnalysisMode,
    setLayoutDirection,
    setPreferredViewMode,
    visualizerStore,
  } from '../stores/visualizer.store';

  interface Props {
    onOpenExtensions: () => void;
    onToggleDiagnostics: () => void;
    showDiagnostics: boolean;
  }

  let { onOpenExtensions, onToggleDiagnostics, showDiagnostics }: Props = $props();

  let enabledCount = $derived($extensionSnapshots.filter((e) => e.enabled).length);
  let diagCount = $derived($visualizerStore.analysisResult.diagnostics.length);
  let hasErrors = $derived(
    $visualizerStore.analysisResult.diagnostics.some((d) => d.severity === 'error'),
  );

  function handleModeChange(mode: AnalysisMode) {
    setAnalysisMode(mode);
  }

  function handleViewChange(event: Event) {
    const value = (event.target as HTMLSelectElement).value as ViewMode;
    setPreferredViewMode(value);
  }

  function handleDirectionToggle() {
    const next: LayoutDirection =
      $visualizerStore.layoutDirection === 'TB' ? 'LR' : 'TB';
    void setLayoutDirection(next);
  }
</script>

<header class="topbar">
  <div class="brand">
    <span class="brand-mark" aria-hidden="true">◇</span>
    <div class="brand-text">
      <h1>{APP_CONFIG.appName}</h1>
      <span class="subtitle">Client-Side WASM + Web Worker Flow Inspector</span>
    </div>
  </div>

  <div class="controls">
    <div class="segmented" role="group" aria-label="Analysis Mode">
      <button
        type="button"
        class:active={$visualizerStore.mode === 'single_file'}
        onclick={() => handleModeChange('single_file')}
      >
        Single File
      </button>
      <button
        type="button"
        class:active={$visualizerStore.mode === 'full_project'}
        onclick={() => handleModeChange('full_project')}
      >
        Full Project
      </button>
    </div>

    <label class="select-wrap">
      <span>View</span>
      <select
        value={$visualizerStore.preferredViewMode}
        onchange={handleViewChange}
        aria-label="View Mode"
      >
        <option value="runtime_trace">Runtime Trace</option>
        <option value="static_ast">Static AST</option>
        <option value="project_graph">Project Graph</option>
        <option value="config_tree">Config Tree</option>
      </select>
    </label>

    <button
      type="button"
      class="tool-btn"
      onclick={handleDirectionToggle}
      title="Toggle graph layout direction"
    >
      Layout: <strong>{$visualizerStore.layoutDirection}</strong>
    </button>

    <button
      type="button"
      class="tool-btn"
      class:warn={diagCount > 0 && !hasErrors}
      class:err={hasErrors}
      class:selected={showDiagnostics}
      onclick={onToggleDiagnostics}
    >
      Diagnostics ({diagCount})
    </button>

    <button type="button" class="tool-btn primary" onclick={onOpenExtensions}>
      Extensions ({enabledCount}/{$extensionSnapshots.length})
    </button>
  </div>
</header>

<style>
  .topbar {
    height: 54px;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    background: var(--cv-panel-bg);
    border-bottom: 1px solid var(--cv-border-subtle);
    flex-shrink: 0;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .brand-mark {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    display: grid;
    place-items: center;
    font-size: 16px;
    color: var(--cv-accent-primary);
    background: var(--cv-accent-primary-soft);
    border: 1px dashed var(--cv-accent-primary);
    flex-shrink: 0;
  }

  .brand-text h1 {
    margin: 0;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: var(--cv-text-primary);
    white-space: nowrap;
  }

  .subtitle {
    display: block;
    font-size: 11px;
    color: var(--cv-text-muted);
    white-space: nowrap;
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .segmented {
    display: inline-flex;
    background: var(--cv-app-bg);
    border: 1px solid var(--cv-border-strong);
    border-radius: 7px;
    padding: 2px;
  }

  .segmented button {
    border: none;
    background: transparent;
    color: var(--cv-text-secondary);
    font-size: 12px;
    font-weight: 500;
    padding: 5px 10px;
    border-radius: 5px;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }

  .segmented button.active {
    background: var(--cv-accent-primary-soft);
    color: var(--cv-accent-primary);
  }

  .select-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--cv-text-secondary);
    background: var(--cv-panel-elevated);
    border: 1px solid var(--cv-border-strong);
    border-radius: 7px;
    padding: 4px 8px;
  }

  .select-wrap select {
    background: transparent;
    border: none;
    color: var(--cv-text-primary);
    font-size: 12px;
    outline: none;
    cursor: pointer;
  }

  .select-wrap select option {
    background: var(--cv-panel-bg);
    color: var(--cv-text-primary);
  }

  .tool-btn {
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-primary);
    font-size: 12px;
    padding: 6px 10px;
    border-radius: 7px;
    cursor: pointer;
    transition: border-color 0.15s ease, background 0.15s ease;
  }

  .tool-btn:hover {
    background: var(--cv-panel-hover);
    border-color: var(--cv-accent-primary);
  }

  .tool-btn.primary {
    border-color: var(--cv-accent-primary);
    color: var(--cv-accent-primary);
    background: var(--cv-accent-primary-soft);
  }

  .tool-btn.warn {
    border-color: var(--cv-accent-warning);
    color: var(--cv-accent-warning);
  }

  .tool-btn.err {
    border-color: var(--cv-accent-error);
    color: var(--cv-accent-error);
  }

  .tool-btn.selected {
    box-shadow: 0 0 0 2px var(--cv-accent-primary-soft);
  }
</style>
