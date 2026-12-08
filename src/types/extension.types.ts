import type { AnalysisMode, AnalysisResultIR, ViewMode } from './graph.types';

export interface ProjectFile {
  path: string;
  content: string;
}

export interface ExtensionContext {
  mode: AnalysisMode;
  files: ProjectFile[];
  activeFile?: ProjectFile;
  preferredViewMode?: ViewMode;
  config: Record<string, unknown>;
}

export type FilePatternMatcher = string | RegExp;

export interface VisualizerExtension {
  id: string;
  name: string;
  description: string;
  version: string;
  filePatterns: FilePatternMatcher[];
  supportedModes: AnalysisMode[];
  canHandle: (ctx: ExtensionContext) => boolean;
  analyze: (ctx: ExtensionContext) => Promise<AnalysisResultIR>;
}

export interface ExtensionConfigSpec {
  id: string;
  name: string;
  description: string;
  version: string;
  enabledByDefault: boolean;
  priority: number;
  supportedModes: AnalysisMode[];
  filePatterns: FilePatternMatcher[];
  defaultOptions: Record<string, unknown>;
}

export interface ExtensionStateSnapshot {
  id: string;
  name: string;
  description: string;
  version: string;
  enabled: boolean;
  supportedModes: AnalysisMode[];
  patternLabels: string[];
}
