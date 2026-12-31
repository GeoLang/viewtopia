import type {
  ErrorEvent,
  Map as MapLibreMap,
  MapSourceDataEvent,
  RasterDEMSourceSpecification,
} from 'maplibre-gl';
import { DEEPEST_PUBLIC_ZOOM, PUBLIC_TERRAIN_TILES } from '../features/terrain/publicHeights';
import { PUBLIC_TERRAIN_ATTRIBUTION_HTML } from '../features/terrain/TerrainCredit';
import { getActiveMapLibre } from '../viewer/registry';

export const TERRAIN_RGB_URL = '/tiles/v1/terrain/rgb/{z}/{x}/{y}.png';

export const PLATFORM_RELIEF: RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: [TERRAIN_RGB_URL],
  tileSize: 256,
  encoding: 'mapbox',
  maxzoom: 15,
};

export const PUBLIC_RELIEF: RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: [PUBLIC_TERRAIN_TILES],
  tileSize: 256,
  encoding: 'terrarium',
  maxzoom: DEEPEST_PUBLIC_ZOOM,
  attribution: PUBLIC_TERRAIN_ATTRIBUTION_HTML,
};

export const TERRAIN_SOURCE_ID = 'stack-terrain-dem';

/** Relief the panel put on the map and has to take off again. */
export interface MapTerrain {
  setExaggeration: (exaggeration: number) => void;
  remove: () => void;
}

function dropTerrain(map: MapLibreMap): void {
  if (map.getTerrain()) map.setTerrain(null);
  if (map.getSource(TERRAIN_SOURCE_ID)) map.removeSource(TERRAIN_SOURCE_ID);
}

/**
 * Add the terrain-RGB source and turn relief on. Null when MapLibre is not the
 * live renderer, or when its style is not up yet to take a source.
 *
 * `onError` reports tile failures, which arrive long after this returns. The
 * listener also stops maplibre logging map errors itself while relief is on:
 * it only logs when nothing listens.
 */
export function addMapTerrain(
  source: RasterDEMSourceSpecification,
  exaggeration: number,
  onError: () => void,
): MapTerrain | null {
  const map = getActiveMapLibre();
  if (!map || !map.isStyleLoaded()) return null;

  const handleError = (e: ErrorEvent & { sourceId?: string }) => {
    if (e.sourceId === TERRAIN_SOURCE_ID) onError();
  };
  // maplibre fires no error for a tile that answers 404
  const handleMissingTile = (e: MapSourceDataEvent & { sourceId?: string }) => {
    if (e.sourceId === TERRAIN_SOURCE_ID && e.tile?.state === 'errored') onError();
  };
  map.on('error', handleError);
  map.on('sourcedata', handleMissingTile);

  dropTerrain(map);
  map.addSource(TERRAIN_SOURCE_ID, source);
  map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration });

  /** The map is destroyed on a renderer switch, taking its terrain with it. */
  const alive = () => getActiveMapLibre() === map;

  return {
    setExaggeration: (v) => {
      if (alive() && map.getSource(TERRAIN_SOURCE_ID)) {
        map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: v });
      }
    },
    remove: () => {
      map.off('error', handleError);
      map.off('sourcedata', handleMissingTile);
      if (alive()) dropTerrain(map);
    },
  };
}
