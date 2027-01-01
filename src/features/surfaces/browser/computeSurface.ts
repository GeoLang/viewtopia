import { coordinatesFromLonLat } from '../../../overlay/projicio';
import { totalsOfBands, type ToolRaster } from '../../rasterTools/browser/computeTool';
import { summaryOfValues } from '../../rasterTools/browser/joinStrips';
import { writeGeotiff } from '../../rasterTools/browser/terrano-wasm/terrano_wasm';
import type { SurfaceRequest, SurfaceQuality } from '../../rasterTools/rasterOps';
import { checkPointCount, mostCells, OverBrowserLimit } from './browserLimits';
import { Refusal, Samples, type Surface } from './surfaces-wasm/nubis_surfaces_wasm';

interface SurfaceGrid {
  epsg: number;
  columns: number;
  rows: number;
  west: number;
  north: number;
  cellSize: number;
}

export interface SurfaceShare {
  request: SurfaceRequest;
  // of parts that are computed at the same time
  count: number;
}

export interface SurfacePart {
  cells: Float64Array<ArrayBuffer>;
  grid: SurfaceGrid;
}

export interface SurfaceChecks {
  checks: SurfaceQuality;
}

export interface JoinedSurface {
  // from north to south
  parts: SurfacePart[];
  checks: SurfaceChecks;
}

function failureOf(refusal: unknown): unknown {
  if (!(refusal instanceof Refusal)) return refusal;
  const { reason, finestCellSize } = refusal;
  if (finestCellSize === undefined) return new Error(reason);
  return new OverBrowserLimit(`${reason} That is the limit in the browser.`, finestCellSize);
}

async function withSurface<Answer>({ request, count }: SurfaceShare, compute: (surface: Surface, epsg: number) => Answer): Promise<Answer> {
  const { points, method, cell_size: cellSize } = request;
  checkPointCount(method, points.length);
  try {
    const samples = new Samples(points.flat(), method);
    const utmPlaces = await coordinatesFromLonLat(`EPSG:${samples.epsg}`, samples.longitudesLatitudes);
    return compute(samples.planSurface(utmPlaces, cellSize, mostCells(method, samples.count, count)), samples.epsg);
  } catch (refusal) {
    throw failureOf(refusal);
  }
}

export function computeSurfacePart({ part, ...share }: SurfaceShare & { part: number }): Promise<SurfacePart> {
  return withSurface(share, (surface, epsg) => {
    const { columns, rows, west, north, cellSize } = surface;
    const [first, end] = [part, part + 1].map((edge) => Math.floor((edge * rows) / share.count));
    const cells = surface.computeRows(first, end - first) as Float64Array<ArrayBuffer>;
    return { cells, grid: { epsg, columns, rows, west, north, cellSize } };
  });
}

export const computeSurfaceChecks = (share: SurfaceShare): Promise<SurfaceChecks> =>
  withSurface(share, (surface) => ({ checks: JSON.parse(surface.checks()) }));

export function joinSurface({ parts, checks: { checks } }: JoinedSurface): ToolRaster {
  const { epsg, columns, rows, west, north, cellSize } = parts[0].grid;
  const cells = new Float64Array(columns * rows);
  let filled = 0;
  for (const part of parts) {
    cells.set(part.cells, filled);
    filled += part.cells.length;
  }
  const bands = totalsOfBands(cells, { width: columns, height: rows });
  const geotiff = writeGeotiff(cells, columns, rows, epsg, false, west, north, cellSize, 'f32', Number.NaN);
  return {
    kind: 'raster',
    geotiff: [geotiff as Uint8Array<ArrayBuffer>],
    format: 'f32',
    summary: { ...summaryOfValues([bands]), surface: checks },
    classValues: null,
  };
}
