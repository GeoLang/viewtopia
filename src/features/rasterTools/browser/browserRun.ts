import { useOgcLayerStore } from '../../../store/ogcLayers';
import { localRasterLayer } from '../../localRasters/drawLocalRaster';
import { openLocalRaster } from '../../localRasters/localRasters';
import { flyToRaster } from '../showOnMap';
import { addImportedLayer } from '../../dataSources/importIntoViewer';
import type { RasterOp, RasterOpSummary } from '../rasterOps';
import { useRasterOpRunStore } from '../runStore';
import ops from './browserRasterOps.json';
import type { ToolAnswer, ToolJob, ToolRaster } from './computeTool';
import { toolJob, type BrowserRun } from './toolJob';
import { contourFeatures, namedClasses, outlineFeatures, styleOfResult } from './toolResult';
import { computed } from './toolWorkers';

export const BROWSER_OPS = ops as unknown as RasterOp[];

interface ShownResult {
  file: File;
  summary: RasterOpSummary;
}

export async function showRaster(answer: ToolRaster, kind: string, name: string): Promise<ShownResult> {
  const file = new File(answer.geotiff, `${name}.tif`, { type: 'image/tiff' });
  const summary = namedClasses(kind, answer.summary);
  const isEmpty = summary.kind === 'values' ? summary.bands.every((band) => !band) : answer.classValues?.length === 0;
  if (isEmpty) return { file, summary };
  const data = { path: file.name, file };
  const raster = await openLocalRaster({ name, data, files: [], style: styleOfResult(kind, answer) });
  useOgcLayerStore.getState().putLayer(localRasterLayer(raster));
  flyToRaster(raster.bounds);
  return { file, summary };
}

async function show(answer: ToolAnswer, job: ToolJob, { op, input, name }: BrowserRun): Promise<ShownResult> {
  if (answer.kind === 'raster') return showRaster(answer, op.kind, name);
  const features = answer.kind === 'lines' ? contourFeatures : outlineFeatures;
  const { geojson, summary } = await features(answer.flat, input, job);
  if (geojson.features.length > 0) addImportedLayer(name, geojson);
  return { file: new File([JSON.stringify(geojson)], `${name}.geojson`, { type: 'application/geo+json' }), summary };
}

export async function followBrowserRun(run: BrowserRun): Promise<void> {
  const { setState } = useRasterOpRunStore;
  setState({ run: { phase: 'computing' } });
  try {
    const job = await toolJob(run);
    const answer = await computed({ tool: job });
    if (!answer) setState({ run: { phase: 'cancelled' } });
    else setState({ run: { phase: 'computed', name: run.name, ...(await show(answer, job, run)) } });
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure);
    setState({ run: { phase: 'failed', reason, finestCellSize: null } });
  }
}
