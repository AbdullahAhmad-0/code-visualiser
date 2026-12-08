import type { DiagnosticItem, GraphEdgeIR, GraphNodeIR, KeyValueEntry, ProjectFile } from '../types';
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

const spec = getExtensionSpecOrThrow('env-config');

interface ParsedEnvSection {
  name: string;
  startLine: number;
  entries: KeyValueEntry[];
  keys: string[];
  refs: Array<{ key: string; targetKey: string }>;
}

function parseEnvOrIniFile(file: ProjectFile): {
  nodes: GraphNodeIR[];
  edges: GraphEdgeIR[];
  diagnostics: DiagnosticItem[];
} {
  const lines = file.content.split(/\r?\n/);
  const sections: ParsedEnvSection[] = [
    {
      name: getFileName(file.path),
      startLine: 1,
      entries: [],
      keys: [],
      refs: [],
    },
  ];
  const diagnostics: DiagnosticItem[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;

    const sectionMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (sectionMatch) {
      sections.push({
        name: sectionMatch[1].trim(),
        startLine: lineNo,
        entries: [],
        keys: [],
        refs: [],
      });
      continue;
    }

    const normalized = trimmed.startsWith('export ')
      ? trimmed.slice('export '.length).trim()
      : trimmed;
    const eqIdx = normalized.indexOf('=');
    const colonIdx = normalized.indexOf(':');
    const sepIdx = eqIdx >= 0 ? eqIdx : colonIdx;

    if (sepIdx <= 0) {
      diagnostics.push(
        createDiagnostic(file.path, lineNo, `Unrecognized config line: ${trimmed}`, 'warning'),
      );
      continue;
    }

    const key = normalized.slice(0, sepIdx).trim();
    let value = normalized.slice(sepIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    const current = sections[sections.length - 1];
    current.keys.push(key);
    current.entries.push(
      createVariableRow(key, formatValuePreview(value, 44), {
        valueType: /^\d+(\.\d+)?$/.test(value)
          ? 'number'
          : /^(true|false)$/i.test(value)
            ? 'boolean'
            : 'string',
      }),
    );

    const refRegex = /\$\{?([A-Z0-9_]+)\}?/g;
    let refMatch: RegExpExecArray | null;
    while ((refMatch = refRegex.exec(value)) !== null) {
      current.refs.push({ key, targetKey: refMatch[1] });
    }
  }

  const nonEmptySections = sections.filter(
    (sec, idx) => sec.entries.length > 0 || idx === 0,
  );
  const keyOwnerMap = new Map<string, string>();
  const nodes: GraphNodeIR[] = [];
  const edges: GraphEdgeIR[] = [];

  for (let idx = 0; idx < nonEmptySections.length; idx += 1) {
    const sec = nonEmptySections[idx];
    const nodeId = `env_${sanitizeId(file.path)}_${idx}`;
    for (const key of sec.keys) {
      keyOwnerMap.set(key, nodeId);
    }

    nodes.push(
      createScopeNode({
        id: nodeId,
        kind: idx === 0 ? 'env_file' : 'ini_section',
        title: sec.name,
        badge: idx === 0 ? 'env' : 'section',
        tableTitle: 'Env & Config Keys',
        entries: sec.entries,
        state: idx === 0 ? 'active' : 'default',
        source: { filePath: file.path, startLine: sec.startLine },
      }),
    );

    if (idx > 0) {
      edges.push(
        createCallEdge({
          id: `env_group_${nodes[0].id}_to_${nodeId}`,
          sourceId: nodes[0].id,
          targetId: nodeId,
          label: 'section',
          state: 'default',
        }),
      );
    }
  }

  const seenRefs = new Set<string>();
  for (let idx = 0; idx < nonEmptySections.length; idx += 1) {
    const sec = nonEmptySections[idx];
    const srcId = nodes[idx]?.id;
    if (!srcId) continue;

    for (const ref of sec.refs) {
      const targetId = keyOwnerMap.get(ref.targetKey);
      if (targetId && targetId !== srcId) {
        const edgeId = `env_ref_${srcId}_to_${targetId}_${ref.targetKey}`;
        if (!seenRefs.has(edgeId)) {
          seenRefs.add(edgeId);
          edges.push(
            createCallEdge({
              id: edgeId,
              sourceId: srcId,
              targetId,
              label: `interpolates ${ref.key}`,
              badgeText: `\${${ref.targetKey}}`,
              state: 'active',
              animated: true,
            }),
          );
        }
      }
    }
  }

  return { nodes, edges, diagnostics };
}

export const envConfigExtension = defineConfigBackedExtension('env-config', {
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
      const parsed = parseEnvOrIniFile(file);
      nodes.push(...parsed.nodes);
      edges.push(...parsed.edges);
      diagnostics.push(...parsed.diagnostics);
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
        edges,
      }),
    );

    return buildAnalysisResult('config_tree', frames, diagnostics);
  },
});
