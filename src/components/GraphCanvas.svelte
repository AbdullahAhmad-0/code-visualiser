<script lang="ts">
  import { LAYOUT_CONFIG, THEME_CONFIG } from '../config';
  import {
    currentFrame,
    selectNode,
    visualizerStore,
  } from '../stores/visualizer.store';
  import type { RoutedEdge } from '../types';
  import ScopeNodeCard from './ScopeNodeCard.svelte';

  let viewportEl: HTMLDivElement | undefined = $state();
  let panX = $state(24);
  let panY = $state(24);
  let zoom = $state(1);
  let isPanning = $state(false);
  let lastPointerX = 0;
  let lastPointerY = 0;

  let layout = $derived($visualizerStore.currentLayout);
  let frame = $derived($currentFrame);

  function edgePathD(routed: RoutedEdge | undefined): string {
    if (!routed || routed.points.length < 4) return '';
    const [p0, c1, c2, p3] = routed.points;
    return `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p3.x} ${p3.y}`;
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    isPanning = true;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: PointerEvent) {
    if (!isPanning) return;
    panX += event.clientX - lastPointerX;
    panY += event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
  }

  function handlePointerUp(event: PointerEvent) {
    if (!isPanning) return;
    isPanning = false;
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
  }

  function handleWheel(event: WheelEvent) {
    event.preventDefault();
    const direction = event.deltaY < 0 ? 1 : -1;
    const nextZoom = Math.min(
      LAYOUT_CONFIG.canvas.maxZoom,
      Math.max(
        LAYOUT_CONFIG.canvas.minZoom,
        zoom + direction * LAYOUT_CONFIG.canvas.zoomStep,
      ),
    );
    if (!viewportEl) {
      zoom = nextZoom;
      return;
    }
    const rect = viewportEl.getBoundingClientRect();
    const cursorX = event.clientX - rect.left;
    const cursorY = event.clientY - rect.top;
    const ratio = nextZoom / zoom;
    panX = cursorX - (cursorX - panX) * ratio;
    panY = cursorY - (cursorY - panY) * ratio;
    zoom = nextZoom;
  }

  export function fitToView() {
    if (!viewportEl || !layout) return;
    const rect = viewportEl.getBoundingClientRect();
    const pad = LAYOUT_CONFIG.canvas.fitPadding;
    const availW = Math.max(200, rect.width - pad);
    const availH = Math.max(200, rect.height - pad);
    const scaleX = availW / layout.width;
    const scaleY = availH / layout.height;
    const nextZoom = Math.min(
      1.15,
      Math.max(LAYOUT_CONFIG.canvas.minZoom, Math.min(scaleX, scaleY)),
    );
    zoom = nextZoom;
    panX = Math.max(16, (rect.width - layout.width * nextZoom) / 2);
    panY = Math.max(16, (rect.height - layout.height * nextZoom) / 2);
  }

  function adjustZoom(delta: number) {
    zoom = Math.min(
      LAYOUT_CONFIG.canvas.maxZoom,
      Math.max(LAYOUT_CONFIG.canvas.minZoom, zoom + delta),
    );
  }
</script>

