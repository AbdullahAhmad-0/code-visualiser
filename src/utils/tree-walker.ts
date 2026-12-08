import type { GraphEdgeIR, GraphNodeIR, KeyValueEntry, SourceSpan } from '../types';
import {
  createCallEdge,
  createScopeNode,
  createVariableRow,
  formatValuePreview,
  inferValueType,
  sanitizeId,
} from './graph-builder';

export interface HierarchyNodeSpec {
  idHint: string;
  title: string;
  kind: string;
  badge?: string;
  tableTitle?: string;
  entries: KeyValueEntry[];
  children: HierarchyNodeSpec[];
  source?: SourceSpan;
  edgeLabel?: string;
  edgeBadge?: string;
}

export interface HierarchyWalkResult {
  nodes: GraphNodeIR[];
  edges: GraphEdgeIR[];
}

/**
 * Shared recursive hierarchy walker used by JSON, YAML, TOML, XML, and Markdown extensions
 * so tree-to-GraphIR transformation logic is defined once.
 */
export function buildHierarchyGraph(
  roots: readonly HierarchyNodeSpec[],
  options: {
    idPrefix?: string;
    maxDepth?: number;
    defaultEdgeLabel?: string;
  } = {},
): HierarchyWalkResult {
  const nodes: GraphNodeIR[] = [];
  const edges: GraphEdgeIR[] = [];
  const idPrefix = options.idPrefix ? `${sanitizeId(options.idPrefix)}_` : '';
  const maxDepth = options.maxDepth ?? 8;
  const usedIds = new Set<string>();

  function allocateId(hint: string): string {
    const base = `${idPrefix}${sanitizeId(hint)}`;
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let counter = 2;
    while (usedIds.has(`${base}_${counter}`)) {
      counter += 1;
    }
    const unique = `${base}_${counter}`;
    usedIds.add(unique);
    return unique;
  }

  function visit(item: HierarchyNodeSpec, parentId: string | undefined, depth: number): void {
    const nodeId = allocateId(item.idHint);

    nodes.push(
      createScopeNode({
        id: nodeId,
        kind: item.kind,
        parentId,
        title: item.title,
        badge: item.badge,
        tableTitle: item.tableTitle ?? 'Keys',
        entries: item.entries,
        state: depth === 0 ? 'active' : 'default',
        source: item.source,
      }),
    );

    if (parentId) {
      edges.push(
        createCallEdge({
          id: `edge_${parentId}_to_${nodeId}`,
          sourceId: parentId,
          targetId: nodeId,
          label: item.edgeLabel ?? options.defaultEdgeLabel,
          badgeText: item.edgeBadge,
          state: 'default',
        }),
      );
    }

    if (depth >= maxDepth) {
      return;
    }

    for (const child of item.children) {
      visit(child, nodeId, depth + 1);
    }
  }

  for (const root of roots) {
    visit(root, undefined, 0);
  }

  return { nodes, edges };
}

/**
 * Converts any plain JS object/array (from JSON, YAML, or TOML) into a HierarchyNodeSpec tree.
 */
export function plainDataToHierarchy(
  title: string,
  data: unknown,
  options: {
    filePath: string;
    rootBadge?: string;
    maxDepth?: number;
  },
): HierarchyNodeSpec {
  const maxDepth = options.maxDepth ?? 6;

  function buildNode(
    nodeTitle: string,
    idHint: string,
    value: unknown,
    depth: number,
    edgeLabel?: string,
  ): HierarchyNodeSpec {
    const entries: KeyValueEntry[] = [];
    const children: HierarchyNodeSpec[] = [];

    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item !== null && typeof item === 'object' && depth < maxDepth) {
          children.push(
            buildNode(
              `[${index}]`,
              `${idHint}_${index}`,
              item,
              depth + 1,
              `index ${index}`,
            ),
          );
        } else {
          entries.push(
            createVariableRow(`[${index}]`, formatValuePreview(item), {
              valueType: inferValueType(item),
            }),
          );
        }
      });

      if (entries.length === 0 && children.length > 0) {
        entries.push(
          createVariableRow('length', String(value.length), {
            valueType: 'number',
          }),
        );
      }

      return {
        idHint,
        title: nodeTitle,
        kind: 'config_array',
        badge: depth === 0 ? options.rootBadge ?? 'array' : 'array',
        tableTitle: 'Items',
        entries,
        children,
        source: { filePath: options.filePath, startLine: 1 },
        edgeLabel,
      };
    }

    if (value !== null && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      for (const [key, childVal] of Object.entries(record)) {
        if (childVal !== null && typeof childVal === 'object' && depth < maxDepth) {
          const isArr = Array.isArray(childVal);
          const childIsEmpty = isArr
            ? childVal.length === 0
            : Object.keys(childVal as Record<string, unknown>).length === 0;

          if (childIsEmpty) {
            entries.push(
              createVariableRow(key, isArr ? '[]' : '{}', {
                valueType: isArr ? 'array(0)' : 'object',
              }),
            );
          } else {
            entries.push(
              createVariableRow(
                key,
                isArr ? `[${childVal.length} items]` : `{${Object.keys(childVal).length} keys}`,
                {
                  valueType: inferValueType(childVal),
                },
              ),
            );
            children.push(
              buildNode(
                key,
                `${idHint}_${key}`,
                childVal,
                depth + 1,
                isArr ? 'items' : 'nested',
              ),
            );
          }
        } else {
          entries.push(
            createVariableRow(key, formatValuePreview(childVal), {
              valueType: inferValueType(childVal),
            }),
          );
        }
      }

      return {
        idHint,
        title: nodeTitle,
        kind: 'config_block',
        badge: depth === 0 ? options.rootBadge ?? 'root' : 'object',
        tableTitle: 'Keys',
        entries,
        children,
        source: { filePath: options.filePath, startLine: 1 },
        edgeLabel,
      };
    }

    entries.push(
      createVariableRow('value', formatValuePreview(value), {
        valueType: inferValueType(value),
      }),
    );

    return {
      idHint,
      title: nodeTitle,
      kind: 'config_value',
      badge: options.rootBadge ?? 'value',
      tableTitle: 'Value',
      entries,
      children: [],
      source: { filePath: options.filePath, startLine: 1 },
      edgeLabel,
    };
  }

  return buildNode(title, title, data, 0);
}
