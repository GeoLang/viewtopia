import { MercatorCoordinate } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { metersPerCssPixel } from '../../src/lib/scaleBar';

const MAPLIBRE_WORLD_PIXELS_AT_ZOOM_0 = 512;

describe('metersPerCssPixel', () => {
  it.each([
    { latitude: 0, zoom: 0 },
    { latitude: 43.65, zoom: 15.5 },
    { latitude: -60, zoom: 9 },
  ])('is the ground maplibre draws in a pixel at $latitude, zoom $zoom', ({ latitude, zoom }) => {
    const worldPixels = MAPLIBRE_WORLD_PIXELS_AT_ZOOM_0 * 2 ** zoom;
    const worldFractionPerMeter = MercatorCoordinate.fromLngLat([0, latitude]).meterInMercatorCoordinateUnits();
    const maplibreMeters = 1 / (worldFractionPerMeter * worldPixels);

    // maplibre measures on the mean earth radius, 0.11% under the equatorial one
    expect(metersPerCssPixel(latitude, zoom) / maplibreMeters).toBeCloseTo(1, 2);
  });
});
