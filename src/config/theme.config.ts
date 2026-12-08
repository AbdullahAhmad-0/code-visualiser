import type { EdgeVisualState, NodeVisualState } from '../types';

export interface NodeStateTheme {
  readonly borderColor: string;
  readonly borderStyle: string;
  readonly borderWidth: string;
  readonly background: string;
  readonly headerBg: string;
  readonly titleColor: string;
  readonly badgeBg: string;
  readonly badgeText: string;
  readonly glow: string;
}

export interface EdgeStateTheme {
  readonly stroke: string;
  readonly strokeWidth: number;
  readonly dashArray: string;
  readonly labelBg: string;
  readonly labelBorder: string;
  readonly labelText: string;
  readonly badgeBg: string;
  readonly badgeText: string;
}

export const THEME_CONFIG = Object.freeze({
  surface: Object.freeze({
    canvasBg: '#0b1120',
    canvasGridDot: '#1e293b',
    appBg: '#090e1a',
    panelBg: '#0f172a',
    panelElevated: '#151f33',
    panelHover: '#1c2942',
    codeBg: '#0d1424',
    codeLineHighlight: 'rgba(56, 189, 248, 0.14)',
    codeLineBorder: '#38bdf8',
    borderSubtle: '#1e293b',
    borderStrong: '#334155',
    modalBackdrop: 'rgba(2, 6, 23, 0.78)',
  }),
  text: Object.freeze({
    primary: '#f1f5f9',
    secondary: '#94a3b8',
    muted: '#64748b',
    accent: '#38bdf8',
    codeKey: '#7dd3fc',
    codeValue: '#e2e8f0',
    codeType: '#94a3b8',
  }),
  accent: Object.freeze({
    primary: '#38bdf8',
    primarySoft: 'rgba(56, 189, 248, 0.15)',
    call: '#f59e0b',
    callSoft: 'rgba(245, 158, 11, 0.16)',
    success: '#10b981',
    successSoft: 'rgba(16, 185, 129, 0.14)',
    warning: '#f59e0b',
    warningSoft: 'rgba(245, 158, 11, 0.14)',
    error: '#ef4444',
    errorSoft: 'rgba(239, 68, 68, 0.14)',
  }),
  table: Object.freeze({
    headerBg: '#131d31',
    headerText: '#94a3b8',
    rowBg: '#0d1526',
    rowAltBg: '#101a2e',
    gridBorder: '#24324a',
    changedBg: 'rgba(245, 158, 11, 0.16)',
    changedBorder: '#f59e0b',
    changedText: '#fcd34d',
  }),
  nodeStates: Object.freeze<Record<NodeVisualState, NodeStateTheme>>({
    default: Object.freeze({
      borderColor: '#3b4e6e',
      borderStyle: 'dashed',
      borderWidth: '1.5px',
      background: '#111a2e',
      headerBg: '#16223b',
      titleColor: '#e2e8f0',
      badgeBg: '#1e293b',
      badgeText: '#93c5fd',
      glow: 'none',
    }),
    active: Object.freeze({
      borderColor: '#38bdf8',
      borderStyle: 'dashed',
      borderWidth: '2px',
      background: '#132038',
      headerBg: '#172a4a',
      titleColor: '#ffffff',
      badgeBg: 'rgba(56, 189, 248, 0.2)',
      badgeText: '#7dd3fc',
      glow: '0 0 0 3px rgba(56, 189, 248, 0.18), 0 12px 30px rgba(2, 6, 23, 0.55)',
    }),
    completed: Object.freeze({
      borderColor: '#10b981',
      borderStyle: 'dashed',
      borderWidth: '1.5px',
      background: '#101c2d',
      headerBg: '#132635',
      titleColor: '#d1fae5',
      badgeBg: 'rgba(16, 185, 129, 0.16)',
      badgeText: '#6ee7b7',
      glow: '0 6px 20px rgba(2, 6, 23, 0.4)',
    }),
    error: Object.freeze({
      borderColor: '#ef4444',
      borderStyle: 'dashed',
      borderWidth: '2px',
      background: '#22131c',
      headerBg: '#2e1622',
      titleColor: '#fecaca',
      badgeBg: 'rgba(239, 68, 68, 0.2)',
      badgeText: '#fca5a5',
      glow: '0 0 0 3px rgba(239, 68, 68, 0.18)',
    }),
  }),
  edgeStates: Object.freeze<Record<EdgeVisualState, EdgeStateTheme>>({
    default: Object.freeze({
      stroke: '#475569',
      strokeWidth: 1.75,
      dashArray: '6 5',
      labelBg: '#131d31',
      labelBorder: '#334155',
      labelText: '#cbd5e1',
      badgeBg: '#1e293b',
      badgeText: '#94a3b8',
    }),
    active: Object.freeze({
      stroke: '#f59e0b',
      strokeWidth: 2.5,
      dashArray: '8 5',
      labelBg: '#291d0e',
      labelBorder: '#f59e0b',
      labelText: '#fde68a',
      badgeBg: '#f59e0b',
      badgeText: '#0b1120',
    }),
  }),
  typography: Object.freeze({
    fontSans: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontMono: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Consolas, monospace",
    sizeXs: '11px',
    sizeSm: '12px',
    sizeMd: '13px',
    sizeLg: '15px',
  }),
});