<div class="canvas-shell">
  <div class="canvas-hud">
    <div class="hud-left">
      <span class="hud-chip">
        View: <strong>{$visualizerStore.analysisResult.viewMode}</strong>
      </span>
      {#if $visualizerStore.matchedExtensions.length > 0}
        <span class="hud-chip">
          Ext: <strong>{$visualizerStore.matchedExtensions.join(', ')}</strong>
        </span>
      {/if}
      {#if frame}
        <span class="hud-chip">
          {frame.nodes.length} nodes · {frame.edges.length} edges
        </span>
      {/if}
    </div>

    <div class="hud-right">
      <button type="button" onclick={() => adjustZoom(-LAYOUT_CONFIG.canvas.zoomStep)} title="Zoom out">
        −
      </button>
      <span class="zoom-readout">{Math.round(zoom * 100)}%</span>
      <button type="button" onclick={() => adjustZoom(LAYOUT_CONFIG.canvas.zoomStep)} title="Zoom in">
        +
      </button>
      <button type="button" onclick={fitToView} title="Fit graph in view">
        Fit
      </button>
    </div>
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    bind:this={viewportEl}
    class="viewport"
    class:panning={isPanning}
    role="region"
    aria-label="Interactive Node Graph Canvas"
    style:background-color={THEME_CONFIG.surface.canvasBg}
    style:background-image="radial-gradient({THEME_CONFIG.surface.canvasGridDot} {LAYOUT_CONFIG.canvas.gridDotRadius}px, transparent {LAYOUT_CONFIG.canvas.gridDotRadius}px)"
    style:background-size="{LAYOUT_CONFIG.canvas.gridSpacing}px {LAYOUT_CONFIG.canvas.gridSpacing}px"
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    onwheel={handleWheel}
  >
    {#if $visualizerStore.errorMessage}
      <div class="empty-overlay error">
        <h3>Analysis Error</h3>
        <p>{$visualizerStore.errorMessage}</p>
      </div>
    {:else if !frame || frame.nodes.length === 0}
      <div class="empty-overlay">
        <h3>No Graph Nodes</h3>
        <p>Select a sample preset, upload files, or edit code and click Analyze.</p>
      </div>
    {:else if layout}
      <div
        class="world"
        style:width="{layout.width}px"
        style:height="{layout.height}px"
        style:transform="translate({panX}px, {panY}px) scale({zoom})"
      >
        <svg class="edge-layer" width={layout.width} height={layout.height}>
          <defs>
            <marker
              id="cv-arrow-default"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill={THEME_CONFIG.edgeStates.default.stroke} />
            </marker>
            <marker
              id="cv-arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill={THEME_CONFIG.edgeStates.active.stroke} />
            </marker>
          </defs>

          {#each frame.edges as edge (edge.id)}
            {@const routed = layout.edges[edge.id]}
            {@const edgeTheme = THEME_CONFIG.edgeStates[edge.state]}
            {#if routed}
              <path
                d={edgePathD(routed)}
                fill="none"
                stroke={edgeTheme.stroke}
                stroke-width={edgeTheme.strokeWidth}
                stroke-dasharray={edgeTheme.dashArray}
                marker-end={edge.state === 'active'
                  ? 'url(#cv-arrow-active)'
                  : 'url(#cv-arrow-default)'}
                class:animated-edge={edge.animated || edge.state === 'active'}
              />
            {/if}
          {/each}
        </svg>

        {#each frame.edges as edge (edge.id)}
          {@const routed = layout.edges[edge.id]}
          {@const edgeTheme = THEME_CONFIG.edgeStates[edge.state]}
          {#if routed && (edge.label || edge.badgeText)}
            <div
              class="edge-label"
              style:left="{routed.labelPosition.x}px"
              style:top="{routed.labelPosition.y}px"
              style:background={edgeTheme.labelBg}
              style:border-color={edgeTheme.labelBorder}
              style:color={edgeTheme.labelText}
            >
              {#if edge.label}
                <span>{edge.label}</span>
              {/if}
              {#if edge.badgeText}
                <span
                  class="edge-badge"
                  style:background={edgeTheme.badgeBg}
                  style:color={edgeTheme.badgeText}
                >
                  {edge.badgeText}
                </span>
              {/if}
            </div>
          {/if}
        {/each}

        {#each frame.nodes as node (node.id)}
          {@const pos = layout.nodes[node.id]}
          {#if pos}
            <ScopeNodeCard
              {node}
              {pos}
              selected={$visualizerStore.selectedNodeId === node.id}
              onSelect={(id) => selectNode(id)}
            />
          {/if}
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .canvas-shell {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .canvas-hud {
    position: absolute;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    pointer-events: none;
    z-index: 10;
  }

  .hud-left,
  .hud-right {
    display: flex;
    align-items: center;
    gap: 6px;
    pointer-events: auto;
  }

  .hud-chip {
    background: var(--cv-panel-bg);
    border: 1px solid var(--cv-border-strong);
    color: var(--cv-text-secondary);
    font-size: 11px;
    padding: 4px 9px;
    border-radius: 6px;
    opacity: 0.94;
  }

  .hud-chip strong {
    color: var(--cv-text-primary);
    font-family: var(--cv-font-mono);
  }

  .hud-right {
    background: var(--cv-panel-bg);
    border: 1px solid var(--cv-border-strong);
    border-radius: 7px;
    padding: 2px 4px;
  }

  .hud-right button {
    border: none;
    background: transparent;
    color: var(--cv-text-primary);
    font-size: 12px;
    font-weight: 600;
    padding: 4px 8px;
    border-radius: 5px;
    cursor: pointer;
  }

  .hud-right button:hover {
    background: var(--cv-panel-hover);
  }

  .zoom-readout {
    font-family: var(--cv-font-mono);
    font-size: 11px;
    color: var(--cv-text-secondary);
    min-width: 40px;
    text-align: center;
  }

  .viewport {
    position: relative;
    flex: 1;
    overflow: hidden;
    cursor: grab;
    touch-action: none;
  }

  .viewport.panning {
    cursor: grabbing;
  }

  .world {
    position: absolute;
    top: 0;
    left: 0;
    transform-origin: 0 0;
  }

  .edge-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
  }

  .animated-edge {
    animation: cv-dash-flow 0.9s linear infinite;
  }

  .edge-label {
    position: absolute;
    transform: translate(-50%, -50%);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border-radius: 999px;
    border: 1px solid;
    font-size: 11px;
    font-weight: 500;
    white-space: nowrap;
    pointer-events: none;
    box-shadow: 0 4px 12px rgba(2, 6, 23, 0.55);
  }

  .edge-badge {
    font-family: var(--cv-font-mono);
    font-size: 10.5px;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 999px;
  }

  .empty-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 24px;
    color: var(--cv-text-secondary);
  }

  .empty-overlay h3 {
    margin: 0 0 6px 0;
    font-size: 15px;
    color: var(--cv-text-primary);
  }

  .empty-overlay p {
    margin: 0;
    font-size: 12.5px;
    max-width: 380px;
  }

  .empty-overlay.error h3 {
    color: var(--cv-accent-error);
  }
</style>
