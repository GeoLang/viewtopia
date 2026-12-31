import { create } from 'zustand';
import { useAgentLayerStore, toFeatureCollection } from './agentLayers';
import { addRemotePmtiles, type PmtilesInfo } from '../features/pmtiles/source';
import { branchLayerId, type BranchDataset } from '../lib/branchFeatures';
import { absolute, fetchWithPlatformToken } from '../lib/platformToken';
import { randomUuid } from '../lib/randomUuid';
import type { LayerBounds } from '../hooks/agentLayerBounds';

/**
 * OGC services the user added (OgcServicesTab). Raster services (WMS, WMTS, XYZ)
 * are held here so Cesium and MapLibre draw the same set and switching renderers
 * keeps them on screen. WFS is vector: its features go into the agent layers,
 * which every renderer already draws, and the entry here is the handle for them.
 * PMTiles archives also live here, but only MapLibre can draw them, and so do
 * the server-built tilesets tiletopia serves under /martin and a ptolemy branch's
 * vector tiles.
 */
export type OGCType = 'wms' | 'wmts' | 'wfs' | 'xyz' | 'pmtiles' | 'tileset' | 'branch' | 'local-raster';

// a z12 tile of the Toronto parcels is 14 MB, a z13 one 2.7 MB
export const BRANCH_LAYER_MINIMUM_ZOOM = 13;

/** A server-built archive as the map needs to know it. */
export interface TilesetSource {
  /** The tiletopia archive id, so its row and its layer can be paired up. */
  id: string;
  /** Layer names inside the archive. */
  layers: string[];
  /** Zoom bounds the archive holds tiles for; unset lets MapLibre pick. */
  minZoom?: number;
  maxZoom?: number;
}

export interface TileZooms {
  lowest: number;
  highest: number;
}

export interface OGCLayer {
  id: string;
  name: string;
  type: OGCType;
  url: string;
  /** Set once the archive's header has been read; unset means not drawable yet. */
  pmtiles?: PmtilesInfo;
  /**
   * What a tileset layer draws, read from the archive's TileJSON when the layer
   * is added and kept, so a reloaded project draws without asking again.
   */
  tileset?: TilesetSource;
  attribution?: string;
  bounds?: LayerBounds;
  tileZooms?: TileZooms;
  /** The ptolemy dataset a branch layer draws. */
  datasetIds?: string[];
  /** Unset counts as visible. */
  visible?: boolean;
  /** Unset counts as fully opaque. */
  opacity?: number;
}

interface OGCLayerState {
  layers: OGCLayer[];
  addLayer: (name: string, url: string, type: OGCType) => OGCLayer;
  /** Add an XYZ layer, or return the one already drawing the same tile URL. */
  addXyzLayer: (name: string, url: string) => OGCLayer;
  /** Draw a ptolemy branch from its vector tiles, for one with too many features to fetch. */
  addBranchLayer: (name: string, branchId: string, source: BranchDataset) => void;
  /** Put a layer in under its own id; a known id replaces that layer. */
  putLayer: (layer: OGCLayer) => void;
  removeLayer: (id: string) => void;
  setPmtilesInfo: (id: string, info: PmtilesInfo) => void;
  setLayerVisible: (id: string, visible: boolean) => void;
  setLayerOpacity: (id: string, opacity: number) => void;
}

/** Whether a layer is on screen, which both renderers have to agree on. */
export function ogcLayerVisible(layer: OGCLayer): boolean {
  return layer.visible !== false;
}

export function isDrawnOnCesium({ type }: OGCLayer): boolean {
  return type === 'wms' || type === 'wmts' || type === 'xyz' || type === 'local-raster';
}

export function isFromLocalFile({ type, pmtiles }: OGCLayer): boolean {
  return type === 'local-raster' || pmtiles?.local === true;
}

/** How opaque to draw a layer, whether or not anyone chose. */
export function ogcLayerOpacity(layer: OGCLayer): number {
  return layer.opacity ?? 1;
}

/** First value of any of `names` in the url's query, case-insensitively. */
export function urlParam(url: string, names: string[]): string | null {
  const query = url.split('?')[1];
  for (const [key, value] of new URLSearchParams(query ?? '')) {
    if (names.includes(key.toLowerCase()) && value) return value;
  }
  return null;
}

/** Set a query parameter, replacing it whatever case the url spelled it in. */
export function setParam(params: URLSearchParams, key: string, value: string): void {
  for (const existing of [...params.keys()]) {
    if (existing.toLowerCase() === key) params.delete(existing);
  }
  params.set(key, value);
}

/**
 * WMS layer names to request: whatever the pasted URL already asks for, else the
 * name the user gave the layer (the common case for a bare service endpoint).
 */
