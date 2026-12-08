import type { LayoutDirection } from '../types';
import { APP_CONFIG } from './app.config';

export const LAYOUT_CONFIG = Object.freeze({
  defaultDirection: APP_CONFIG.defaultLayoutDirection as LayoutDirection,
  node: Object.freeze({
    minWidth: 260,
    maxWidth: 340,
    defaultWidth: 290,
    headerHeight: 46,
    badgeHeight: 20,
    tableTitleHeight: 26,
    tableHeaderHeight: 24,
    rowHeight: 25,
    emptyStateHeight: 28,
    footerPadding: 12,
    nestedPadding: 20,
    nestedTopOffset: 44,
  }),
  spacing: Object.freeze({
    horizontalGap: 92,
    verticalGap: 84,
    canvasMargin: 48,
    edgeCurveOffset: 42,
    parallelEdgeOffset: 24,
  }),
  canvas: Object.freeze({
    minZoom: 0.25,
    maxZoom: 2.25,
    zoomStep: 0.15,
    fitPadding: 48,
    gridSpacing: 24,
    gridDotRadius: 1.25,
  }),
  algorithm: Object.freeze({
    barycenterIterations: 4,
    compactEmptyLayers: true,
    maxInlineLabelLength: 36,
  }),
});
