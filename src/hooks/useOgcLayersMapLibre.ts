import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import {
  BRANCH_LAYER_MINIMUM_ZOOM,
  useOgcLayerStore,
  rasterTileTemplate,
  pmtilesStyleUrl,
  ogcLayerOpacity,
  ogcLayerVisible,
  type OGCLayer,
} from '../store/ogcLayers';
import { OGC_LAYER_SOURCE_PREFIX as PREFIX } from '../store/agentLayerNames';
import { layerOrder } from '../store/layerOrder';
import { useAppStore } from '../store/app';
import { useAuthStore } from '../features/auth/store';
import { noticeRefusal } from '../lib/apiAuth';
import { absolute, takesPlatformToken } from '../lib/platformToken';
import { useLayerLoadErrorStore } from '../store/layerLoadErrors';
import { PTOLEMY_SOURCE_LAYER } from '../lib/datasetStyle';
import { stackMapLibreLayers } from './layerStackMapLibre';
import { addPmtilesLayers, addVectorTileStyleLayers } from '../features/pmtiles/mapLayers';

const TILE_REQUEST_FAILED = 'tile request failed';

/**
 * What to say about a failed tile request. MapLibre throws an AJAXError with the
 * response status, which is the only part a reader can act on.
 */
export function tileErrorMessage(error: unknown): string {
  const { status, message } = (error ?? {}) as { status?: unknown; message?: unknown };
  if (typeof status === 'number') return `tiles unavailable (${status})`;
  if (typeof message === 'string' && message) return message;
  return TILE_REQUEST_FAILED;
}

/**
 * The OGC layer a map event is about, or null for anything else on the map. The
 * source id is bubbled onto every source event by the style, error events
 * included, though only the source data events declare it in the types.
 */
function ogcLayerIdOf(event: unknown): string | null {
  const { sourceId } = (event ?? {}) as { sourceId?: unknown };
  if (typeof sourceId !== 'string' || !sourceId.startsWith(PREFIX)) return null;
  return sourceId.slice(PREFIX.length);
}

function addOgcPmtilesLayers(map: maplibregl.Map, layer: OGCLayer, id: string): void {
  if (!layer.pmtiles) return;
  addPmtilesLayers(map, {
    id,
    url: pmtilesStyleUrl(layer),
    info: layer.pmtiles,
    opacity: ogcLayerOpacity(layer),
    visible: ogcLayerVisible(layer),
  });
}

// the tile url and the layer names came off the archive's TileJSON when the
// tileset was added, so nothing is read here. The map's request transform is
// what puts the bearer on the tile requests
function addTilesetLayers(map: maplibregl.Map, layer: OGCLayer, id: string): void {
  if (!layer.tileset) return;
  const { layers, minZoom, maxZoom } = layer.tileset;
  map.addSource(id, {
    type: 'vector',
    tiles: [layer.url],
    ...(minZoom === undefined ? {} : { minzoom: minZoom }),
    // past the archive's top zoom MapLibre would ask for tiles nothing holds
    ...(maxZoom === undefined ? {} : { maxzoom: maxZoom }),
  });
  addVectorTileStyleLayers(map, id, {
    sourceLayers: layers,
    opacity: ogcLayerOpacity(layer),
    visible: ogcLayerVisible(layer),
  });
}

// MapLibre magnifies this tile past it
const BRANCH_LAYER_MAXIMUM_ZOOM = 16;

function addBranchLayers(map: maplibregl.Map, layer: OGCLayer, id: string): void {
  map.addSource(id, {
    type: 'vector',
    tiles: [absolute(layer.url)],
    minzoom: BRANCH_LAYER_MINIMUM_ZOOM,
    maxzoom: BRANCH_LAYER_MAXIMUM_ZOOM,
  });
  addVectorTileStyleLayers(map, id, {
    sourceLayers: [PTOLEMY_SOURCE_LAYER],
    opacity: ogcLayerOpacity(layer),
    visible: ogcLayerVisible(layer),
    // a city lot is a few pixels wide at zoom 13, and full lines cover it
    lineWidth: ['interpolate', ['linear'], ['zoom'], 13, 0.3, 16, 1.5],
  });
}

