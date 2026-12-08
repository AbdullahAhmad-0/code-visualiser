import { parse as parseYaml } from 'yaml';
import type {
  DiagnosticItem,
  GraphEdgeIR,
  GraphNodeIR,
  KeyValueEntry,
  ProjectFile,
} from '../types';
import {
  buildAnalysisResult,
  createCallEdge,
  createDiagnostic,
  createExecutionFrame,
  createScopeNode,
  createVariableRow,
  filterFilesByPatterns,
  formatValuePreview,
  getFileName,
  sanitizeId,
} from '../utils';
import { defineConfigBackedExtension } from './base-extension';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

const spec = getExtensionSpecOrThrow('docker-flow');

function isComposeFile(filePath: string): boolean {
  return /(^|\/)(docker-)?compose(\.[^/]+)?\.ya?ml$/i.test(filePath.replace(/\\/g, '/'));
}

function parseDockerfile(file: ProjectFile): {
  nodes: GraphNodeIR[];
  edges: GraphEdgeIR[];
} {
  const lines = file.content.split(/\r?\n/);
  const nodes: GraphNodeIR[] = [];
  const edges: GraphEdgeIR[] = [];
  const stageNameToId = new Map<string, string>();

  let currentEntries: KeyValueEntry[] = [];
  let currentStageId = '';
  let currentStageTitle = '';
  let currentStartLine = 1;
  let stageCounter = 0;

  const flushStage = (endLine: number) => {
    if (!currentStageId) return;
    nodes.push(
      createScopeNode({
        id: currentStageId,
        kind: 'docker_stage',
        title: currentStageTitle,
        badge: 'stage',
        tableTitle: 'Instructions & Env',
        entries: currentEntries,
        state: nodes.length === 0 ? 'active' : 'default',
        source: { filePath: file.path, startLine: currentStartLine, endLine },
      }),
    );
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const spaceIdx = trimmed.search(/\s/);
    const instruction = (spaceIdx > 0 ? trimmed.slice(0, spaceIdx) : trimmed).toUpperCase();
    const rest = spaceIdx > 0 ? trimmed.slice(spaceIdx + 1).trim() : '';

    if (instruction === 'FROM') {
      flushStage(lineNo - 1);
      stageCounter += 1;
      const asMatch = rest.match(/^(.+?)\s+AS\s+([a-zA-Z0-9._-]+)$/i);
      const baseImage = asMatch ? asMatch[1].trim() : rest;
      const alias = asMatch ? asMatch[2].trim() : `stage-${stageCounter}`;
      currentStageId = `docker_stage_${sanitizeId(file.path)}_${stageCounter}`;
      currentStageTitle = `${alias} (${baseImage})`;
      currentStartLine = lineNo;
      currentEntries = [createVariableRow('FROM', baseImage, { valueType: 'image' })];
      stageNameToId.set(alias, currentStageId);
      stageNameToId.set(String(stageCounter - 1), currentStageId);

      if (nodes.length > 0) {
        const prevNode = nodes[nodes.length - 1];
        edges.push(
          createCallEdge({
            id: `docker_seq_${prevNode.id}_to_${currentStageId}`,
            sourceId: prevNode.id,
            targetId: currentStageId,
            label: 'next stage',
            state: 'default',
          }),
        );
      }
      continue;
    }

    if (!currentStageId) {
      currentStageId = `docker_stage_${sanitizeId(file.path)}_0`;
      currentStageTitle = getFileName(file.path);
      currentStartLine = lineNo;
    }

    if (instruction === 'COPY' || instruction === 'ADD') {
      const fromMatch = rest.match(/--from=([^\s]+)/i);
      if (fromMatch) {
        const sourceStage = fromMatch[1];
        const sourceId = stageNameToId.get(sourceStage);
        if (sourceId && sourceId !== currentStageId) {
          edges.push(
            createCallEdge({
              id: `docker_copy_${sourceId}_to_${currentStageId}_${lineNo}`,
              sourceId,
              targetId: currentStageId,
              label: 'COPY --from',
              badgeText: sourceStage,
              state: 'active',
              animated: true,
            }),
          );
        }
      }
    }

    currentEntries.push(
      createVariableRow(instruction, formatValuePreview(rest, 42), {
        valueType: instruction.toLowerCase(),
      }),
    );
  }

  flushStage(lines.length);
  return { nodes, edges };
}

