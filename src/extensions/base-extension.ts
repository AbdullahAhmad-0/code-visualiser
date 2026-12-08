import type {
  AnalysisResultIR,
  ExtensionContext,
  VisualizerExtension,
} from '../types';
import { filterFilesByPatterns, matchesFilePattern } from '../utils';
import { getExtensionSpecOrThrow } from './ExtensionRegistry';

export function defineConfigBackedExtension(
  id: string,
  handlers: {
    canHandle?: (ctx: ExtensionContext) => boolean;
    analyze: (ctx: ExtensionContext) => Promise<AnalysisResultIR>;
  },
): VisualizerExtension {
  const spec = getExtensionSpecOrThrow(id);

  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    version: spec.version,
    filePatterns: [...spec.filePatterns],
    supportedModes: [...spec.supportedModes],
    canHandle(ctx: ExtensionContext): boolean {
      if (!spec.supportedModes.includes(ctx.mode)) return false;
      if (ctx.mode === 'single_file') {
        if (!ctx.activeFile) return false;
        if (!matchesFilePattern(ctx.activeFile.path, spec.filePatterns)) return false;
      } else {
        const matching = filterFilesByPatterns(ctx.files, spec.filePatterns);
        if (matching.length === 0) return false;
      }
      return handlers.canHandle ? handlers.canHandle(ctx) : true;
    },
    analyze: handlers.analyze,
  };
}
