import { listImageChoices, type ImageMeasure } from '../features/satelliteImages/imagePeriods';

export type SpectralIndex = Pick<ImageMeasure, 'kind' | 'title' | 'formula' | 'bands'>;

export async function listSpectralIndices(): Promise<SpectralIndex[]> {
  const { measures } = await listImageChoices();
  return measures.filter(({ bands }) => bands.length > 1);
}

// Landsat 8 and Sentinel-2 stacks without the coastal band start with blue
const USUAL_ORDER = ['blue', 'green', 'red', 'nir', 'swir1', 'swir2'];

export function usualBand(name: string): number {
  return USUAL_ORDER.indexOf(name);
}

// band math names the first band b1
export function indexExpression({ formula, bands }: SpectralIndex, bandNumbers: number[]): string {
  return bands.reduce((expression, band, i) => expression.replaceAll(band, `b${bandNumbers[i]}`), formula);
}
