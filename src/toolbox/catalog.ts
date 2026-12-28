/**
 * The tool catalogue the panel renders from. One row per tool says which inputs
 * it reads and which parameter fields it shows, so adding a tool cannot forget
 * a field the run path needs.
 */

import type { ToolParams } from './engine';

export type ToolId =
  | 'buffer'
  | 'simplify'
  | 'centroid'
  | 'convex-hull'
  | 'concave-hull'
  | 'explode'
  | 'collect'
  | 'points-along-lines'
  | 'split-lines'
  | 'parallel-lines'
  | 'lines-to-areas'
  | 'areas-to-lines'
  | 'skeleton'
  | 'intersection'
  | 'difference'
  | 'symmetric-difference'
  | 'clip'
  | 'clip-rect'
  | 'cut-areas'
  | 'dissolve'
  | 'union'
  | 'voronoi'
  | 'triangulation'
  | 'grid-square'
  | 'grid-hex'
  | 'spatial-join'
  | 'distances'
  | 'validate'
  | 'make-valid'
  | 'repair-lines'
  | 'repair-areas'
  | 'ols'
  | 'gwr'
  | 'morans-i'
  | 'local-morans-i'
  | 'hot-spots';

export type ToolGroup =
  | 'Geometry'
  | 'Lines'
  | 'Overlay'
  | 'Aggregate'
  | 'Generate'
  | 'Join'
  | 'Quality'
  | 'Statistics';

export type ParamKey =
  | 'distance'
  | 'corners'
  | 'segments'
  | 'tolerance'
  | 'field'
  | 'extent'
  | 'cellSize'
  | 'predicate'
  | 'prefix'
  | 'dependent'
  | 'explanatory'
  | 'value'
  | 'neighbours'
  | 'kernel'
  | 'bandwidth'
  | 'snapDistance'
  | 'cutCrossings'
  | 'looseEnd'
  | 'largestHole';

export interface ToolSpec {
  label: string;
  group: ToolGroup;
  /** label of the second input picker, absent when the tool reads one layer */
  second?: string;
  isSecondOptional?: boolean;
  /** reads several layers at once, concatenated before the run */
  multi?: boolean;
  /** reads no layer at all */
  noInput?: boolean;
  params: readonly ParamKey[];
  distanceLabel?: string;
  /** where an extent field starts from */
  extentFrom?: 'view' | 'input';
  hint?: string;
  /** the result columns its layer can be shaded by, the first one by default */
  shadeBy?: readonly string[];
}