export function wmsLayerNames(layer: OGCLayer): string {
  return urlParam(layer.url, ['layers']) ?? layer.name;
}

/** Whether the url asks for WMS 1.3.0, which some servers need and older ones refuse. */
export function isWms13(layer: OGCLayer): boolean {
  return urlParam(layer.url, ['version']) === '1.3.0';
}

/** WFS feature types to request, same rule as the WMS layer names. */
export function wfsTypeNames(layer: OGCLayer): string {
  return urlParam(layer.url, ['typenames', 'typename', 'layers']) ?? layer.name;
}

/** Tile matrix set for a WMTS template that still carries the placeholder. */
export function wmtsMatrixSet(layer: OGCLayer): string {
  return urlParam(layer.url, ['tilematrixset']) ?? 'WebMercatorQuad';
}

/**
 * A RESTful WMTS template turned into the {z}/{x}/{y} form both renderers speak.
 * TileRow is the y axis and TileCol the x axis, and in WebMercatorQuad both count
 * from the top, so they map straight onto XYZ. A template already in XYZ form
 * passes through unchanged.
 */
export function wmtsTileTemplate(layer: OGCLayer): string {
  return absolute(layer.url)
    .replace(/\{TileMatrixSet\}/gi, wmtsMatrixSet(layer))
    .replace(/\{TileMatrix\}/gi, '{z}')
    .replace(/\{TileRow\}/gi, '{y}')
    .replace(/\{TileCol\}/gi, '{x}');
}

/**
 * A 256px raster tile template. XYZ passes through, WMTS is rewritten to XYZ, and
 * WMS gets a GetMap query with MapLibre's bbox placeholder, keeping any extra
 * parameters the pasted URL carried (MapServer's `map=`, vendor keys, …).
 */
export function rasterTileTemplate(layer: OGCLayer): string {
  if (layer.type === 'xyz' || layer.type === 'local-raster') return absolute(layer.url);
  if (layer.type === 'wmts') return wmtsTileTemplate(layer);
  const [base, query] = absolute(layer.url).split('?');
  const params = new URLSearchParams(query ?? '');
  const isVersion13 = isWms13(layer);
  setParam(params, 'service', 'WMS');
  setParam(params, 'version', isVersion13 ? '1.3.0' : '1.1.1');
  setParam(params, 'request', 'GetMap');
  setParam(params, 'layers', wmsLayerNames(layer));
  setParam(params, 'styles', '');
  setParam(params, 'format', 'image/png');
  setParam(params, 'transparent', 'true');
  setParam(params, isVersion13 ? 'crs' : 'srs', 'EPSG:3857');
  setParam(params, 'width', '256');
  setParam(params, 'height', '256');
  // appended raw: the braces must survive for MapLibre to substitute the bbox
  return `${base}?${params}&bbox={bbox-epsg-3857}`;
}

/** GetFeature URL asking for GeoJSON, keeping the pasted URL's own parameters. */
export function wfsFeatureUrl(layer: OGCLayer): string {
  const [base, query] = absolute(layer.url).split('?');
  const params = new URLSearchParams(query ?? '');
  setParam(params, 'service', 'WFS');
  setParam(params, 'version', '2.0.0');
  setParam(params, 'request', 'GetFeature');
  setParam(params, 'typenames', wfsTypeNames(layer));
  if (!/4326$/.test(urlParam(layer.url, ['srsname']) ?? '')) setParam(params, 'srsname', 'EPSG:4326');
  if (!/json/i.test(urlParam(layer.url, ['outputformat']) ?? '')) {
    setParam(params, 'outputformat', 'application/json');
  }
  return `${base}?${params}`;
}

/** The style-facing URL of a PMTiles layer. A dropped file is already pmtiles://. */
export function pmtilesStyleUrl(layer: OGCLayer): string {
  return layer.url.startsWith('pmtiles://') ? layer.url : `pmtiles://${absolute(layer.url)}`;
}

/**
 * Read a remote archive's header so the renderer knows how to draw it. Resolves
 * with the info and throws a message the panel can show.
 */
export async function loadPmtilesLayer(layer: OGCLayer): Promise<PmtilesInfo> {
  const info = await addRemotePmtiles(absolute(layer.url));
  useOgcLayerStore.getState().setPmtilesInfo(layer.id, info);
  return info;
}

/** Agent-layer id holding a WFS layer's features, so removal can find them. */
export function wfsAgentLayerId(layer: OGCLayer): string {
  return `ogc-${layer.id}`;
}

