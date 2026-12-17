/**
 * Main-thread client for the toolbox worker. One worker holds the initialized
 * topoi wasm module for the whole session, and runTool is the single place that
 * turns a configured tool into its op and positional arguments, so the panel
 * and the batch runner drive it the same way.
 */
import { createWorkerCall } from '../lib/workerCall';
import type { ToolId } from './catalog';
import { bboxOf, distanceWarning, type Bbox } from './projection';
import type { GridKind, JoinPredicate, ValidateReport } from './topoi';

type Fc = GeoJSON.FeatureCollection;

const call = createWorkerCall(
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
);

export interface ToolInputs {
  /** primary input, absent only for the grids */
  a: Fc | null;
  /** overlay, clip or join source */
  b: Fc | null;
}

export interface ToolParams {
  distance: number;
  segments: number;
  tolerance: number;
  field: string;
  extent: Bbox | null;
  cellSize: number;
  predicate: JoinPredicate;
  prefix: string;
}

export type ToolOutput =
  | { kind: 'features'; geojson: Fc; warning?: string | null }
  | { kind: 'report'; report: ValidateReport };

function need<T>(value: T | null, what: string): T {
  if (!value) throw new Error(`pick ${what} first`);
  return value;
}

/** `measured` are the extents whose frame a distance, tolerance or cell size was read in. */
async function features(op: string, args: unknown[], measured: Bbox[] = []): Promise<ToolOutput> {
  return {
    kind: 'features',
    geojson: await call<Fc>(op, args),
    warning: distanceWarning(measured),
  };
}

function featureExtents(fc: Fc): Bbox[] {
  return fc.features
    .filter((feature) => feature.geometry)
    .map((feature) => bboxOf([{ type: 'FeatureCollection', features: [feature] }]));
}

export async function runTool(
  tool: ToolId,
  { a, b }: ToolInputs,
  p: ToolParams,
): Promise<ToolOutput> {
  const grid = (kind: GridKind) => {
    const extent = need(p.extent, 'an extent');
    return features('grid', [extent, p.cellSize, kind], [extent]);
  };

  switch (tool) {
    case 'buffer': {
      const input = need(a, 'an input layer');
      return features('buffer', [input, p.distance, p.segments], featureExtents(input));
    }
    case 'simplify': {
      const input = need(a, 'an input layer');
      return features('simplify', [input, p.tolerance], featureExtents(input));
    }
    case 'centroid':
      return features('centroid', [need(a, 'an input layer')]);
    case 'convex-hull':
      return features('convex-hull', [need(a, 'an input layer')]);
    case 'explode':
      return features('explode', [need(a, 'an input layer')]);
    case 'collect':
      return features('collect', [need(a, 'an input layer')]);
    case 'intersection':
    case 'difference':
    case 'clip':
      return features('overlay', [
        need(a, 'an input layer'),
        need(b, 'a second layer'),
        tool === 'clip' ? 'clip' : tool,
      ]);
    case 'clip-rect':
      return features('clip-rect', [need(a, 'an input layer'), need(p.extent, 'an extent')]);
    // union is a concatenation the panel already did, dissolved without a field
    case 'union':
      return features('dissolve', [need(a, 'the layers to union'), null]);
    case 'dissolve':
      return features('dissolve', [need(a, 'an input layer'), p.field || null]);
    case 'voronoi': {
      const sites = need(a, 'a point layer');
      const envelope = need(p.extent, 'an envelope');
      return features('voronoi', [sites, envelope], [bboxOf([sites], [envelope])]);
    }
    case 'grid-square':
      return grid('square');
    case 'grid-hex':
      return grid('hex');
    case 'spatial-join': {
      const target = need(a, 'a target layer');
      const source = need(b, 'a source layer');
      return features(
        'spatial-join',
        [target, source, p.predicate, p.prefix],
        p.predicate === 'nearest' ? [bboxOf([target, source])] : [],
      );
    }
    case 'make-valid':
      return features('make-valid', [need(a, 'an input layer')]);
    case 'validate':
      return {
        kind: 'report',
        report: await call<ValidateReport>('validate', [need(a, 'an input layer')]),
      };
  }
}
