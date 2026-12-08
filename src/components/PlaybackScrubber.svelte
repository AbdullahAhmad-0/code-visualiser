<script lang="ts">
  import { APP_CONFIG } from '../config';
  import {
    resetPlayback,
    setPlaybackSpeed,
    setStepIndex,
    stepBack,
    stepForward,
    togglePlayback,
    visualizerStore,
  } from '../stores/visualizer.store';

  let totalFrames = $derived($visualizerStore.analysisResult.frames.length);
  let currentStep = $derived($visualizerStore.currentStepIndex);
  let canStep = $derived(totalFrames > 1);

  function handleSliderInput(event: Event) {
    const val = Number.parseInt((event.target as HTMLInputElement).value, 10);
    if (Number.isFinite(val)) {
      void setStepIndex(val);
    }
  }

  function handleSpeedChange(event: Event) {
    const val = Number.parseFloat((event.target as HTMLSelectElement).value);
    if (Number.isFinite(val)) {
      setPlaybackSpeed(val);
    }
  }
</script>

<footer class="scrubber">
  <div class="transport">
    <button
      type="button"
      class="ctrl-btn"
      disabled={!canStep || currentStep === 0}
      onclick={resetPlayback}
      title="Reset to first frame"
    >
      ⏮ Reset
    </button>
    <button
      type="button"
      class="ctrl-btn"
      disabled={!canStep || currentStep === 0}
      onclick={stepBack}
      title="Step backward"
    >
      ◀ Back
    </button>
    <button
      type="button"
      class="ctrl-btn primary"
      disabled={!canStep}
      onclick={togglePlayback}
      title={$visualizerStore.isPlaying ? 'Pause playback' : 'Play execution frames'}
    >
      {$visualizerStore.isPlaying ? '⏸ Pause' : '▶ Play'}
    </button>
    <button
      type="button"
      class="ctrl-btn"
      disabled={!canStep || currentStep >= totalFrames - 1}
      onclick={stepForward}
      title="Step forward"
    >
      Forward ▶
    </button>
  </div>

  <div class="timeline">
    <input
      type="range"
      min={0}
      max={Math.max(0, totalFrames - 1)}
      value={currentStep}
      disabled={!canStep}
      oninput={handleSliderInput}
      aria-label="Execution Step Slider"
    />
  </div>

  <div class="meta">
    <span class="step-counter">
      Step <strong>{totalFrames > 0 ? currentStep + 1 : 0}</strong> / {totalFrames}
    </span>

    <label class="speed-select">
      <span>Speed</span>
      <select
        value={$visualizerStore.playbackSpeed}
        onchange={handleSpeedChange}
        aria-label="Playback Speed"
      >
        {#each APP_CONFIG.playbackSpeedOptions as speed (speed)}
          <option value={speed}>{speed}x</option>
        {/each}
      </select>
    </label>
  </div>
</footer>

<style>
  .scrubber {
    height: 50px;
    padding: 0 16px;
    background: var(--cv-panel-bg);
    border-top: 1px solid var(--cv-border-subtle);
    display: flex;
    align-items: center;
    gap: 16px;
    flex-shrink: 0;
  }

  .transport {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .ctrl-btn {
    border: 1px solid var(--cv-border-strong);
    background: var(--cv-panel-elevated);
    color: var(--cv-text-primary);
    font-size: 12px;
    font-weight: 500;
    padding: 5px 10px;
    border-radius: 6px;
    cursor: pointer;
  }

  .ctrl-btn:hover:not(:disabled) {
    background: var(--cv-panel-hover);
    border-color: var(--cv-accent-primary);
  }

  .ctrl-btn.primary {
    border-color: var(--cv-accent-primary);
    background: var(--cv-accent-primary-soft);
    color: var(--cv-accent-primary);
    font-weight: 600;
  }

  .ctrl-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .timeline {
    flex: 1;
    display: flex;
    align-items: center;
  }

  .timeline input[type='range'] {
    width: 100%;
    accent-color: var(--cv-accent-primary);
    cursor: pointer;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-shrink: 0;
  }

  .step-counter {
    font-family: var(--cv-font-mono);
    font-size: 12px;
    color: var(--cv-text-secondary);
  }

  .step-counter strong {
    color: var(--cv-text-primary);
  }

  .speed-select {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--cv-text-secondary);
    background: var(--cv-panel-elevated);
    border: 1px solid var(--cv-border-strong);
    border-radius: 6px;
    padding: 3px 8px;
  }

  .speed-select select {
    background: transparent;
    border: none;
    color: var(--cv-text-primary);
    font-family: var(--cv-font-mono);
    font-size: 12px;
    outline: none;
  }

  .speed-select select option {
    background: var(--cv-panel-bg);
    color: var(--cv-text-primary);
  }
</style>
