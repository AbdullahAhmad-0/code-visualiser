<script lang="ts">
  import { selectFile, visualizerStore } from '../stores/visualizer.store';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();

  let diagnostics = $derived($visualizerStore.analysisResult.diagnostics);
</script>

{#if open}
  <section class="diag-drawer" aria-label="Analysis Diagnostics">
    <div class="diag-header">
      <span>Diagnostics ({diagnostics.length})</span>
      <button type="button" onclick={onClose}>✕</button>
    </div>

    {#if diagnostics.length === 0}
      <div class="diag-empty">No warnings or errors reported.</div>
    {:else}
      <ul class="diag-list">
        {#each diagnostics as item, idx (item.filePath + '_' + idx)}
          <li class={`diag-item ${item.severity}`}>
            <button type="button" onclick={() => selectFile(item.filePath)}>
              <span class="sev">{item.severity.toUpperCase()}</span>
              <span class="loc">{item.filePath}:{item.line}</span>
              <span class="msg">{item.message}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .diag-drawer {
    height: 156px;
    background: var(--cv-panel-bg);
    border-top: 1px solid var(--cv-border-strong);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
  }

  .diag-header {
    padding: 6px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--cv-text-secondary);
    border-bottom: 1px solid var(--cv-border-subtle);
  }

  .diag-header button {
    border: none;
    background: transparent;
    color: var(--cv-text-secondary);
    cursor: pointer;
    font-size: 13px;
  }

  .diag-empty {
    padding: 16px;
    font-size: 12px;
    color: var(--cv-text-muted);
  }

  .diag-list {
    list-style: none;
    margin: 0;
    padding: 6px 10px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .diag-item button {
    width: 100%;
    text-align: left;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border-radius: 6px;
    border: 1px solid var(--cv-border-subtle);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-primary);
    font-size: 12px;
    cursor: pointer;
  }

  .diag-item button:hover {
    background: var(--cv-panel-hover);
  }

  .sev {
    font-family: var(--cv-font-mono);
    font-size: 10px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 4px;
  }

  .diag-item.info .sev {
    background: var(--cv-accent-primary-soft);
    color: var(--cv-accent-primary);
  }

  .diag-item.warning .sev {
    background: var(--cv-accent-warning-soft);
    color: var(--cv-accent-warning);
  }

  .diag-item.error .sev {
    background: var(--cv-accent-error-soft);
    color: var(--cv-accent-error);
  }

  .loc {
    font-family: var(--cv-font-mono);
    color: var(--cv-text-accent);
    white-space: nowrap;
  }

  .msg {
    color: var(--cv-text-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
