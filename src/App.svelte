<script lang="ts">
  import { onMount } from 'svelte';
  import CodeViewer from './components/CodeViewer.svelte';
  import DiagnosticsDrawer from './components/DiagnosticsDrawer.svelte';
  import ExtensionsModal from './components/ExtensionsModal.svelte';
  import GraphCanvas from './components/GraphCanvas.svelte';
  import PlaybackScrubber from './components/PlaybackScrubber.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import TopBar from './components/TopBar.svelte';
  import { runAnalysis } from './stores/visualizer.store';

  let showExtensionsModal = $state(false);
  let showDiagnostics = $state(false);

  onMount(() => {
    void runAnalysis();
  });
</script>

<div class="app-shell">
  <TopBar
    onOpenExtensions={() => (showExtensionsModal = true)}
    onToggleDiagnostics={() => (showDiagnostics = !showDiagnostics)}
    {showDiagnostics}
  />

  <main class="workspace">
    <Sidebar />
    <CodeViewer />
    <GraphCanvas />
  </main>

  <DiagnosticsDrawer
    open={showDiagnostics}
    onClose={() => (showDiagnostics = false)}
  />

  <PlaybackScrubber />

  <ExtensionsModal
    open={showExtensionsModal}
    onClose={() => (showExtensionsModal = false)}
  />
</div>

<style>
  .app-shell {
    width: 100vw;
    height: 100vh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--cv-app-bg);
  }

  .workspace {
    flex: 1;
    min-height: 0;
    display: flex;
    overflow: hidden;
  }
</style>
