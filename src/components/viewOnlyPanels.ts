import type { ToolPanel } from '../store/app';

const VIEW_ONLY_PANELS: ToolPanel[] = [
  'measure',
  'layers',
  'legend',
  'featurePicker',
  'modelElements',
  'siteRanking',
  'layerReport',
];

export function opensInViewOnly(panel: ToolPanel): boolean {
  return VIEW_ONLY_PANELS.includes(panel);
}
