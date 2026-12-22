/**
 * Main-thread client for the toolbox worker. One worker holds the initialized
 * topoi wasm module for the whole session, and runTool is the single place that
 * turns a configured tool into its op and positional arguments, so the panel
 * and the batch runner drive it the same way.
 */
import { createWorkerCall } from '../lib/workerCall';
import type { ToolId } from './catalog';
import { columnKinds } from './columns';
import { bboxOf, distanceWarning, type Bbox } from './projection';
import type {
  BandwidthCriterion,
  BandwidthKind,
  KernelShape,
  NeighbourRule,
  StatisticsColumn,
  StatisticsOptions,
  StatisticsReport,
  StatisticsResult,
} from './statistics';
import type { GridKind, JoinPredicate, ValidateReport } from './topoi';
import { withoutSimplestyle } from '../features/symbology/symbology';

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
  dependent: string;
  explanatory: string[];
  /** the number columns to read as categories */
  categories: string[];
  value: string;
  neighbourRule: 'nearest' | 'within';
  neighbourCount: number;
  /** meters */
  neighbourDistance: number;
  kernel: KernelShape;
  bandwidthKind: BandwidthKind;
  bandwidthChoice: BandwidthCriterion | 'given';
  bandwidthCount: number;
  /** meters */
  bandwidthDistance: number;
}

export type ToolOutput =
  | {
      kind: 'features';
      geojson: Fc;
      warning?: string | null;
      statistics?: { report: StatisticsReport; columns: string[] };
    }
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

async function statistics(input: Fc, options: StatisticsOptions): Promise<ToolOutput> {
  const { geojson, report, columns } = await call<StatisticsResult>('statistics', [
    withoutSimplestyle(input),
    options,
  ]);
  return { kind: 'features', geojson, statistics: { report, columns } };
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

  const statisticsColumns = (input: Fc, names: string[]): StatisticsColumn[] => {
    const kinds = columnKinds(input);
    return names.map((name) => {
      const kind = kinds.get(name);
      if (!kind) throw new Error(`the input layer has no values in ${name}`);
      return { name, kind: p.categories.includes(name) ? 'category' : kind };
    });
  };
  const neighbours: NeighbourRule =
    p.neighbourRule === 'nearest'
      ? { nearest: p.neighbourCount }
      : { within: p.neighbourDistance };
  const valueStatistics = (method: 'morans_i' | 'local_morans_i' | 'getis_ord_gi_star') => {
    const input = need(a, 'an input layer');
    const [value] = statisticsColumns(input, [need(p.value, 'a value column')]);
    return statistics(input, { method, neighbours, value });
  };

  const regressionInputs = () => {
    const input = need(a, 'an input layer');
    const [dependent] = statisticsColumns(input, [need(p.dependent, 'a dependent variable')]);
    return { input, dependent, explanatory: statisticsColumns(input, p.explanatory) };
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
    case 'ols': {
      const { input, dependent, explanatory } = regressionInputs();
      return statistics(input, { method: 'ols', neighbours, dependent, explanatory });
    }
    case 'gwr': {
      const { input, dependent, explanatory } = regressionInputs();
      const given = p.bandwidthKind === 'adaptive' ? p.bandwidthCount : p.bandwidthDistance;
      return statistics(input, {
        method: 'gwr',
        neighbours,
        dependent,
        explanatory,
        kernel: p.kernel,
        bandwidth_kind: p.bandwidthKind,
        bandwidth: p.bandwidthChoice === 'given' ? { given } : { search: p.bandwidthChoice },
      });
    }
    case 'morans-i':
      return valueStatistics('morans_i');
    case 'local-morans-i':
      return valueStatistics('local_morans_i');
    case 'hot-spots':
      return valueStatistics('getis_ord_gi_star');
    case 'validate':
      return {
        kind: 'report',
        report: await call<ValidateReport>('validate', [need(a, 'an input layer')]),
      };
  }
}
