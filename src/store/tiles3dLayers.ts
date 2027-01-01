import { create } from 'zustand';
import type { Cesium3DTileset, VoxelPrimitive } from 'cesium';
import type { VoxelStyle } from '../features/voxels/voxelStyle';

export interface ModelPlacement {
  longitude: number;
  latitude: number;
  height: number;
  // counter-clockwise from east to the x axis of the model
  rotationDegrees: number;
}

/**
 * 3D Tiles tilesets on the globe: an uploaded model the Assets panel added, or
 * one an agent command or a live document named. Only the url travels, so every
 * member loads the same tiles for themselves, and `useTilesets3dCesium` is what
 * turns an entry here into a primitive in the scene.
 */
export interface Tiles3dLayer {
  id: string;
  name: string;
  /** the url of a tileset.json or of an Esri scene layer, which is what a peer loads too */
  url: string;
  visible: boolean;
  attribution?: string;
  /** set once someone changes how a voxel tileset is drawn */
  voxelStyle?: VoxelStyle;
  placement?: ModelPlacement;
  // the layer an older version of an ifc is compared with, whose placement it has
  olderVersionOf?: string;
  isLocalScan?: boolean;
}

// other browsers cannot load a blob url, and it is gone after a reload
export const isLocalFileLayer = ({ url }: Tiles3dLayer) => url.startsWith('blob:');

export const isLocalIfcLayer = (layer: Tiles3dLayer) => isLocalFileLayer(layer) && !layer.isLocalScan;

export function placementOf(layer: Tiles3dLayer, layers: Tiles3dLayer[]): ModelPlacement | undefined {
  return layers.find(({ id }) => id === layer.olderVersionOf)?.placement ?? layer.placement;
}

interface Tiles3dLayerState {
  layers: Tiles3dLayer[];
  /** the primitive drawing each layer, put here once the Cesium hook has loaded it */
  loaded: Record<string, Cesium3DTileset>;
  /** the same for a voxel tileset, which cesium draws with a primitive of another kind */
  loadedVoxels: Record<string, VoxelPrimitive>;
  /** Put a layer in under its own id; a known id replaces that layer. */
  putLayer: (layer: Tiles3dLayer) => void;
  removeLayer: (id: string) => void;
  setLayerVisible: (id: string, visible: boolean) => void;
  setVoxelStyle: (id: string, voxelStyle: VoxelStyle) => void;
  setLoaded: (id: string, tileset: Cesium3DTileset | null) => void;
  setLoadedVoxels: (id: string, voxels: VoxelPrimitive | null) => void;
}

function withEntry<Primitive>(
  entries: Record<string, Primitive>,
  id: string,
  primitive: Primitive | null,
): Record<string, Primitive> {
  const { [id]: _replaced, ...others } = entries;
  return primitive ? { ...others, [id]: primitive } : others;
}

export const useTiles3dLayerStore = create<Tiles3dLayerState>((set) => ({
  layers: [],
  loaded: {},
  loadedVoxels: {},

  putLayer: (layer) =>
    set((state) => ({
      layers: state.layers.some((known) => known.id === layer.id)
        ? state.layers.map((known) => (known.id === layer.id ? layer : known))
        : [...state.layers, layer],
    })),

  removeLayer: (id) =>
    set((state) => {
      if (!state.layers.some((layer) => layer.id === id)) return state;
      return {
        layers: state.layers.filter((layer) => layer.id !== id),
        loaded: withEntry(state.loaded, id, null),
        loadedVoxels: withEntry(state.loadedVoxels, id, null),
      };
    }),

  // every layer switch on the panel comes through here, so an id this store
  // does not hold must leave it as it was
  setLayerVisible: (id, visible) =>
    set((state) =>
      state.layers.some((layer) => layer.id === id)
        ? {
            layers: state.layers.map((layer) =>
              layer.id === id ? { ...layer, visible } : layer,
            ),
          }
        : state,
    ),

  setVoxelStyle: (id, voxelStyle) =>
    set((state) => ({
      layers: state.layers.map((layer) => (layer.id === id ? { ...layer, voxelStyle } : layer)),
    })),

  setLoaded: (id, tileset) => set((state) => ({ loaded: withEntry(state.loaded, id, tileset) })),

  setLoadedVoxels: (id, voxels) =>
    set((state) => ({ loadedVoxels: withEntry(state.loadedVoxels, id, voxels) })),
}));

export function layersWithFeatures({ layers, loadedVoxels }: Tiles3dLayerState): Tiles3dLayer[] {
  return layers.filter((layer) => !loadedVoxels[layer.id]);
}

/** How long a caller that wants to fly to a tileset waits for it to load. */
export const TILESET_LOAD_TIMEOUT_MS = 60_000;

/**
 * The primitive drawing this layer, once the Cesium hook has it. Answers null if
 * the tileset never arrives within `timeoutMs`, which a failed load, a slow one
 * and no Cesium viewer all look like from here. Giving up here does not stop the
 * load, so the layer row goes on loading and drawing.
 */
export function loadedTileset(
  id: string,
  timeoutMs = TILESET_LOAD_TIMEOUT_MS,
): Promise<Cesium3DTileset | VoxelPrimitive | null> {
  const drawing = ({ loaded, loadedVoxels }: Tiles3dLayerState) => loaded[id] ?? loadedVoxels[id];
  const known = drawing(useTiles3dLayerStore.getState());
  if (known) return Promise.resolve(known);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve(null);
    }, timeoutMs);
    const unsubscribe = useTiles3dLayerStore.subscribe((state) => {
      const tileset = drawing(state);
      if (!tileset) return;
      clearTimeout(timer);
      unsubscribe();
      resolve(tileset);
    });
  });
}
