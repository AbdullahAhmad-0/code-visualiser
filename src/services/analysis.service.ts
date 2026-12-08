import { APP_CONFIG } from '../config';
import type { ExtensionRegistry } from '../extensions';
import type {
  AnalysisMode,
  AnalysisResultIR,
  DiagnosticItem,
  ExecutionFrameIR,
  GraphEdgeIR,
  GraphLayoutResult,
  GraphNodeIR,
  LayoutDirection,
  ProjectFile,
  ViewMode,
} from '../types';
import {
  buildAnalysisResult,
  createCallEdge,
  createDiagnostic,
  createExecutionFrame,
  filterFilesByPatterns,
  normalizePath,
} from '../utils';
import { wasmScanProject, type ProjectScanSummary } from '../utils/wasm-bridge';
import { getAnalysisWorkerClient } from '../workers/worker-clients';

export interface RunAnalysisOptions {
  registry: ExtensionRegistry;
  mode: AnalysisMode;
  files: ProjectFile[];
  activeFilePath?: string;
  preferredViewMode?: ViewMode;
}

export interface RunAnalysisOutput {
  result: AnalysisResultIR;
  scanSummary: ProjectScanSummary;
  matchedExtensions: string[];
}

export async function runUnifiedAnalysis(
  options: RunAnalysisOptions,
): Promise<RunAnalysisOutput> {
  const normalizedFiles = options.files.map((file) => ({
    path: normalizePath(file.path),
    content: file.content,
  }));

  const diagnostics: DiagnosticItem[] = [];
  let scopedFiles = normalizedFiles;
  if (normalizedFiles.length > APP_CONFIG.maxProjectFiles) {
    scopedFiles = normalizedFiles.slice(0, APP_CONFIG.maxProjectFiles);
    diagnostics.push(
      createDiagnostic(
        normalizedFiles[0]?.path ?? 'project',
        1,
        `Project file count (${normalizedFiles.length}) exceeded configured limit (${APP_CONFIG.maxProjectFiles}); extra files were skipped.`,
        'warning',
      ),
    );
  }

  let scanSummary: ProjectScanSummary;
  try {
    scanSummary = await wasmScanProject(scopedFiles, APP_CONFIG.maxProjectFiles);
  } catch {
    scanSummary = {
      totalFiles: scopedFiles.length,
      analyzedFiles: scopedFiles.length,
      truncated: false,
      totalLines: scopedFiles.reduce((acc, f) => acc + f.content.split(/\r?\n/).length, 0),
      totalBytes: scopedFiles.reduce((acc, f) => acc + f.content.length, 0),
      extensionCounts: {},
      entrypoints: [],
    };
  }

  if (scopedFiles.length === 0) {
    return {
      result: buildAnalysisResult('config_tree', [], diagnostics),
      scanSummary,
      matchedExtensions: [],
    };
  }

  const normalizedActivePath = options.activeFilePath
    ? normalizePath(options.activeFilePath)
    : scopedFiles[0].path;
  const activeFile =
    scopedFiles.find((file) => file.path === normalizedActivePath) ?? scopedFiles[0];

  if (options.mode === 'single_file') {
    const candidates = options.registry.resolveForFile(
      activeFile,
      'single_file',
      scopedFiles,
    );

    if (candidates.length === 0) {
      diagnostics.push(
        createDiagnostic(
          activeFile.path,
          1,
          `No enabled extension handles "${activeFile.path}". Enable an extension in Extensions Manager or select a supported file.`,
          'info',
        ),
      );
      return {
        result: buildAnalysisResult(
          options.preferredViewMode ?? 'config_tree',
          [],
          diagnostics,
        ),
        scanSummary,
        matchedExtensions: [],
      };
    }

    const primary = candidates[0];
    const result = await primary.analyze({
      mode: 'single_file',
      files: scopedFiles,
      activeFile,
      preferredViewMode: options.preferredViewMode,
      config: {},
    });

    return {
      result: {
        ...result,
        diagnostics: [...diagnostics, ...result.diagnostics],
      },
      scanSummary,
      matchedExtensions: [primary.id],
    };
  }

  // Full project mode: fan out across all enabled extensions without double-counting files claimed by higher-priority extensions (e.g. docker-compose.yml).
  const extensions = options.registry.resolveForProject({
    mode: 'full_project',
    files: scopedFiles,
    activeFile,
    preferredViewMode: options.preferredViewMode,
    config: {},
  });

  if (extensions.length === 0) {
    diagnostics.push(
      createDiagnostic(
        activeFile.path,
        1,
        'No enabled extensions matched any files in this project.',
        'info',
      ),
    );
    return {
      result: buildAnalysisResult('project_graph', [], diagnostics),
      scanSummary,
      matchedExtensions: [],
    };
  }

  const claimedPaths = new Set<string>();
  const extensionTasks: Array<{ extId: string; promise: Promise<AnalysisResultIR> }> = [];

  for (const ext of extensions) {
    const matched = filterFilesByPatterns(scopedFiles, ext.filePatterns).filter(
      (f) => !claimedPaths.has(f.path),
    );
    if (matched.length === 0) continue;

    for (const f of matched) {
      claimedPaths.add(f.path);
    }

    extensionTasks.push({
      extId: ext.id,
      promise: ext.analyze({
        mode: 'full_project',
        files: matched,
        activeFile,
        preferredViewMode: 'project_graph',
        config: {},
      }),
    });
  }

  const settled = await Promise.allSettled(extensionTasks.map((t) => t.promise));
  const mergedNodes: GraphNodeIR[] = [];
  const mergedEdges: GraphEdgeIR[] = [];
  const matchedExtensions: string[] = [];
  const seenNodeIds = new Set<string>();

  settled.forEach((outcome, index) => {
    const extId = extensionTasks[index].extId;
    if (outcome.status === 'rejected') {
      diagnostics.push(
        createDiagnostic(
          activeFile.path,
          1,
          `Extension "${extId}" failed: ${outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason)}`,
          'error',
        ),
      );
      return;
    }

    matchedExtensions.push(extId);
    const res = outcome.value;
    diagnostics.push(...res.diagnostics);
    const finalFrame = res.frames[res.frames.length - 1];
    if (!finalFrame) return;

    for (const node of finalFrame.nodes) {
      if (!seenNodeIds.has(node.id)) {
        seenNodeIds.add(node.id);
        mergedNodes.push({ ...node, state: 'default' });
      }
    }
    mergedEdges.push(...finalFrame.edges);
  });

  // Add cross-extension project links (e.g., docker-compose/Dockerfile -> .env or README links).
  const envNode = mergedNodes.find((n) => n.kind === 'env_file');
  if (envNode) {
    for (const node of mergedNodes) {
      if (node.kind === 'compose_service' || node.kind === 'docker_stage') {
        mergedEdges.push(
          createCallEdge({
            id: `cross_env_${node.id}_to_${envNode.id}`,
            sourceId: node.id,
            targetId: envNode.id,
            label: 'reads env',
            state: 'default',
          }),
        );
      }
    }
  }

  if (mergedNodes.length > 0) {
    mergedNodes[0].state = 'active';
  }

  const projectFrame = createExecutionFrame({
    stepIndex: 0,
    activeNodeId: mergedNodes[0]?.id,
    nodes: mergedNodes,
    edges: mergedEdges,
  });

  return {
    result: buildAnalysisResult('project_graph', [projectFrame], diagnostics),
    scanSummary,
    matchedExtensions,
  };
}

export async function computeFrameLayout(
  frame: ExecutionFrameIR,
  direction: LayoutDirection,
): Promise<GraphLayoutResult> {
  const response = await getAnalysisWorkerClient().request((id) => ({
    id,
    type: 'compute_layout',
    nodes: frame.nodes,
    edges: frame.edges,
    direction,
  }));

  if (!response.ok || !response.layoutResult) {
    throw new Error(response.ok ? 'Missing layout result' : response.error);
  }
  return response.layoutResult;
}
