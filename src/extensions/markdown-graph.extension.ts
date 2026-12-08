import { parse as parseYaml } from 'yaml';
import type { DiagnosticItem, GraphEdgeIR, GraphNodeIR, KeyValueEntry, ProjectFile } from '../types';
import {
  buildAnalysisResult,
  buildHierarchyGraph,
  createCallEdge,
  createExecutionFrame,
  createVariableRow,
  filterFilesByPatterns,
  formatValuePreview,
  getFileName,
  normalizePath,
  resolveRelativeProjectPath,
  type HierarchyNodeSpec,
} from '../utils';
import { defineConfigBackedExtension } from './base-extension';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

const spec = getExtensionSpecOrThrow('markdown-graph');

interface MarkdownSectionLink {
  sourceHeadingHint: string;
  label: string;
  target: string;
}

function parseMarkdownFile(file: ProjectFile): {
  root: HierarchyNodeSpec;
  links: MarkdownSectionLink[];
} {
  const lines = file.content.split(/\r?\n/);
  let startIdx = 0;
  const frontmatterEntries: KeyValueEntry[] = [];

  if (lines[0]?.trim() === '---') {
    const endIdx = lines.findIndex((line, i) => i > 0 && line.trim() === '---');
    if (endIdx > 0) {
      const yamlBlock = lines.slice(1, endIdx).join('\n');
      try {
        const parsed = parseYaml(yamlBlock) as Record<string, unknown> | null;
        if (parsed && typeof parsed === 'object') {
          for (const [k, v] of Object.entries(parsed)) {
            frontmatterEntries.push(
              createVariableRow(k, formatValuePreview(v), { valueType: 'frontmatter' }),
            );
          }
        }
      } catch {
        // Ignore malformed frontmatter gracefully.
      }
      startIdx = endIdx + 1;
    }
  }

  const docRoot: HierarchyNodeSpec = {
    idHint: `doc_${file.path}`,
    title: getFileName(file.path),
    kind: 'markdown_doc',
    badge: 'document',
    tableTitle: 'Metadata & Stats',
    entries: frontmatterEntries,
    children: [],
    source: { filePath: file.path, startLine: 1 },
  };

  const stack: Array<{ level: number; spec: HierarchyNodeSpec }> = [
    { level: 0, spec: docRoot },
  ];
  const links: MarkdownSectionLink[] = [];
  let inCodeFence = false;
  let codeFenceCount = 0;

  for (let i = startIdx; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (!inCodeFence) {
        inCodeFence = true;
        codeFenceCount += 1;
        const lang = trimmed.slice(3).trim() || 'text';
        stack[stack.length - 1].spec.entries.push(
          createVariableRow(`code#${codeFenceCount}`, lang, { valueType: 'fence' }),
        );
      } else {
        inCodeFence = false;
      }
      continue;
    }
    if (inCodeFence) continue;

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();

      while (stack.length > 1 && stack[stack.length - 1].level >= level) {
        stack.pop();
      }

      const sectionSpec: HierarchyNodeSpec = {
        idHint: `${file.path}_h${level}_${lineNo}`,
        title: headingText,
        kind: 'markdown_section',
        badge: `h${level}`,
        tableTitle: 'Links & Blocks',
        entries: [],
        children: [],
        source: { filePath: file.path, startLine: lineNo },
        edgeLabel: 'section',
      };

      stack[stack.length - 1].spec.children.push(sectionSpec);
      stack.push({ level, spec: sectionSpec });
      continue;
    }

    const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
    let linkMatch: RegExpExecArray | null;
    while ((linkMatch = linkRegex.exec(line)) !== null) {
      const linkLabel = linkMatch[1].trim();
      const target = linkMatch[2].trim();
      const currentSpec = stack[stack.length - 1].spec;
      currentSpec.entries.push(
        createVariableRow(`link:${linkLabel}`, formatValuePreview(target, 36), {
          valueType: 'link',
        }),
      );
      links.push({
        sourceHeadingHint: currentSpec.idHint,
        label: linkLabel,
        target,
      });
    }
  }

  docRoot.entries.push(
    createVariableRow('lines', String(lines.length), { valueType: 'metric' }),
  );

  return { root: docRoot, links };
}

export const markdownGraphExtension = defineConfigBackedExtension('markdown-graph', {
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
    const availablePaths = new Set(ctx.files.map((f) => normalizePath(f.path)));
    const docRootIdByPath = new Map<string, string>();
    const headingIdBySlug = new Map<string, string>();
    const pendingLinks: Array<{ sourceFile: string; link: MarkdownSectionLink; sourceNodeId?: string }> = [];

    for (const file of targetFiles) {
      const { root, links } = parseMarkdownFile(file);
      const built = buildHierarchyGraph([root], { maxDepth: 6 });

      if (built.nodes.length > 0) {
        docRootIdByPath.set(normalizePath(file.path), built.nodes[0].id);
      }

      for (const node of built.nodes) {
        const slug = node.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        if (slug) {
          headingIdBySlug.set(`${normalizePath(file.path)}#${slug}`, node.id);
        }
      }

      nodes.push(...built.nodes);
      edges.push(...built.edges);

      for (const link of links) {
        const sourceNode = built.nodes.find((n) => n.source?.filePath === file.path);
        pendingLinks.push({
          sourceFile: normalizePath(file.path),
          link,
          sourceNodeId: sourceNode?.id,
        });
      }
    }

    for (const item of pendingLinks) {
      if (!item.sourceNodeId) continue;
      if (item.link.target.startsWith('#')) {
        const targetId = headingIdBySlug.get(
          `${item.sourceFile}${item.link.target.toLowerCase()}`,
        );
        if (targetId && targetId !== item.sourceNodeId) {
          edges.push(
            createCallEdge({
              id: `md_anchor_${item.sourceNodeId}_to_${targetId}`,
              sourceId: item.sourceNodeId,
              targetId,
              label: 'links to',
              badgeText: item.link.label,
              state: 'active',
              animated: true,
            }),
          );
        }
      } else if (!/^https?:\/\//i.test(item.link.target)) {
        const resolved = resolveRelativeProjectPath(
          item.sourceFile,
          item.link.target,
          availablePaths,
          ['', '.md', '.mdx'],
        );
        if (resolved) {
          const targetId = docRootIdByPath.get(resolved);
          if (targetId && targetId !== item.sourceNodeId) {
            edges.push(
              createCallEdge({
                id: `md_doc_${item.sourceNodeId}_to_${targetId}`,
                sourceId: item.sourceNodeId,
                targetId,
                label: 'references',
                badgeText: item.link.label,
                state: 'active',
                animated: true,
              }),
            );
          }
        }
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
        edges,
      }),
    );

    return buildAnalysisResult('config_tree', frames, diagnostics);
  },
});
