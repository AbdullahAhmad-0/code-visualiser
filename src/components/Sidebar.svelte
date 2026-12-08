<script lang="ts">
  import { SAMPLE_PRESETS } from '../services/samples';
  import {
    createBlankFile,
    loadCustomFiles,
    loadPreset,
    selectFile,
    visualizerStore,
  } from '../stores/visualizer.store';
  import type { ProjectFile } from '../types';

  let newFileName = $state('');
  let isDragging = $state(false);
  let singleFileInput: HTMLInputElement | undefined = $state();
  let folderInput: HTMLInputElement | undefined = $state();

  async function readFileList(list: FileList | null): Promise<ProjectFile[]> {
    if (!list || list.length === 0) return [];
    const results: ProjectFile[] = [];
    for (const file of Array.from(list)) {
      if (file.size > 1024 * 1024) continue;
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        file.name;
      if (relPath.includes('node_modules/') || relPath.includes('.git/')) continue;
      const content = await file.text();
      results.push({ path: relPath, content });
    }
    return results;
  }

  async function handleFileInput(event: Event, asProject: boolean) {
    const target = event.target as HTMLInputElement;
    const loaded = await readFileList(target.files);
    if (loaded.length > 0) {
      loadCustomFiles(loaded, asProject || loaded.length > 1 ? 'full_project' : 'single_file');
    }
    target.value = '';
  }

  async function handleDrop(event: DragEvent) {
    event.preventDefault();
    isDragging = false;
    const loaded = await readFileList(event.dataTransfer?.files ?? null);
    if (loaded.length > 0) {
      loadCustomFiles(loaded);
    }
  }

  function handleAddFile(event: Event) {
    event.preventDefault();
    const trimmed = newFileName.trim();
    if (!trimmed) return;
    createBlankFile(trimmed, '// Edit file content and click Analyze\n');
    newFileName = '';
  }

  function handlePresetChange(event: Event) {
    const id = (event.target as HTMLSelectElement).value;
    const preset = SAMPLE_PRESETS.find((p) => p.id === id);
    if (preset) loadPreset(preset);
  }
</script>

<aside
  class="sidebar"
  class:dragging={isDragging}
  ondragover={(e) => {
    e.preventDefault();
    isDragging = true;
  }}
  ondragleave={() => (isDragging = false)}
  ondrop={handleDrop}
