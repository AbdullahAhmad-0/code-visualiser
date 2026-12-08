<script lang="ts">
  import {
    activeFile,
    currentFrame,
    runAnalysis,
    updateActiveFileContent,
    visualizerStore,
  } from '../stores/visualizer.store';

  let editMode = $state(false);

  let lines = $derived(($activeFile?.content ?? '').split(/\r?\n/));

  let activeSpan = $derived.by(() => {
    const frame = $currentFrame;
    if (!frame || !$activeFile) return null;
    const selected = frame.nodes.find((n) => n.id === $visualizerStore.selectedNodeId);
    const active = frame.nodes.find((n) => n.id === frame.activeNodeId);
    const target = selected ?? active;
    if (!target?.source || target.source.filePath !== $activeFile.path) return null;
    return target.source;
  });

  function isLineHighlighted(lineNo: number): boolean {
    if (!activeSpan) return false;
    const end = activeSpan.endLine ?? activeSpan.startLine;
    return lineNo >= activeSpan.startLine && lineNo <= end;
  }

  function handleContentInput(event: Event) {
    const val = (event.target as HTMLTextAreaElement).value;
    updateActiveFileContent(val);
  }

  function handleEditorKeydown(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void runAnalysis();
    }
  }
</script>

<section class="code-pane">
  <div class="pane-header">
    <div class="file-meta">
      <span class="file-badge">SOURCE</span>
      <span class="file-name">{$activeFile?.path ?? 'No file selected'}</span>
      <span class="line-count">{lines.length} lines</span>
    </div>
    <div class="pane-actions">
      <button
        type="button"
        class="action-btn"
        class:active={editMode}
        onclick={() => (editMode = !editMode)}
      >
        {editMode ? 'Inspect Lines' : 'Edit Code'}
      </button>
      <button
        type="button"
        class="action-btn run"
        disabled={$visualizerStore.isAnalyzing}
        onclick={() => void runAnalysis()}
      >
        {$visualizerStore.isAnalyzing ? 'Analyzing...' : 'Analyze'}
      </button>
    </div>
  </div>

  {#if editMode}
    <textarea
      class="code-editor"
      value={$activeFile?.content ?? ''}
      oninput={handleContentInput}
      onkeydown={handleEditorKeydown}
      spellcheck="false"
      aria-label="File Source Editor"
    ></textarea>
  {:else}
    <div class="code-lines" role="region" aria-label="Source Code Viewer">
      {#each lines as line, idx (idx)}
        {@const lineNo = idx + 1}
        <div class="code-line" class:highlighted={isLineHighlighted(lineNo)}>
          <span class="ln">{lineNo}</span>
          <pre class="src">{line || ' '}</pre>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .code-pane {
    width: 380px;
    min-width: 280px;
    max-width: 48%;
    background: var(--cv-code-bg);
    border-right: 1px solid var(--cv-border-subtle);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    flex-shrink: 0;
  }

  .pane-header {
    height: 40px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: var(--cv-panel-bg);
    border-bottom: 1px solid var(--cv-border-subtle);
  }

  .file-meta {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .file-badge {
    font-family: var(--cv-font-mono);
    font-size: 10px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
    background: var(--cv-panel-elevated);
    color: var(--cv-text-accent);
    border: 1px solid var(--cv-border-strong);
  }

  .file-name {
    font-family: var(--cv-font-mono);
    font-size: 12px;
    color: var(--cv-text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .line-count {
    font-size: 11px;
    color: var(--cv-text-muted);
    white-space: nowrap;
  }

  .pane-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .action-btn {
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-secondary);
    font-size: 11px;
    font-weight: 600;
    padding: 4px 8px;
    border-radius: 5px;
    cursor: pointer;
  }

  .action-btn:hover,
  .action-btn.active {
    color: var(--cv-text-primary);
    border-color: var(--cv-accent-primary);
  }

  .action-btn.run {
    background: var(--cv-accent-primary-soft);
    border-color: var(--cv-accent-primary);
    color: var(--cv-accent-primary);
  }

  .action-btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .code-editor {
    flex: 1;
    width: 100%;
    border: none;
    resize: none;
    padding: 12px;
    background: var(--cv-code-bg);
    color: var(--cv-text-primary);
    font-family: var(--cv-font-mono);
    font-size: 12.5px;
    line-height: 1.55;
    outline: none;
  }

  .code-lines {
    flex: 1;
    overflow: auto;
    padding: 8px 0;
  }

  .code-line {
    display: flex;
    align-items: baseline;
    padding: 1px 12px 1px 0;
    border-left: 3px solid transparent;
  }

  .code-line.highlighted {
    background: var(--cv-code-highlight);
    border-left-color: var(--cv-code-highlight-border);
  }

  .ln {
    width: 42px;
    padding-right: 12px;
    text-align: right;
    font-family: var(--cv-font-mono);
    font-size: 11px;
    color: var(--cv-text-muted);
    user-select: none;
    flex-shrink: 0;
  }

  .src {
    margin: 0;
    font-family: var(--cv-font-mono);
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--cv-code-value);
    white-space: pre;
  }
</style>
