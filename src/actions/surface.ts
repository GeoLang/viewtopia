import { useAuthStore } from '../features/auth/store';
import type { SurfaceMethod } from '../features/rasterTools/rasterOps';
import { useRasterOpRunStore } from '../features/rasterTools/runStore';
import {
  SURFACE_METHODS,
  columnPoints,
  numberColumns,
  runSurface,
  suggestedName,
  withoutNumberText,
} from '../features/surfaces/surface';
import { numberText } from '../lib/numberText';
import { useAgentLayerStore } from '../store/agentLayers';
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
    if (useAuthStore.getState().token === null) throw new ActionError('a surface needs an account, so sign in first');
    const phase = useRasterOpRunStore.getState().run?.phase;
    if (phase === 'starting' || phase === 'running') {
      throw new ActionError('a raster tool is still running, so ask again when it is done');
    }
    const layer = resolveOne('layer', args.layer as string, useAgentLayerStore.getState().layers);
    const columns = numberColumns(layer.geojson).map((name) => ({ id: name, name }));
    if (columns.length === 0) throw new ActionError(`${layer.name} has no points with a number`);
    const column = resolveOne('number column', args.column as string, columns).name;
    const method = (args.method as SurfaceMethod | undefined) ?? DEFAULT_METHOD;
    const values = columnPoints(layer.geojson, column);
    const run = await runSurface({
      points: values.points,
      method,
      ...(args.cell_size_m === undefined ? {} : { cell_size: args.cell_size_m as number }),
      name: suggestedName(method, column, layer.name),
    });
    if (run?.phase === 'failed') throw new ActionError(run.reason);
    if (run?.phase !== 'done' || run.summary.kind !== 'values') throw new ActionError('the surface was cancelled');
    const { bands, surface } = run.summary;
    const [band] = bands;
    if (!band || !surface) throw new Error(`${run.started.name} has no numbers`);
    const { root_mean_square_error: typicalError } = surface.leave_one_out;
    return {
      text: [
        `Drew "${run.started.name}" from ${surface.points} points.`,
        `Its cells run from ${numberText(band.lowest)} to ${numberText(band.highest)}, mean ${numberText(band.mean)}.`,
        `Typical error at a point left out: ${numberText(typicalError)}, in the unit of the column.`,
        withoutNumberText(values),
      ]
        .filter(Boolean)
        .join(' '),
    };
  },
});
