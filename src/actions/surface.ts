import type { SurfaceMethod } from '../features/rasterTools/rasterOps';
import { useRasterOpRunStore } from '../features/rasterTools/runStore';
import { followSurface } from '../features/surfaces/browser/surfaceRun';
import {
  SURFACE_METHODS,
  columnPoints,
  numberColumns,
  suggestedName,
  withoutNumberText,
} from '../features/surfaces/surface';
import { numberText } from '../lib/numberText';
import { useAgentLayerStore } from '../store/agentLayers';
import { checkThatNoneRuns, failureOf } from './rasterRun';
import { ActionError, registerAction } from './registry';
import { resolveOne } from './resolve';

const DEFAULT_METHOD: SurfaceMethod = 'kriging';

registerAction({
  name: 'analysis.surface',
  description:
    'Compute a raster of the values between measured points, such as soil, pollution, groundwater or height samples, ' +
    'from one number column of a point layer, and draw it. Answers with its error.',
  parameters: {
    layer: { type: 'string', description: 'Id or name of the point layer.', required: true },
    column: { type: 'string', description: 'The number column with the measured values.', required: true },
    method: {
      type: 'string',
      description: `${DEFAULT_METHOD} by default. kriging_variance draws how uncertain kriging is. spline can go below the lowest value and above the highest.`,
      enum: Object.keys(SURFACE_METHODS),
    },
    cell_size_m: { type: 'number', description: 'Cell size in metres. About 500 cells across by default.' },
  },
  reads: true,
  run: async (args) => {
    const layer = resolveOne('layer', args.layer as string, useAgentLayerStore.getState().layers);
    const columns = numberColumns(layer.geojson).map((name) => ({ id: name, name }));
    if (columns.length === 0) throw new ActionError(`${layer.name} has no points with a number`);
    const column = resolveOne('number column', args.column as string, columns).name;
    const method = (args.method as SurfaceMethod | undefined) ?? DEFAULT_METHOD;
    const values = columnPoints(layer.geojson, column);
    const request = {
      points: values.points,
      method,
      ...(args.cell_size_m === undefined ? {} : { cell_size: args.cell_size_m as number }),
      name: suggestedName(method, column, layer.name),
    };
    checkThatNoneRuns();
    await followSurface(request);
    const { run } = useRasterOpRunStore.getState();
    if (run?.phase !== 'computed' && run?.phase !== 'done') throw failureOf(run, 'a surface');
    const { summary } = run;
    const surface = summary.kind === 'values' ? summary.surface : undefined;
    const band = summary.kind === 'values' ? summary.bands[0] : null;
    if (!band || !surface) throw new Error(`${request.name} has no numbers`);
    const { root_mean_square_error: typicalError } = surface.leave_one_out;
    return {
      text: [
        `Drew "${request.name}" from ${surface.points} points.`,
        `Its cells run from ${numberText(band.lowest)} to ${numberText(band.highest)}, mean ${numberText(band.mean)}.`,
        `Typical error at a point left out: ${numberText(typicalError)}, in the unit of the column.`,
        withoutNumberText(values),
      ]
        .filter(Boolean)
        .join(' '),
    };
  },
});