/** Draws the user's OGC/XYZ services on MapLibre as raster sources. */
export function useOgcLayersMapLibre(mapRef: MutableRefObject<maplibregl.Map | null>) {
  const layers = useOgcLayerStore((s) => s.layers);
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);
  const reloadRequests = useLayerLoadErrorStore((s) => s.reloadRequests);
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // WFS is vector: its features are drawn from the agent layers instead.
    // A PMTiles layer is drawable only once its header has been read, and a
    // tileset only once its TileJSON named the layers inside the archive.
    const drawable = layers.filter(
      (layer) =>
        layer.type !== 'wfs' &&
        (layer.type !== 'pmtiles' || layer.pmtiles) &&
        (layer.type !== 'tileset' || layer.tileset?.layers.length),
    );

    let applied = false;
    const apply = () => {
      applied = true;
      for (const layer of map.getStyle()?.layers ?? []) {
        if (layer.id.startsWith(PREFIX)) map.removeLayer(layer.id);
      }
      for (const id of Object.keys(map.getStyle()?.sources ?? {})) {
        if (id.startsWith(PREFIX)) map.removeSource(id);
      }
      for (const layer of drawable) {
        const id = `${PREFIX}${layer.id}`;
        if (layer.type === 'pmtiles') {
          addOgcPmtilesLayers(map, layer, id);
          continue;
        }
        if (layer.type === 'tileset') {
          addTilesetLayers(map, layer, id);
          continue;
        }
        if (layer.type === 'branch') {
          addBranchLayers(map, layer, id);
          continue;
        }
        map.addSource(id, {
          type: 'raster',
          tiles: [rasterTileTemplate(layer)],
          tileSize: 256,
          ...(layer.bounds ? { bounds: layer.bounds } : {}),
          ...(layer.tileZooms ? { minzoom: layer.tileZooms.lowest, maxzoom: layer.tileZooms.highest } : {}),
        });
        map.addLayer({
          id: `${id}-raster`,
          type: 'raster',
          source: id,
          layout: { visibility: ogcLayerVisible(layer) ? 'visible' : 'none' },
          paint: { 'raster-opacity': ogcLayerOpacity(layer) },
        });
      }
      stackMapLibreLayers(map, layerOrder());
    };

    // A basemap change calls setStyle, which drops every source with it, so
    // re-add ours once a settled style comes back without them.
    // isStyleLoaded is false while tiles load, and load fires only once per map
    const applyIfMissing = () => {
      if (!map.isStyleLoaded()) return;
      const sources = Object.keys(map.getStyle()?.sources ?? {});
      if (!applied || drawable.some((layer) => !sources.includes(`${PREFIX}${layer.id}`))) apply();
    };

    const onError = (event: maplibregl.ErrorEvent) => {
      const layerId = ogcLayerIdOf(event);
      if (!layerId) return;
      useLayerLoadErrorStore.getState().setError(layerId, tileErrorMessage(event.error));
      const { status, url } = (event.error ?? {}) as { status?: number; url?: string };
      if (status !== undefined && url !== undefined && takesPlatformToken(url)) {
        noticeRefusal(status);
      }
    };

    // a tile is on the event only once it came back, so this is the one
    // source event that proves the layer can be fetched
    const onSourceData = (event: maplibregl.MapSourceDataEvent) => {
      if (!event.tile) return;
      const layerId = ogcLayerIdOf(event);
      if (!layerId) return;
      useLayerLoadErrorStore.getState().clearError(layerId);
    };

    if (map.isStyleLoaded()) apply();
    else map.on('load', apply);
    map.on('idle', applyIfMissing);
    map.on('error', onError);
    map.on('sourcedata', onSourceData);

    return () => {
      map.off('load', apply);
      map.off('idle', applyIfMissing);
      map.off('error', onError);
      map.off('sourcedata', onSourceData);
    };
  }, [layers, mapRef, renderer, activeTab, reloadRequests, token]);
}
