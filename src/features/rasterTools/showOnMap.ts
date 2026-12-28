import { getViewBounds } from '../../lib/viewBounds';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';
import { useSpaceTimeStore } from '../spacetime/store';
import { featuresUrl, rasterTilesUrl, type RasterTileJson, type StartedRasterOp } from './rasterOps';

const SMALLEST_VISIBLE_SHARE_OF_VIEW = 0.1;
const CLOSEST_ZOOM = 18;

export function flyToRaster([west, south, east, north]: RasterTileJson['bounds']): void {
  const view = getViewBounds();
  const longitude = (west + east) / 2;
  const latitude = (south + north) / 2;
  const isInView =
    longitude > view.west && longitude < view.east && latitude > view.south && latitude < view.north;
  const isLargeEnough = east - west > (view.east - view.west) * SMALLEST_VISIBLE_SHARE_OF_VIEW;
  if (isInView && isLargeEnough) return;
  const span = Math.max(east - west, (north - south) * 2);
  useSpaceTimeStore.getState().flyTo(longitude, latitude, Math.min(Math.log2(360 / span), CLOSEST_ZOOM));
}

export function drawRasterResult(started: StartedRasterOp, bounds: RasterTileJson['bounds']): void {
  useOgcLayerStore.getState().addXyzLayer(started.name, rasterTilesUrl(started));
  flyToRaster(bounds);
}

export async function drawFeatureResult(started: StartedRasterOp): Promise<void> {
  const { text, failed } = await importUrlIntoViewer(featuresUrl(started), `${started.name}.geojson`);
  if (failed) throw new Error(text);
}
