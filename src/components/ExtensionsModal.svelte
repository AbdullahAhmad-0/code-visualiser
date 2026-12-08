<script lang="ts">
  import {
    extensionSnapshots,
    resetExtensionDefaults,
    toggleExtensionEnabled,
  } from '../stores/visualizer.store';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();
</script>

{#if open}
  <div
    class="backdrop"
    role="presentation"
    onclick={onClose}
    onkeydown={(e) => e.key === 'Escape' && onClose()}
  >
    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      aria-label="Extensions Manager"
      tabindex="-1"
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => e.key === 'Escape' && onClose()}
    >
      <div class="modal-header">
        <div>
          <h2>Extensions Manager</h2>
          <p>Enable or disable modular client-side analyzers and config parsers.</p>
        </div>
        <div class="header-actions">
          <button type="button" class="btn" onclick={resetExtensionDefaults}>
            Reset Defaults
          </button>
          <button type="button" class="btn close" onclick={onClose}>Close</button>
        </div>
      </div>

      <div class="extension-list">
        {#each $extensionSnapshots as ext (ext.id)}
          <div class="ext-card" class:disabled={!ext.enabled}>
            <div class="ext-info">
              <div class="ext-title-row">
                <h3>{ext.name}</h3>
                <span class="ext-id">{ext.id}</span>
                <span class="ext-ver">v{ext.version}</span>
              </div>
              <p>{ext.description}</p>
              <div class="ext-tags">
                {#each ext.supportedModes as mode (mode)}
                  <span class="tag mode">{mode}</span>
                {/each}
                {#each ext.patternLabels.slice(0, 4) as pattern (pattern)}
                  <span class="tag pattern">{pattern}</span>
                {/each}
              </div>
            </div>

            <label class="toggle">
              <input
                type="checkbox"
                checked={ext.enabled}
                onchange={() => toggleExtensionEnabled(ext.id)}
              />
              <span>{ext.enabled ? 'Enabled' : 'Disabled'}</span>
            </label>
          </div>
        {/each}
      </div>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: var(--cv-modal-backdrop);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    z-index: 50;
  }

  .modal {
    width: min(760px, 100%);
    max-height: 84vh;
    background: var(--cv-panel-bg);
    border: 1px solid var(--cv-border-strong);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 24px 60px rgba(2, 6, 23, 0.75);
  }

  .modal-header {
    padding: 16px 20px;
    border-bottom: 1px solid var(--cv-border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .modal-header h2 {
    margin: 0;
    font-size: 16px;
    color: var(--cv-text-primary);
  }

  .modal-header p {
    margin: 4px 0 0 0;
    font-size: 12px;
    color: var(--cv-text-secondary);
  }

  .header-actions {
    display: flex;
    gap: 8px;
  }

  .btn {
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-primary);
    font-size: 12px;
    padding: 6px 12px;
    border-radius: 6px;
    cursor: pointer;
  }

  .btn:hover {
    background: var(--cv-panel-hover);
    border-color: var(--cv-accent-primary);
  }

  .btn.close {
    border-color: var(--cv-accent-primary);
    color: var(--cv-accent-primary);
    background: var(--cv-accent-primary-soft);
  }

  .extension-list {
    padding: 14px 20px 20px 20px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .ext-card {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 14px;
    border-radius: 9px;
    border: 1px dashed var(--cv-border-strong);
    background: var(--cv-panel-elevated);
  }

  .ext-card.disabled {
    opacity: 0.62;
  }

  .ext-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .ext-title-row h3 {
    margin: 0;
    font-size: 13.5px;
    color: var(--cv-text-primary);
  }

  .ext-id,
  .ext-ver {
    font-family: var(--cv-font-mono);
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--cv-app-bg);
    color: var(--cv-text-accent);
  }

  .ext-info p {
    margin: 5px 0 8px 0;
    font-size: 12px;
    color: var(--cv-text-secondary);
    line-height: 1.45;
  }

  .ext-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .tag {
    font-family: var(--cv-font-mono);
    font-size: 10.5px;
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid var(--cv-border-subtle);
  }

  .tag.mode {
    color: var(--cv-accent-success);
    background: var(--cv-accent-success-soft);
  }

  .tag.pattern {
    color: var(--cv-text-muted);
    background: var(--cv-app-bg);
  }

  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--cv-text-primary);
    cursor: pointer;
    flex-shrink: 0;
    padding-top: 2px;
  }

  .toggle input {
    accent-color: var(--cv-accent-primary);
    width: 16px;
    height: 16px;
    cursor: pointer;
  }
</style>
