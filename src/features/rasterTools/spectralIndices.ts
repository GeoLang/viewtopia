import type { ImageMeasure } from '../satelliteImages/imagePeriods';

export type SpectralIndex = Pick<ImageMeasure, 'kind' | 'title' | 'formula' | 'bands'>;

// Landsat 8 and Sentinel-2 stacks without the coastal band start with blue
const USUAL_ORDER = ['blue', 'green', 'red', 'nir', 'swir1', 'swir2'];

export function usualBand(name: string): number {
  return USUAL_ORDER.indexOf(name);
}

// band math names the first band b0
export function indexFormula({ formula, bands }: SpectralIndex, bandNumbers: number[]): string {
  return bands.reduce((written, band, place) => written.replaceAll(band, `b${bandNumbers[place]}`), formula);
}
