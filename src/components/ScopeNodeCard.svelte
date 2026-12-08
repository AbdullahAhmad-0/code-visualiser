<script lang="ts">
  import { THEME_CONFIG } from '../config';
  import type { GraphNodeIR, PositionedNode } from '../types';

  interface Props {
    node: GraphNodeIR;
    pos: PositionedNode;
    selected: boolean;
    onSelect: (id: string) => void;
  }

  let { node, pos, selected, onSelect }: Props = $props();

  let stateTheme = $derived(
    THEME_CONFIG.nodeStates[selected && node.state === 'default' ? 'active' : node.state],
  );
</script>

<div
  class="scope-node"
  class:selected
  role="button"
  tabindex="0"
  onclick={(e) => {
    e.stopPropagation();
    onSelect(node.id);
  }}
  onkeydown={(e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(node.id);
    }
  }}
  style:left="{pos.x}px"
  style:top="{pos.y}px"
  style:width="{pos.width}px"
  style:min-height="{pos.height}px"
  style:border="{stateTheme.borderWidth} {stateTheme.borderStyle} {stateTheme.borderColor}"
  style:background={stateTheme.background}
  style:box-shadow={stateTheme.glow}
>
  <div class="node-header" style:background={stateTheme.headerBg}>
    <div class="header-top">
      {#if node.badge}
        <span
          class="node-badge"
          style:background={stateTheme.badgeBg}
          style:color={stateTheme.badgeText}
        >
          {node.badge}
        </span>
      {/if}
      {#if node.source}
        <span class="source-line">L{node.source.startLine}</span>
      {/if}
    </div>
    <div class="node-title" style:color={stateTheme.titleColor} title={node.title}>
      {node.title}
    </div>
  </div>

  <div class="node-body">
    {#if node.entries.length > 0}
      {#if node.tableTitle}
        <div class="table-title">{node.tableTitle}</div>
      {/if}
      <div class="kv-table">
        <div class="kv-head">
          <span>Key</span>
          <span>Value</span>
        </div>
        {#each node.entries as entry, idx (entry.key + '_' + idx)}
          <div class="kv-row" class:changed={entry.changed} class:alt={idx % 2 === 1}>
            <span class="kv-key" title={entry.key}>{entry.key}</span>
            <span class="kv-val" title={`${entry.value}${entry.valueType ? ` (${entry.valueType})` : ''}`}>
              {entry.value}
            </span>
          </div>
        {/each}
      </div>
    {:else}
      <div class="empty-entries">No local entries</div>
    {/if}
  </div>
</div>

<style>
  .scope-node {
    position: absolute;
    border-radius: 10px;
    overflow: hidden;
    cursor: pointer;
    user-select: none;
    transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
  }

  .scope-node.selected {
    outline: 2px solid var(--cv-accent-primary);
    outline-offset: 3px;
  }

  .scope-node:focus-visible {
    outline: 2px solid var(--cv-accent-primary);
    outline-offset: 3px;
  }

  .node-header {
    padding: 8px 11px 7px 11px;
    border-bottom: 1px dashed var(--cv-table-border);
  }

  .header-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 3px;
  }

  .node-badge {
    font-family: var(--cv-font-mono);
    font-size: 10px;
    font-weight: 700;
    text-transform: lowercase;
    padding: 1px 6px;
    border-radius: 4px;
    letter-spacing: 0.02em;
  }

  .source-line {
    font-family: var(--cv-font-mono);
    font-size: 10px;
    color: var(--cv-text-muted);
  }

  .node-title {
    font-family: var(--cv-font-mono);
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .node-body {
    padding: 8px 10px 10px 10px;
  }

  .table-title {
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--cv-text-muted);
    margin-bottom: 5px;
  }

  .kv-table {
    border: 1px solid var(--cv-table-border);
    border-radius: 6px;
    overflow: hidden;
    font-family: var(--cv-font-mono);
    font-size: 11.5px;
  }

  .kv-head {
    display: grid;
    grid-template-columns: 42% 58%;
    background: var(--cv-table-header-bg);
    color: var(--cv-table-header-text);
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    border-bottom: 1px solid var(--cv-table-border);
  }

  .kv-head span,
  .kv-row span {
    padding: 4px 7px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .kv-head span:first-child,
  .kv-row span:first-child {
    border-right: 1px solid var(--cv-table-border);
  }

  .kv-row {
    display: grid;
    grid-template-columns: 42% 58%;
    background: var(--cv-table-row-bg);
    border-bottom: 1px solid var(--cv-table-border);
  }

  .kv-row:last-child {
    border-bottom: none;
  }

  .kv-row.alt {
    background: var(--cv-table-row-alt-bg);
  }

  .kv-row.changed {
    background: var(--cv-table-changed-bg);
  }

  .kv-row.changed .kv-val {
    color: var(--cv-table-changed-text);
    font-weight: 700;
  }

  .kv-key {
    color: var(--cv-code-key);
  }

  .kv-val {
    color: var(--cv-code-value);
  }

  .empty-entries {
    font-family: var(--cv-font-mono);
    font-size: 11px;
    color: var(--cv-text-muted);
    text-align: center;
    padding: 4px 0;
  }
</style>