export const TOOLS: Record<ToolId, ToolSpec> = {
  buffer: {
    label: 'Buffer',
    group: 'Geometry',
    params: ['distance', 'corners', 'segments'],
    hint: 'A negative distance erodes, and features that erode away are dropped. Square corners sharper than 60 degrees are cut off.',
  },
  simplify: { label: 'Simplify', group: 'Geometry', params: ['tolerance'] },
  centroid: { label: 'Centroid', group: 'Geometry', params: [] },
  'convex-hull': { label: 'Convex hull', group: 'Geometry', params: [] },
  'concave-hull': {
    label: 'Concave hull',
    group: 'Geometry',
    params: ['distance'],
    distanceLabel: 'Longest edge (m)',
    hint: 'One outline around the whole layer. A shorter longest edge follows the points more closely.',
  },
  explode: { label: 'Explode to single parts', group: 'Geometry', params: [] },
  collect: { label: 'Collect to multi-part', group: 'Geometry', params: [] },
  'points-along-lines': {
    label: 'Points along lines',
    group: 'Lines',
    params: ['distance'],
    distanceLabel: 'Distance between points (m)',
    hint: 'Starts at the first point of each line. along_m is the distance from there.',
  },
  'split-lines': {
    label: 'Split lines by length',
    group: 'Lines',
    params: ['distance'],
    distanceLabel: 'Piece length (m)',
    hint: 'The last piece of a line is the rest. from_m and to_m are the distances from its first point.',
  },
  'parallel-lines': {
    label: 'Parallel lines',
    group: 'Lines',
    params: ['distance'],
    hint: 'A positive distance is to the left of the direction a line is drawn in, a negative one to the right.',
  },
  'lines-to-areas': {
    label: 'Lines to areas',
    group: 'Lines',
    params: [],
    hint: 'Closed lines only. A line inside another one of the same feature becomes a hole.',
  },
  'areas-to-lines': { label: 'Areas to lines', group: 'Lines', params: [] },
  skeleton: {
    label: 'Skeleton of areas',
    group: 'Lines',
    params: [],
    hint: 'The ridges, hips and valleys of a roof whose sides all rise at 45 degrees. part is middle for the lines that touch no corner. start_m and end_m are the heights of such a roof.',
  },
  intersection: { label: 'Intersection', group: 'Overlay', second: 'Overlay layer', params: [] },
  difference: { label: 'Difference', group: 'Overlay', second: 'Overlay layer', params: [] },
  'symmetric-difference': {
    label: 'Symmetric difference',
    group: 'Overlay',
    second: 'Overlay layer',
    params: [],
    hint: 'The areas that are in only one of the two layers.',
  },
  clip: {
    label: 'Clip to layer',
    group: 'Overlay',
    second: 'Clip layer',
    params: [],
    hint: 'The clip layer must be polygons; the input can be any type.',
  },
  'clip-rect': {
    label: 'Clip to extent',
    group: 'Overlay',
    params: ['extent'],
    extentFrom: 'view',
  },
  'cut-areas': {
    label: 'Cut areas with lines',
    group: 'Overlay',
    second: 'Line layer',
    params: [],
    hint: 'A line has to cross an area from side to side. Lines that meet inside an area cut it together.',
  },
  dissolve: {
    label: 'Dissolve',
    group: 'Aggregate',
    params: ['field'],
    hint: 'Polygons only. Without a field every polygon merges into one.',
  },
  union: {
    label: 'Union of layers',
    group: 'Aggregate',
    multi: true,
    params: [],
    hint: 'Concatenates the picked layers, then dissolves them into one polygon set.',
  },
  voronoi: {
    label: 'Voronoi cells',
    group: 'Generate',
    params: ['extent'],
    extentFrom: 'input',
    hint: 'Point features only. Each cell keeps its point’s properties.',
  },
  triangulation: {
    label: 'Triangles between points',
    group: 'Generate',
    params: [],
    hint: 'Point features only.',
  },
  'grid-square': {
    label: 'Square grid',
    group: 'Generate',
    noInput: true,
    params: ['extent', 'cellSize'],
    extentFrom: 'view',
  },
  'grid-hex': {
    label: 'Hex grid',
    group: 'Generate',
    noInput: true,
    params: ['extent', 'cellSize'],
    extentFrom: 'view',
  },
  'spatial-join': {
    label: 'Spatial join',
    group: 'Join',
    second: 'Source layer',
    params: ['predicate', 'prefix'],
    hint: 'intersects and within need polygon sources; nearest works by centroid distance.',
  },
  distances: {
    label: 'Distances between features',
    group: 'Join',
    second: 'Second layer (optional)',
    isSecondOptional: true,
    params: [],
    hint: 'The shortest straight line on the ground between every two features of the layer, or from each one to every feature of the second layer. 0 when they touch. The layer has a table with from, to and distance_m.',
  },
  validate: { label: 'Check validity', group: 'Quality', params: [] },
  'make-valid': { label: 'Make valid', group: 'Quality', params: [] },
  'repair-lines': {
    label: 'Repair lines',
    group: 'Quality',
    params: ['snapDistance', 'cutCrossings', 'looseEnd'],
    hint: 'Joins line ends to the nearest end or line, removes duplicates and short loose ends. 0 skips a step. Turn cutting off for a layer with bridges.',
  },
  'repair-areas': {
    label: 'Repair areas',
    group: 'Quality',
    params: ['snapDistance', 'largestHole'],
    hint: 'Repairs crossed outlines, removes duplicates, joins the borders of neighbours and closes gaps narrower than the snap distance. 0 skips a step. A filled place goes to the neighbour with the longest shared border.',
  },
  ols: {
    label: 'Linear regression (OLS)',
    group: 'Statistics',
    params: ['dependent', 'explanatory', 'neighbours'],
    hint: 'Fits one coefficient per variable for the whole layer. The neighbours are for the test of clustered residuals.',
    shadeBy: ['ols_standardized_residual', 'ols_residual', 'ols_predicted'],
  },
  gwr: {
    label: 'Local regression (GWR)',
    group: 'Statistics',
    params: ['dependent', 'explanatory', 'kernel', 'bandwidth', 'neighbours'],
    hint: 'Fits the regression again around every feature, so the coefficients can change across the area. The bandwidth is how far each fit reaches.',
  },
  'morans-i': {
    label: "Spatial autocorrelation (Moran's I)",
    group: 'Statistics',
    params: ['value', 'neighbours'],
    hint: 'Tests whether nearby features have similar values.',
  },
  'local-morans-i': {
    label: 'Clusters and outliers (LISA)',
    group: 'Statistics',
    params: ['value', 'neighbours'],
    hint: 'Finds high values near high ones, low near low, and values unlike their neighbours.',
    shadeBy: ['local_moran_class', 'local_moran_i', 'local_moran_z', 'local_moran_p'],
  },
  'hot-spots': {
    label: 'Hot spots (Getis-Ord Gi*)',
    group: 'Statistics',
    params: ['value', 'neighbours'],
    hint: 'Finds groups of high values and groups of low values.',
    shadeBy: ['gi_star_significant_z', 'gi_star_z', 'gi_star_p'],
  },
};

export const DEFAULT_PARAMS: Omit<ToolParams, 'extent'> = {
  distance: 100,
  corners: 'round',
  segments: 8,
  tolerance: 10,
  field: '',
  cellSize: 1000,
  predicate: 'intersects',
  prefix: 'src_',
  dependent: '',
  explanatory: [],
  categories: [],
  value: '',
  neighbourRule: 'nearest',
  neighbourCount: 8,
  neighbourDistance: 10000,
  kernel: 'bisquare',
  bandwidthKind: 'adaptive',
  bandwidthChoice: 'aicc',
  bandwidthCount: 100,
  bandwidthDistance: 100000,
  snapDistance: 0.5,
  cutCrossings: true,
  looseEnd: 2,
  largestHole: 10,
};

export const RESULT_COLOR = '#9b59b6';

export const TOOL_GROUPS: ToolGroup[] = [
  'Geometry',
  'Lines',
  'Overlay',
  'Aggregate',
  'Generate',
  'Join',
  'Quality',
  'Statistics',
];

export function toolsInGroup(group: ToolGroup): { id: ToolId; label: string }[] {
  return (Object.keys(TOOLS) as ToolId[])
    .filter((id) => TOOLS[id].group === group)
    .map((id) => ({ id, label: TOOLS[id].label }));
}
