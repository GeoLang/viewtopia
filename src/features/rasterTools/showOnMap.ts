import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { withTileKey } from '../../lib/tiletopiaAssets';
import { loadedTileset, useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { flyToTileset } from '../../viewer/flyToTileset';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { flyToBounds } from '../../lib/flyToBounds';
import { getViewBounds } from '../../lib/viewBounds';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';
import { featuresUrl, rasterTilesUrl, type StartedRasterOp } from './rasterOps';

const SMALLEST_VISIBLE_SHARE_OF_VIEW = 0.1;

export function flyToRaster(bounds: LayerBounds): void {
  const [west, south, east, north] = bounds;
  const view = getViewBounds();
  const longitude = (west + east) / 2;
  const latitude = (south + north) / 2;
  const isInView =
    longitude > view.west && longitude < view.east && latitude > view.south && latitude < view.north;
  const isLargeEnough = east - west > (view.east - view.west) * SMALLEST_VISIBLE_SHARE_OF_VIEW;
  if (!isInView || !isLargeEnough) flyToBounds(bounds);
}

export function drawRasterResult(started: StartedRasterOp, bounds: LayerBounds): void {
  useOgcLayerStore.getState().addXyzLayer(started.name, rasterTilesUrl(started));
  flyToRaster(bounds);
}

export async function drawFeatureResult(started: StartedRasterOp): Promise<void> {
  const { text, failed } = await importUrlIntoViewer(featuresUrl(started), `${started.name}.geojson`);
  if (failed) throw new Error(text);
}

export async function drawPointCloudResult({ id, name, tile_key: tileKey }: StartedRasterOp): Promise<string | null> {
  const url = withTileKey(`/tiles/v1/assets/${id}/tileset.json`, tileKey);
  useTiles3dLayerStore.getState().putLayer({ id, name, url, visible: true });
  const viewer = getActiveCesiumViewer();
  if (!viewer) return 'Scans are drawn on the CesiumJS globe. Choose it under Basemap & renderer to see this one.';
  const tileset = await loadedTileset(id);
  if (!tileset) return `${name} could not be drawn. Its layer row says why.`;
  await flyToTileset(viewer, tileset);
  return null;
}
