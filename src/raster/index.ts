/**
 * Raster Analysis module — barrel export.
 */

export type {
  RasterMetadata,
  CellSpacing,
  RasterResult,
  ColorRamp,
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
