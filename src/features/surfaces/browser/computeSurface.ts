import { coordinatesFromLonLat } from '../../../overlay/projicio';
import type { ToolRaster } from '../../rasterTools/browser/computeTool';
import { writeGeotiff } from '../../rasterTools/browser/terrano-wasm/terrano_wasm';
import type { RasterOpSummary, SurfaceRequest } from '../../rasterTools/rasterOps';
import { checkPointCount, mostCells, OverBrowserLimit } from './browserLimits';
import { Refusal, Samples } from './surfaces-wasm/nubis_surfaces_wasm';

function failureOf(refusal: unknown): unknown {
  if (!(refusal instanceof Refusal)) return refusal;
  const { reason, finestCellSize } = refusal;
  if (finestCellSize === undefined) return new Error(reason);
  return new OverBrowserLimit(`${reason} That is the limit in the browser.`, finestCellSize);
}

export async function computeSurface({ points, method, cell_size: cellSize }: SurfaceRequest): Promise<ToolRaster> {
  checkPointCount(method, points.length);
  try {
    const samples = new Samples(points.flat(), method);
    const { epsg, count, longitudesLatitudes } = samples;
    const utmPlaces = await coordinatesFromLonLat(`EPSG:${epsg}`, longitudesLatitudes);
    const surface = samples.computeSurface(utmPlaces, cellSize, mostCells(method, count));
    const summary: RasterOpSummary = JSON.parse(surface.summary);
    const { columns, rows, west, north, cellSize: side } = surface;
    const geotiff = writeGeotiff(surface.takeCells(), columns, rows, epsg, false, west, north, side, 'f32', Number.NaN);
    return { kind: 'raster', geotiff: [geotiff as Uint8Array<ArrayBuffer>], format: 'f32', summary, classValues: null };
  } catch (refusal) {
    throw failureOf(refusal);
  }
}
