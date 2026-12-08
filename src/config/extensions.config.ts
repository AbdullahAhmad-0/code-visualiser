import type { ExtensionConfigSpec } from '../types';

export const EXTENSION_STORAGE_KEY = 'code_visualiser.extension_preferences.v1';

export const EXTENSION_CONFIGS: readonly ExtensionConfigSpec[] = Object.freeze([
  {
    id: 'js-core',
    name: 'JavaScript & TypeScript Core',
    description:
      'Runtime execution tracing in a Web Worker (call frames, arguments, variable mutations) and multi-file ES module dependency graphs.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 100,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [/\.m?[jt]sx?$/i],
    defaultOptions: {
      captureReturnValues: true,
      trackClosures: true,
    },
  },
  {
    id: 'python-core',
    name: 'Python Core (Rust/WASM + Pyodide)',
    description:
      'Fast Rust/WASM Python AST, class, function, and import graph analysis with optional client-side Pyodide runtime execution tracing.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 95,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [/\.pyw?$/i],
    defaultOptions: {
      enableRuntimeTrace: true,
    },
  },
  {
    id: 'docker-flow',
    name: 'Docker & Compose Flow',
    description:
      'Visualizes multi-stage Dockerfile builds (FROM/COPY/ENV/EXPOSE) and docker-compose service, volume, and network dependencies.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 90,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [
      /(^|\/)dockerfile(\.[^/]+)?$/i,
      /\.dockerfile$/i,
      /(^|\/)(docker-)?compose(\.[^/]+)?\.ya?ml$/i,
    ],
    defaultOptions: {
      includeBuildArgs: true,
    },
  },
  {
    id: 'structured-config',
    name: 'Structured Config (JSON / YAML / TOML)',
    description:
      'Builds hierarchical configuration scope trees and reference/alias edges for JSON, YAML, and TOML files.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 80,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [/\.jsonc?$/i, /\.ya?ml$/i, /\.toml$/i],
    defaultOptions: {
      maxDepth: 8,
    },
  },
  {
    id: 'xml-tree',
    name: 'XML & Markup Tree',
    description:
      'Parses XML documents into nested element scope nodes with attribute tables and ID/reference links.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 75,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [/\.xml$/i, /\.svg$/i, /\.csproj$/i, /\.plist$/i],
    defaultOptions: {
      includeTextContent: true,
    },
  },
  {
    id: 'markdown-graph',
    name: 'Markdown Structure & Links',
    description:
      'Visualizes Markdown heading hierarchies, YAML frontmatter metadata, code blocks, and internal/cross-document links.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 70,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [/\.mdx?$/i],
    defaultOptions: {
      includeCodeBlocks: true,
    },
  },
  {
    id: 'env-config',
    name: 'Environment & INI Config',
    description:
      'Analyzes .env, .ini, .cfg, and .conf files into structured variable tables with interpolation reference edges.',
    version: '1.0.0',
    enabledByDefault: true,
    priority: 65,
    supportedModes: ['single_file', 'full_project'],
    filePatterns: [/(^|\/)\.env(\.[^/]+)?$/i, /\.ini$/i, /\.cfg$/i, /\.conf$/i],
    defaultOptions: {
      maskSecretPreviews: false,
    },
  },
]);

export function getExtensionConfigById(id: string): ExtensionConfigSpec | undefined {
  return EXTENSION_CONFIGS.find((item) => item.id === id);
}