/** How many features a WFS layer matches, or null when the service gives no number. */
export async function countWfsFeatures(layer: OGCLayer): Promise<number | null> {
  const [base, query] = wfsFeatureUrl(layer).split('?');
  const params = new URLSearchParams(query);
  params.delete('outputformat');
  // MapServer counts too few features when hits come with a srsname
  params.delete('srsname');
  setParam(params, 'resulttype', 'hits');
  const response = await fetchWithPlatformToken(`${base}?${params}`);
  if (!response.ok) return null;
  const matched = /numberMatched="(\d+)"/.exec(await response.text());
  return matched && Number(matched[1]);
}

async function wfsPage(url: string): Promise<GeoJSON.Feature[]> {
  const response = await fetchWithPlatformToken(url);
  if (!response.ok) throw new Error(`WFS returned ${response.status}`);
  try {
    return toFeatureCollection(await response.json())?.features ?? [];
  } catch (failure) {
    if (failure instanceof SyntaxError) throw new Error('WFS did not answer with GeoJSON');
    throw failure;
  }
}

const WFS_PAGES_AT_ONCE = 4;

async function laterWfsPages(url: string, firstPage: GeoJSON.Feature[], total: number): Promise<GeoJSON.Feature[]> {
  const pageSize = firstPage.length;
  const starts = Array.from({ length: Math.ceil(total / pageSize) - 1 }, (_, index) => (index + 1) * pageSize);
  const features: GeoJSON.Feature[] = [];
  for (let done = 0; done < starts.length; done += WFS_PAGES_AT_ONCE) {
    const pages = await Promise.all(
      starts.slice(done, done + WFS_PAGES_AT_ONCE).map((start) => wfsPage(`${url}&startindex=${start}`)),
    );
    const [first] = pages[0];
    // some WFS servers ignore startindex and answer the first features again
    if (first?.id !== undefined && first.id === firstPage[0].id) {
      throw new Error(`WFS returned only ${pageSize} of its ${total} features`);
    }
    features.push(...pages.flat());
  }
  return features;
}

/**
 * Fetch a WFS layer's features into the agent layers. Resolves with the feature
 * count and throws a message the panel can show. A null total reads one answer.
 */
export async function loadWfsLayer(layer: OGCLayer, total: number | null = null): Promise<number> {
  const url = wfsFeatureUrl(layer);
  const features = await wfsPage(url);
  if (features.length === 0) throw new Error('WFS returned no features');
  if (total !== null && features.length < total) {
    features.push(...(await laterWfsPages(url, features, total)));
  }
  const listed = useOgcLayerStore.getState().layers.find(({ id }) => id === layer.id);
  if (!listed) throw new Error(`${layer.name} was removed while it loaded`);
  useAgentLayerStore
    .getState()
    .addLayer(
      {
        id: wfsAgentLayerId(layer),
        name: layer.name,
        geojson: { type: 'FeatureCollection', features },
        visible: ogcLayerVisible(listed),
        ...(layer.attribution ? { attribution: layer.attribution } : {}),
      },
      true,
    );
  return features.length;
}

export const useOgcLayerStore = create<OGCLayerState>((set, get) => ({
  layers: [],
  addLayer: (name, url, type) => {
    const layer: OGCLayer = { id: randomUuid(), name, url, type };
    set((s) => ({ layers: [...s.layers, layer] }));
    return layer;
  },
  addXyzLayer: (name, url) => {
    const template = absolute(url);
    const existing = get().layers.find((l) => rasterTileTemplate(l) === template);
    return existing ?? get().addLayer(name, url, 'xyz');
  },
  addBranchLayer: (name, branchId, { datasetIds, attribution }) =>
    get().putLayer({
      id: branchLayerId(branchId),
      name,
      type: 'branch',
      url: `/api/v1/branches/${branchId}/tiles/{z}/{x}/{y}`,
      datasetIds,
      ...(attribution ? { attribution } : {}),
    }),
  putLayer: (layer) =>
    set((s) => ({
      layers: s.layers.some((l) => l.id === layer.id)
        ? s.layers.map((l) => (l.id === layer.id ? layer : l))
        : [...s.layers, layer],
    })),
  removeLayer: (id) => {
    const layer = get().layers.find((l) => l.id === id);
    // a WFS layer's geometry lives in the agent layers, so it goes with it
    if (layer?.type === 'wfs') {
      useAgentLayerStore.getState().removeLayer(wfsAgentLayerId(layer));
    }
    set((s) => ({ layers: s.layers.filter((l) => l.id !== id) }));
  },
  setPmtilesInfo: (id, info) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, pmtiles: info } : l)),
    })),
  setLayerVisible: (id, visible) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, visible } : l)),
    })),
  setLayerOpacity: (id, opacity) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, opacity } : l)),
    })),
}));
