import type { DiagnosticItem, GraphEdgeIR, GraphNodeIR, KeyValueEntry } from '../types';
import {
  buildAnalysisResult,
  buildHierarchyGraph,
  createCallEdge,
  createDiagnostic,
  createExecutionFrame,
  createVariableRow,
  filterFilesByPatterns,
  formatValuePreview,
  getFileName,
  type HierarchyNodeSpec,
} from '../utils';
import { defineConfigBackedExtension } from './base-extension';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

const spec = getExtensionSpecOrThrow('xml-tree');

interface XmlElementRaw {
  tag: string;
  attributes: Record<string, string>;
  textParts: string[];
  children: XmlElementRaw[];
  line: number;
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrText)) !== null) {
    attrs[match[1]] = match[2] ?? match[3] ?? '';
  }
  return attrs;
}

/**
 * Dependency-free XML tokenizer/parser that works safely inside Web Workers without DOMParser.
 */
function parseXmlElements(source: string): XmlElementRaw[] {
  const cleaned = source
    .replace(/<!--[\s\S]*?-->/g, (m) => '\n'.repeat((m.match(/\n/g) ?? []).length))
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const roots: XmlElementRaw[] = [];
  const stack: XmlElementRaw[] = [];
  const tokenRegex = /<\/([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*>|<([a-zA-Z_:][a-zA-Z0-9_.:-]*)([^>]*?)(\/?)>|([^<]+)/g;

  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(cleaned)) !== null) {
    const line = cleaned.slice(0, match.index).split('\n').length;
    if (match[1]) {
      // Closing tag
      const closingTag = match[1];
      while (stack.length > 0) {
        const popped = stack.pop()!;
        if (popped.tag === closingTag) break;
      }
    } else if (match[2]) {
      const tag = match[2];
      const attrRaw = match[3] ?? '';
      const selfClosing = match[4] === '/';
      const element: XmlElementRaw = {
        tag,
        attributes: parseAttributes(attrRaw),
        textParts: [],
        children: [],
        line,
      };
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(element);
      } else {
        roots.push(element);
      }
      if (!selfClosing) {
        stack.push(element);
      }
    } else if (match[5] && stack.length > 0) {
      const text = match[5].trim();
      if (text) {
        stack[stack.length - 1].textParts.push(text);
      }
    }
  }

  return roots;
}

function xmlToHierarchy(el: XmlElementRaw, filePath: string, idxHint: string): HierarchyNodeSpec {
  const entries: KeyValueEntry[] = [];
  for (const [key, value] of Object.entries(el.attributes)) {
    entries.push(createVariableRow(`@${key}`, formatValuePreview(value), { valueType: 'attr' }));
  }
  if (el.textParts.length > 0) {
    entries.push(
      createVariableRow('#text', formatValuePreview(el.textParts.join(' ')), {
        valueType: 'text',
      }),
    );
  }

  const labelSuffix = el.attributes.id || el.attributes.name;
  const title = labelSuffix ? `<${el.tag} #${labelSuffix}>` : `<${el.tag}>`;

  return {
    idHint: `${idxHint}_${el.tag}`,
    title,
    kind: 'xml_element',
    badge: 'element',
    tableTitle: 'Attributes',
    entries,
    children: el.children.map((child, idx) =>
      xmlToHierarchy(child, filePath, `${idxHint}_${idx}`),
    ),
    source: { filePath, startLine: el.line },
    edgeLabel: 'contains',
  };
}

export const xmlTreeExtension = defineConfigBackedExtension('xml-tree', {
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
      const elements = parseXmlElements(file.content);
      if (elements.length === 0) {
        diagnostics.push(
          createDiagnostic(file.path, 1, `No XML elements found in ${getFileName(file.path)}.`, 'warning'),
        );
        continue;
      }

      const roots = elements.map((el, idx) => xmlToHierarchy(el, file.path, `root_${idx}`));
      const built = buildHierarchyGraph(roots, {
        idPrefix: file.path,
        maxDepth: 6,
      });

      const idToNode = new Map<string, string>();
      for (const node of built.nodes) {
        const idAttr = node.entries.find((e) => e.key === '@id');
        if (idAttr) {
          idToNode.set(idAttr.value.replace(/^"|"$/g, ''), node.id);
        }
      }
      for (const node of built.nodes) {
        for (const entry of node.entries) {
          if (['@ref', '@href', '@target', '@depends'].includes(entry.key)) {
            const targetKey = entry.value.replace(/^["'#]+|["']+$/g, '');
            const targetId = idToNode.get(targetKey);
            if (targetId && targetId !== node.id) {
              built.edges.push(
                createCallEdge({
                  id: `xml_ref_${node.id}_to_${targetId}`,
                  sourceId: node.id,
                  targetId,
                  label: entry.key.slice(1),
                  badgeText: targetKey,
                  state: 'active',
                  animated: true,
                }),
              );
            }
          }
        }
      }

      nodes.push(...built.nodes);
      edges.push(...built.edges);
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
