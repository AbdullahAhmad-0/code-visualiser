import { parse as parseToml } from 'smol-toml';
import { parseDocument as parseYamlDoc, isAlias, visit as visitYaml } from 'yaml';
import type { DiagnosticItem, GraphEdgeIR, GraphNodeIR } from '../types';
import {
  buildAnalysisResult,
  buildHierarchyGraph,
  createCallEdge,
  createDiagnostic,
  createExecutionFrame,
  filterFilesByPatterns,
  getFileName,
  plainDataToHierarchy,
} from '../utils';
import { defineConfigBackedExtension } from './base-extension';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

const spec = getExtensionSpecOrThrow('structured-config');

function stripJsonComments(raw: string): string {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function extractYamlAliases(raw: string): Array<{ fromKey: string; anchorName: string }> {
  const links: Array<{ fromKey: string; anchorName: string }> = [];
  try {
    const doc = parseYamlDoc(raw);
    visitYaml(doc, {
      Pair(_key, pair) {
        if (isAlias(pair.value)) {
          links.push({
            fromKey: String(pair.key ?? ''),
            anchorName: pair.value.source,
          });
        }
      },
    });
  } catch {
    // Ignore YAML alias walk errors; main parser reports syntax errors.
  }
  return links;
}

function parseStructuredFile(
  filePath: string,
  content: string,
): {
  data: unknown;
  badge: string;
  aliases: Array<{ fromKey: string; anchorName: string }>;
} {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.toml')) {
    return {
      data: parseToml(content),
      badge: 'toml',
      aliases: [],
    };
  }
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) {
    const doc = parseYamlDoc(content);
    if (doc.errors.length > 0) {
      throw new Error(doc.errors[0].message);
    }
    return {
      data: doc.toJS(),
      badge: 'yaml',
      aliases: extractYamlAliases(content),
    };
  }
  const jsonText = lower.endsWith('.jsonc') ? stripJsonComments(content) : content;
  return {
    data: JSON.parse(jsonText),
    badge: 'json',
    aliases: [],
  };
}

function addReferenceEdges(
  nodes: GraphNodeIR[],
  edges: GraphEdgeIR[],
  aliases: Array<{ fromKey: string; anchorName: string }>,
): void {
  const titleMap = new Map<string, string>();
  for (const node of nodes) {
    titleMap.set(node.title, node.id);
  }

  const seen = new Set(edges.map((e) => e.id));

  for (const node of nodes) {
    for (const entry of node.entries) {
      if (entry.key === '$ref' || entry.key === 'extends') {
        const targetKey = entry.value.replace(/^["'#\/]+|["']+$/g, '').split('/').pop();
        if (targetKey && titleMap.has(targetKey)) {
          const targetId = titleMap.get(targetKey)!;
          const edgeId = `ref_${node.id}_to_${targetId}`;
          if (targetId !== node.id && !seen.has(edgeId)) {
            seen.add(edgeId);
            edges.push(
              createCallEdge({
                id: edgeId,
                sourceId: node.id,
                targetId,
                label: entry.key,
                badgeText: targetKey,
                state: 'active',
                animated: true,
              }),
            );
          }
        }
      }
    }
  }

  for (const alias of aliases) {
    const srcId = titleMap.get(alias.fromKey);
    const targetId = titleMap.get(alias.anchorName);
    if (srcId && targetId && srcId !== targetId) {
      const edgeId = `alias_${srcId}_to_${targetId}`;
      if (!seen.has(edgeId)) {
        seen.add(edgeId);
        edges.push(
          createCallEdge({
            id: edgeId,
            sourceId: srcId,
            targetId,
            label: 'YAML alias',
            badgeText: `*${alias.anchorName}`,
            state: 'active',
            animated: true,
          }),
        );
      }
    }
  }
}

export const structuredConfigExtension = defineConfigBackedExtension('structured-config', {
  async analyze(ctx) {
    const targetFiles =
      ctx.mode === 'single_file'
        ? ctx.activeFile
          ? [ctx.activeFile]
          : []
        : filterFilesByPatterns(ctx.files, spec.filePatterns);

    const allNodes: GraphNodeIR[] = [];
    const allEdges: GraphEdgeIR[] = [];
    const diagnostics: DiagnosticItem[] = [];

    for (const file of targetFiles) {
      try {
        const { data, badge, aliases } = parseStructuredFile(file.path, file.content);
        const root = plainDataToHierarchy(getFileName(file.path), data, {
          filePath: file.path,
          rootBadge: badge,
          maxDepth: 6,
        });
        const built = buildHierarchyGraph([root], {
          idPrefix: file.path,
          maxDepth: 6,
        });
        addReferenceEdges(built.nodes, built.edges, aliases);
        allNodes.push(...built.nodes);
        allEdges.push(...built.edges);
      } catch (err) {
        diagnostics.push(
          createDiagnostic(
            file.path,
            1,
            `Failed to parse ${getFileName(file.path)}: ${err instanceof Error ? err.message : String(err)}`,
            'error',
          ),
        );
      }
    }

    const frames = allNodes.map((node, idx) => {
      const frameNodes = allNodes.map((n, j) => ({
        ...n,
        state:
          j === idx
            ? ('active' as const)
            : j < idx
              ? ('completed' as const)
              : ('default' as const),
      }));
      const activeEdge = allEdges.find((e) => e.targetId === node.id);
      const frameEdges = allEdges.map((e) => ({
        ...e,
        state: activeEdge && e.id === activeEdge.id ? ('active' as const) : e.state,
        animated: activeEdge && e.id === activeEdge.id ? true : e.animated,
      }));
      return createExecutionFrame({
        stepIndex: idx,
        activeNodeId: node.id,
        activeEdgeId: activeEdge?.id,
        nodes: frameNodes,
        edges: frameEdges,
      });
    });

    return buildAnalysisResult(
      ctx.mode === 'full_project' ? 'project_graph' : 'config_tree',
      frames,
      diagnostics,
    );
  },
});
