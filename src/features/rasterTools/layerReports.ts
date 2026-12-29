import { create } from 'zustand';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { useOgcLayerStore } from '../../store/ogcLayers';
import type { AccuracyReport, RasterOpReport } from './rasterOps';
import { useResultSummaries } from './resultSummaries';

export interface LayerReport {
  layerId: string;
  name: string;
  // set when the result is features
  featuresUrl: string | undefined;
  report: RasterOpReport | AccuracyReport;
}

export function useLayerReports(): { reports: LayerReport[]; isReading: boolean } {
  const agentLayers = useAgentLayerStore((state) => state.layers);
  const services = useOgcLayerStore((state) => state.layers);
  const results = [
    ...services.flatMap(({ id, name, type, url }) =>
      type === 'xyz' ? [{ layerId: id, name, url, featuresUrl: undefined }] : [],
    ),
    ...agentLayers.flatMap(({ id, name, resultUrl }) =>
      resultUrl ? [{ layerId: id, name, url: resultUrl, featuresUrl: resultUrl }] : [],
    ),
  ];
  const summaries = useResultSummaries(results.map(({ url }) => url));
  const reports = results.flatMap(({ url, ...layer }) => {
    const summary = summaries[url];
    return summary?.kind === 'report' || summary?.kind === 'accuracy' ? [{ ...layer, report: summary }] : [];
  });
  return { reports, isReading: results.some(({ url }) => summaries[url] === undefined) };
}

export const useShownReportStore = create<{ layerId: string | null }>(() => ({ layerId: null }));

export function openLayerReport(layerId: string): void {
  useShownReportStore.setState({ layerId });
  useAppStore.getState().setActivePanel('layerReport');
}
