/**
 * Raster Analysis module — barrel export.
 */

export type {
  RasterOperation,
  RasterMetadata,
  CellSpacing,
  RasterResult,
  ColorRamp,
  NdviParams,
  HillshadeParams,
  SlopeParams,
  AspectParams,
  BandMathParams,
  ReclassParams,
  ContourParams,
  ContourResult,
  FocalStat,
  Neighborhood,
  PolygonizeResult,
  ZonalStatsParams,
  ZonalResult,
  ClassDef,
  SampleFormat,
} from './types';

export { loadCogFromUrl, loadCogFromBuffer, loadCogOverview, getCogOverviews } from './loader';
export type { LoadedRaster } from './loader';

export { computeBandMath, computeStats } from './operations';
export {
  cellSpacingMeters,
  terranoAspect,
  terranoContours,
  terranoFocalStats,
  terranoHillshade,
  terranoNormalizedDifference,
  terranoPolygonize,
  terranoReclass,
  terranoSlope,
  terranoWriteCog,
  terranoWriteCogBands,
  terranoZonalStats,
  terranoZonalStatsByPolygons,
} from './terrano';
export * as rasterEngine from './engine';

export { renderToImageData, renderToDataUrl, sampleRamp, generateLegend } from './renderer';

export { RasterPanel } from './RasterPanel';
