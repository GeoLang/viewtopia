import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { withTileKey } from '../../lib/tiletopiaAssets';
import { loadedTileset, useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { flyToTileset } from '../../viewer/flyToTileset';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { flyToBounds } from '../../lib/flyToBounds';
import { getViewBounds } from '../../lib/viewBounds';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';
import { applySymbology, buildCategorized, type CategorizedSymbology } from '../symbology/symbology';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { featuresUrl, rasterTilesUrl, type RasterOpSummary, type StartedRasterOp } from './rasterOps';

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

const RESULT_AT_CHECK_PLACES: CategorizedSymbology = {
  kind: 'categorized',
  field: 'result',
  categories: [
    { value: 'right', color: '#1a9641' },
    { value: 'partly right', color: '#fdae61' },
    { value: 'wrong', color: '#d7191c' },
    { value: 'not checked', color: '#9e9e9e' },
  ],
};

const OUTLINE_BETWEEN_CLASSES = '#263238';

function styledResult(layer: AgentLayer, summary: RasterOpSummary): AgentLayer {
  if (summary.kind === 'accuracy') {
    const placed = { ...layer, color: OUTLINE_BETWEEN_CLASSES, style: { opacity: 0.8, lineWidth: 1 } };
    return applySymbology(placed, RESULT_AT_CHECK_PLACES);
  }
  if (summary.kind !== 'objects') return layer;
  const byClass = buildCategorized(layer, 'class');
  if (!byClass) return { ...layer, style: { opacity: 0.05, lineWidth: 1 } };
  // objects are small, and wider outlines hide the colour of their class
  const outlined = { ...layer, color: OUTLINE_BETWEEN_CLASSES, style: { opacity: 0.6, lineWidth: 0.5 } };
  return applySymbology(outlined, byClass);
}

export async function drawFeatureResult(started: StartedRasterOp, summary: RasterOpSummary): Promise<void> {
  const layersBefore = new Set(useAgentLayerStore.getState().layers.map(({ id }) => id));
  const { text, failed } = await importUrlIntoViewer(featuresUrl(started), `${started.name}.geojson`);
  if (failed) throw new Error(text);
  const { layers, addLayer } = useAgentLayerStore.getState();
  const added = layers.filter(({ id }) => !layersBefore.has(id));
  for (const layer of added) addLayer(styledResult(layer, summary), false);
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