>
  <section class="section">
    <div class="section-header">
      <h2>Sample Workspaces</h2>
    </div>
    <select
      class="preset-select"
      value={$visualizerStore.activePresetId}
      onchange={handlePresetChange}
      aria-label="Sample Presets"
    >
      {#each SAMPLE_PRESETS as preset (preset.id)}
        <option value={preset.id}>{preset.name}</option>
      {/each}
      {#if $visualizerStore.activePresetId === 'custom'}
        <option value="custom">Custom Uploaded Workspace</option>
      {/if}
    </select>
    <p class="preset-desc">
      {SAMPLE_PRESETS.find((p) => p.id === $visualizerStore.activePresetId)?.description ??
        'Custom client-side workspace loaded in browser memory.'}
    </p>
  </section>

  <section class="section">
    <div class="section-header">
      <h2>Load Files / Project</h2>
    </div>
    <div class="upload-actions">
      <button type="button" class="btn" onclick={() => singleFileInput?.click()}>
        Open File(s)
      </button>
      <button type="button" class="btn" onclick={() => folderInput?.click()}>
        Open Folder
      </button>
    </div>
    <input
      bind:this={singleFileInput}
      type="file"
      multiple
      hidden
      onchange={(e) => handleFileInput(e, false)}
    />
    <input
      bind:this={folderInput}
      type="file"
      webkitdirectory
      multiple
      hidden
      onchange={(e) => handleFileInput(e, true)}
    />
    <div class="drop-hint">Drop files here for instant local analysis</div>
  </section>

  <section class="section files-section">
    <div class="section-header">
      <h2>Workspace Files ({$visualizerStore.files.length})</h2>
    </div>

    <form class="new-file-form" onsubmit={handleAddFile}>
      <input
        type="text"
        bind:value={newFileName}
        placeholder="New file (e.g. app.py)"
        aria-label="New file path"
      />
      <button type="submit">+</button>
    </form>

    <ul class="file-list">
      {#each $visualizerStore.files as file (file.path)}
        <li>
          <button
            type="button"
            class="file-item"
            class:active={file.path === $visualizerStore.activeFilePath}
            onclick={() => selectFile(file.path)}
            title={file.path}
          >
            <span class="file-dot">•</span>
            <span class="file-path">{file.path}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>

  {#if $visualizerStore.scanSummary}
    <section class="section stats">
      <div class="section-header">
        <h2>WASM Scan Summary</h2>
      </div>
      <div class="stat-grid">
        <div><span>Files</span><strong>{$visualizerStore.scanSummary.analyzedFiles}</strong></div>
        <div><span>Lines</span><strong>{$visualizerStore.scanSummary.totalLines}</strong></div>
        <div>
          <span>Size</span>
          <strong>{($visualizerStore.scanSummary.totalBytes / 1024).toFixed(1)} KB</strong>
        </div>
      </div>
    </section>
  {/if}
</aside>

<style>
  .sidebar {
    width: 260px;
    background: var(--cv-panel-bg);
    border-right: 1px solid var(--cv-border-subtle);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    flex-shrink: 0;
    transition: outline 0.15s ease;
  }

  .sidebar.dragging {
    outline: 2px dashed var(--cv-accent-primary);
    outline-offset: -4px;
  }

  .section {
    padding: 12px 14px;
    border-bottom: 1px solid var(--cv-border-subtle);
  }

  .section-header h2 {
    margin: 0 0 8px 0;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--cv-text-muted);
  }

  .preset-select {
    width: 100%;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-primary);
    font-size: 12px;
    outline: none;
  }

  .preset-desc {
    margin: 7px 0 0 0;
    font-size: 11px;
    line-height: 1.45;
    color: var(--cv-text-secondary);
  }

  .upload-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .btn {
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-primary);
    font-size: 12px;
    cursor: pointer;
  }

  .btn:hover {
    background: var(--cv-panel-hover);
    border-color: var(--cv-accent-primary);
  }

  .drop-hint {
    margin-top: 8px;
    font-size: 11px;
    text-align: center;
    padding: 7px;
    border-radius: 6px;
    border: 1px dashed var(--cv-border-strong);
    color: var(--cv-text-muted);
  }

  .files-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .new-file-form {
    display: flex;
    gap: 6px;
    margin-bottom: 8px;
  }

  .new-file-form input {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    font-size: 12px;
    border-radius: 6px;
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-code-bg);
    color: var(--cv-text-primary);
    outline: none;
  }

  .new-file-form button {
    width: 28px;
    border-radius: 6px;
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-accent-primary);
    font-weight: 700;
    cursor: pointer;
  }

  .file-list {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    flex: 1;
  }

  .file-item {
    width: 100%;
    text-align: left;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--cv-text-secondary);
    font-family: var(--cv-font-mono);
    font-size: 12px;
    cursor: pointer;
  }

  .file-item:hover {
    background: var(--cv-panel-hover);
    color: var(--cv-text-primary);
  }

  .file-item.active {
    background: var(--cv-accent-primary-soft);
    border-color: var(--cv-accent-primary);
    color: var(--cv-text-primary);
  }

  .file-dot {
    color: var(--cv-accent-primary);
    font-size: 14px;
    line-height: 1;
  }

  .file-path {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stats {
    border-bottom: none;
  }

  .stat-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .stat-grid > div {
    background: var(--cv-panel-elevated);
    border: 1px solid var(--cv-border-subtle);
    border-radius: 6px;
    padding: 6px;
    text-align: center;
  }

  .stat-grid span {
    display: block;
    font-size: 10px;
    color: var(--cv-text-muted);
  }

  .stat-grid strong {
    font-size: 12px;
    font-family: var(--cv-font-mono);
    color: var(--cv-text-primary);
  }
</style>
