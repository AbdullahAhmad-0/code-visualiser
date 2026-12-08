import { EXTENSION_CONFIGS, EXTENSION_STORAGE_KEY, getExtensionConfigById } from '../config';
import type {
  AnalysisMode,
  ExtensionConfigSpec,
  ExtensionContext,
  ExtensionStateSnapshot,
  ProjectFile,
  VisualizerExtension,
} from '../types';
import { formatPatternLabel, matchesFilePattern } from '../utils';

interface RegisteredItem {
  extension: VisualizerExtension;
  priority: number;
  enabled: boolean;
}

export class ExtensionRegistry {
  private readonly items = new Map<string, RegisteredItem>();
  private preferences = new Map<string, boolean>();

  constructor() {
    this.loadPreferences();
  }

  private loadPreferences(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(EXTENSION_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const [key, val] of Object.entries(parsed)) {
        if (typeof val === 'boolean') {
          this.preferences.set(key, val);
        }
      }
    } catch {
      // Ignore corrupted localStorage payloads.
    }
  }

  private savePreferences(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const payload: Record<string, boolean> = {};
      for (const [id, item] of this.items.entries()) {
        payload[id] = item.enabled;
      }
      localStorage.setItem(EXTENSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }

  public register(extension: VisualizerExtension, priorityOverride?: number): void {
    const spec = getExtensionConfigById(extension.id);
    const persisted = this.preferences.get(extension.id);
    const enabled = persisted ?? spec?.enabledByDefault ?? true;
    const priority = priorityOverride ?? spec?.priority ?? 50;

    this.items.set(extension.id, {
      extension,
      priority,
      enabled,
    });
  }

  public enable(id: string): boolean {
    const item = this.items.get(id);
    if (!item) return false;
    item.enabled = true;
    this.preferences.set(id, true);
    this.savePreferences();
    return true;
  }

  public disable(id: string): boolean {
    const item = this.items.get(id);
    if (!item) return false;
    item.enabled = false;
    this.preferences.set(id, false);
    this.savePreferences();
    return true;
  }

  public toggle(id: string): boolean {
    const item = this.items.get(id);
    if (!item) return false;
    return item.enabled ? this.disable(id) : this.enable(id);
  }

  public resetDefaults(): void {
    this.preferences.clear();
    for (const [id, item] of this.items.entries()) {
      const spec = getExtensionConfigById(id);
      item.enabled = spec?.enabledByDefault ?? true;
    }
    this.savePreferences();
  }

  public isEnabled(id: string): boolean {
    return this.items.get(id)?.enabled ?? false;
  }

  public getById(id: string): VisualizerExtension | undefined {
    return this.items.get(id)?.extension;
  }

  public getAll(): VisualizerExtension[] {
    return Array.from(this.items.values())
      .sort((a, b) => b.priority - a.priority)
      .map((item) => item.extension);
  }

  public getSnapshots(): ExtensionStateSnapshot[] {
    return Array.from(this.items.values())
      .sort((a, b) => b.priority - a.priority)
      .map(({ extension, enabled }) => ({
        id: extension.id,
        name: extension.name,
        description: extension.description,
        version: extension.version,
        enabled,
        supportedModes: [...extension.supportedModes],
        patternLabels: extension.filePatterns.map(formatPatternLabel),
      }));
  }

  public resolveForFile(
    file: ProjectFile,
    mode: AnalysisMode = 'single_file',
    allFiles: ProjectFile[] = [file],
  ): VisualizerExtension[] {
    const ctx: ExtensionContext = {
      mode,
      files: allFiles,
      activeFile: file,
      config: {},
    };

    return Array.from(this.items.values())
      .filter((item) => item.enabled)
      .sort((a, b) => b.priority - a.priority)
      .map((item) => item.extension)
      .filter(
        (ext) =>
          ext.supportedModes.includes(mode) &&
          matchesFilePattern(file.path, ext.filePatterns) &&
          ext.canHandle(ctx),
      );
  }

  public resolveForProject(ctx: ExtensionContext): VisualizerExtension[] {
    return Array.from(this.items.values())
      .filter((item) => item.enabled)
      .sort((a, b) => b.priority - a.priority)
      .map((item) => item.extension)
      .filter(
        (ext) =>
          ext.supportedModes.includes(ctx.mode) &&
          ctx.files.some((file) => matchesFilePattern(file.path, ext.filePatterns)) &&
          ext.canHandle(ctx),
      );
  }
}

export function getExtensionSpecOrThrow(id: string): ExtensionConfigSpec {
  const spec = EXTENSION_CONFIGS.find((item) => item.id === id);
  if (!spec) {
    throw new Error(`Unknown extension id in config: ${id}`);
  }
  return spec;
}