export function buildThemeCssVariables(): Record<string, string> {
  return {
    '--cv-canvas-bg': THEME_CONFIG.surface.canvasBg,
    '--cv-canvas-dot': THEME_CONFIG.surface.canvasGridDot,
    '--cv-app-bg': THEME_CONFIG.surface.appBg,
    '--cv-panel-bg': THEME_CONFIG.surface.panelBg,
    '--cv-panel-elevated': THEME_CONFIG.surface.panelElevated,
    '--cv-panel-hover': THEME_CONFIG.surface.panelHover,
    '--cv-code-bg': THEME_CONFIG.surface.codeBg,
    '--cv-code-highlight': THEME_CONFIG.surface.codeLineHighlight,
    '--cv-code-highlight-border': THEME_CONFIG.surface.codeLineBorder,
    '--cv-border-subtle': THEME_CONFIG.surface.borderSubtle,
    '--cv-border-strong': THEME_CONFIG.surface.borderStrong,
    '--cv-modal-backdrop': THEME_CONFIG.surface.modalBackdrop,
    '--cv-text-primary': THEME_CONFIG.text.primary,
    '--cv-text-secondary': THEME_CONFIG.text.secondary,
    '--cv-text-muted': THEME_CONFIG.text.muted,
    '--cv-text-accent': THEME_CONFIG.text.accent,
    '--cv-code-key': THEME_CONFIG.text.codeKey,
    '--cv-code-value': THEME_CONFIG.text.codeValue,
    '--cv-code-type': THEME_CONFIG.text.codeType,
    '--cv-accent-primary': THEME_CONFIG.accent.primary,
    '--cv-accent-primary-soft': THEME_CONFIG.accent.primarySoft,
    '--cv-accent-call': THEME_CONFIG.accent.call,
    '--cv-accent-call-soft': THEME_CONFIG.accent.callSoft,
    '--cv-accent-success': THEME_CONFIG.accent.success,
    '--cv-accent-success-soft': THEME_CONFIG.accent.successSoft,
    '--cv-accent-warning': THEME_CONFIG.accent.warning,
    '--cv-accent-warning-soft': THEME_CONFIG.accent.warningSoft,
    '--cv-accent-error': THEME_CONFIG.accent.error,
    '--cv-accent-error-soft': THEME_CONFIG.accent.errorSoft,
    '--cv-table-header-bg': THEME_CONFIG.table.headerBg,
    '--cv-table-header-text': THEME_CONFIG.table.headerText,
    '--cv-table-row-bg': THEME_CONFIG.table.rowBg,
    '--cv-table-row-alt-bg': THEME_CONFIG.table.rowAltBg,
    '--cv-table-border': THEME_CONFIG.table.gridBorder,
    '--cv-table-changed-bg': THEME_CONFIG.table.changedBg,
    '--cv-table-changed-border': THEME_CONFIG.table.changedBorder,
    '--cv-table-changed-text': THEME_CONFIG.table.changedText,
    '--cv-font-sans': THEME_CONFIG.typography.fontSans,
    '--cv-font-mono': THEME_CONFIG.typography.fontMono,
  };
}

export function applyThemeCssVariables(target?: HTMLElement): void {
  if (typeof document === 'undefined') return;
  const el = target ?? document.documentElement;
  const vars = buildThemeCssVariables();
  for (const [key, value] of Object.entries(vars)) {
    el.style.setProperty(key, value);
  }
}