function parseComposeFile(file: ProjectFile): {
  nodes: GraphNodeIR[];
  edges: GraphEdgeIR[];
} {
  const parsed = parseYaml(file.content) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') {
    return { nodes: [], edges: [] };
  }

  const nodes: GraphNodeIR[] = [];
  const edges: GraphEdgeIR[] = [];
  const serviceNodeIds = new Map<string, string>();

  const services = (parsed.services ?? {}) as Record<string, Record<string, unknown>>;
  for (const [svcName, svc] of Object.entries(services)) {
    const nodeId = `compose_svc_${sanitizeId(file.path)}_${sanitizeId(svcName)}`;
    serviceNodeIds.set(svcName, nodeId);

    const entries: KeyValueEntry[] = [];
    if (svc.image) entries.push(createVariableRow('image', String(svc.image), { valueType: 'image' }));
    if (svc.build) {
      entries.push(
        createVariableRow('build', formatValuePreview(svc.build), { valueType: 'build' }),
      );
    }
    if (Array.isArray(svc.ports)) {
      entries.push(
        createVariableRow('ports', svc.ports.map(String).join(', '), { valueType: 'ports' }),
      );
    }
    if (svc.environment && typeof svc.environment === 'object') {
      const envEntries = Array.isArray(svc.environment)
        ? svc.environment.map(String)
        : Object.entries(svc.environment).map(([k, v]) => `${k}=${String(v)}`);
      entries.push(
        createVariableRow('env', formatValuePreview(envEntries.join(', ')), { valueType: 'env' }),
      );
    }
    if (Array.isArray(svc.volumes)) {
      entries.push(
        createVariableRow('volumes', formatValuePreview(svc.volumes.join(', ')), {
          valueType: 'volumes',
        }),
      );
    }

    nodes.push(
      createScopeNode({
        id: nodeId,
        kind: 'compose_service',
        title: svcName,
        badge: 'service',
        tableTitle: 'Service Config',
        entries,
        state: nodes.length === 0 ? 'active' : 'default',
        source: { filePath: file.path, startLine: 1 },
      }),
    );
  }

  for (const [svcName, svc] of Object.entries(services)) {
    const sourceId = serviceNodeIds.get(svcName);
    if (!sourceId) continue;

    const deps = Array.isArray(svc.depends_on)
      ? svc.depends_on.map(String)
      : svc.depends_on && typeof svc.depends_on === 'object'
        ? Object.keys(svc.depends_on)
        : [];

    for (const dep of deps) {
      const targetId = serviceNodeIds.get(dep);
      if (targetId) {
        edges.push(
          createCallEdge({
            id: `compose_dep_${sourceId}_to_${targetId}`,
            sourceId,
            targetId,
            label: 'depends_on',
            badgeText: dep,
            state: 'active',
            animated: true,
          }),
        );
      }
    }
  }

  const networks = parsed.networks && typeof parsed.networks === 'object' ? Object.keys(parsed.networks) : [];
  for (const net of networks) {
    const netId = `compose_net_${sanitizeId(file.path)}_${sanitizeId(net)}`;
    nodes.push(
      createScopeNode({
        id: netId,
        kind: 'compose_network',
        title: net,
        badge: 'network',
        tableTitle: 'Network',
        entries: [createVariableRow('name', net, { valueType: 'network' })],
        source: { filePath: file.path, startLine: 1 },
      }),
    );

    for (const [svcName, svc] of Object.entries(services)) {
      const svcNets = Array.isArray(svc.networks)
        ? svc.networks.map(String)
        : svc.networks && typeof svc.networks === 'object'
          ? Object.keys(svc.networks)
          : [];
      if (svcNets.includes(net)) {
        const svcId = serviceNodeIds.get(svcName);
        if (svcId) {
          edges.push(
            createCallEdge({
              id: `compose_net_${svcId}_to_${netId}`,
              sourceId: svcId,
              targetId: netId,
              label: 'network',
              state: 'default',
            }),
          );
        }
      }
    }
  }

  return { nodes, edges };
}

export const dockerFlowExtension = defineConfigBackedExtension('docker-flow', {
  async analyze(ctx) {
    const targetFiles =
      ctx.mode === 'single_file'
        ? ctx.activeFile
          ? [ctx.activeFile]
          : []
        : filterFilesByPatterns(ctx.files, spec.filePatterns);

    const nodes: GraphNodeIR[] = [];
    const edges: GraphEdgeIR[] = [];
    const diagnostics: DiagnosticItem[] = [];

    for (const file of targetFiles) {
      try {
        const built = isComposeFile(file.path)
          ? parseComposeFile(file)
          : parseDockerfile(file);
        nodes.push(...built.nodes);
        edges.push(...built.edges);
      } catch (err) {
        diagnostics.push(
          createDiagnostic(
            file.path,
            1,
            `Docker parser error: ${err instanceof Error ? err.message : String(err)}`,
            'error',
          ),
        );
      }
    }

    const frames = nodes.map((node, idx) =>
      createExecutionFrame({
        stepIndex: idx,
        activeNodeId: node.id,
        activeEdgeId: edges.find((e) => e.targetId === node.id)?.id,
        nodes: nodes.map((n, j) => ({
          ...n,
          state:
            j === idx
              ? ('active' as const)
              : j < idx
                ? ('completed' as const)
                : ('default' as const),
        })),
        edges: edges.map((e) => ({
          ...e,
          state: e.targetId === node.id ? ('active' as const) : ('default' as const),
          animated: e.targetId === node.id,
        })),
      }),
    );

    return buildAnalysisResult(
      ctx.mode === 'full_project' ? 'project_graph' : 'config_tree',
      frames,
      diagnostics,
    );
  },
});
