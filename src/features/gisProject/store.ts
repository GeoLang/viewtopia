import { create } from 'zustand';
import { agentLayersBounds, type LayerBounds } from '../../hooks/agentLayerBounds';
import { flyToBounds } from '../../lib/flyToBounds';
import { randomUuid } from '../../lib/randomUuid';
import { coordinatesToLonLat } from '../../overlay/projicio';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { projectData, withZipContents, type DataFile } from './dataFiles';
import type { GisProject, GisProjectLayer, GisProjectMap } from './gisProject';
import { placeLayer, type LayerOutcome } from './placeLayer';
import { openScene } from './openScene';

export interface LayerRow {
  id: string;
  layer: GisProjectLayer;
  outcome: LayerOutcome;
}

interface GisProjectState {
  project: GisProject | null;
  mapIndex: number;
  files: DataFile[];
  // the top layer is first
  rows: LayerRow[];
  isPlacing: boolean;
  isReportOpen: boolean;
  open: (project: GisProject, files: DataFile[]) => Promise<void>;
  chooseMap: (mapIndex: number) => Promise<void>;
  addFiles: (files: File[]) => Promise<void>;
  closeReport: () => void;
}

const layerIds = (rows: LayerRow[]) =>
  rows.flatMap(({ outcome }) => (outcome.state === 'onMap' ? [outcome.layerId] : []));

async function savedView({ extent }: GisProjectMap): Promise<LayerBounds | null> {
  if (!extent) return null;
  const [west, south, east, north] = extent.bounds;
  let corners: Float64Array;
  try {
    corners = await coordinatesToLonLat(extent.crs, new Float64Array([west, south, east, south, east, north, west, north]));
  } catch {
    // projicio refuses a system it does not know, and the view goes to the layers then
    return null;
  }
  const longitudes = [0, 2, 4, 6].map((at) => corners[at]);
  const latitudes = [1, 3, 5, 7].map((at) => corners[at]);
  const bounds: LayerBounds = [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
  const isOnEarth =
    bounds.every(Number.isFinite) &&
    bounds[0] >= -180 &&
    bounds[2] <= 180 &&
    bounds[1] >= -90 &&
    bounds[3] <= 90 &&
    bounds[2] > bounds[0];
  return isOnEarth ? bounds : null;
}

function drawnBounds(rows: LayerRow[]): LayerBounds | null {
  const ids = layerIds(rows);
  const features = agentLayersBounds(useAgentLayerStore.getState().layers.filter(({ id }) => ids.includes(id)));
  const rasters = rows.flatMap(({ outcome }) => (outcome.state === 'onMap' && outcome.bounds ? [outcome.bounds] : []));
  const all = features ? [features, ...rasters] : rasters;
  if (all.length === 0) return null;
  const edge = (side: number, outermost: (...values: number[]) => number) => outermost(...all.map((bounds) => bounds[side]));
  return [edge(0, Math.min), edge(1, Math.min), edge(2, Math.max), edge(3, Math.max)];
}

const canTryAgain = ({ layer, outcome }: LayerRow) =>
  ['file', 'raster'].includes(layer.source.kind) && (outcome.state === 'missingFile' || outcome.state === 'leftOut');

export const useGisProjectStore = create<GisProjectState>((set, get) => {
  async function placeRows(waiting: LayerRow[]): Promise<void> {
    set({ isPlacing: true });
    const data = projectData(get().files, waiting.map(({ layer }) => layer.source));
    const place = async ({ id, layer }: LayerRow) => {
      const outcome = await placeLayer(layer, data);
      set((s) => ({ rows: s.rows.map((row) => (row.id === id ? { ...row, outcome } : row)) }));
    };
    const inTurn = async (rows: LayerRow[]) => {
      for (const row of rows) await place(row);
    };
    const bottomFirst = [...waiting].reverse();
    const ofKind = (...kinds: string[]) => bottomFirst.filter(({ layer }) => kinds.includes(layer.source.kind));
    await Promise.all([
      ...ofKind('leftOut', 'wfs', 'arcgisFeatures', 'sceneLayer').map(place),
      // tile layers stack in the order they are added
      inTurn(ofKind('tiles', 'raster')),
      // two imports at once can take the same duckdb table name
      inTurn(ofKind('file')),
    ]);
    const drawnOrder = layerIds(get().rows).reverse();
    useAgentLayerStore.getState().orderLayers(drawnOrder);
    useOgcLayerStore.getState().orderLayers(drawnOrder);
    set({ isPlacing: false });
  }

  async function placeMap(mapIndex: number): Promise<void> {
    const map = get().project?.maps[mapIndex];
    if (!map) return;
    const rows: LayerRow[] = map.layers.map((layer) => ({
      id: randomUuid(),
      layer,
      outcome: { state: 'waiting' },
    }));
    set({ mapIndex, rows, isReportOpen: true, isPlacing: true });
    try {
      if (map.scene) await openScene(map.scene);
    } catch (failure) {
      set({ isPlacing: false });
      throw failure;
    }
    await placeRows(rows);
    if (map.scene?.camera) return;
    const view = (await savedView(map)) ?? drawnBounds(get().rows);
    if (view) flyToBounds(view);
  }

  return {
    project: null,
    mapIndex: 0,
    files: [],
    rows: [],
    isPlacing: false,
    isReportOpen: false,
    open: async (project, files) => {
      set({ project, files });
      await placeMap(0);
    },
    chooseMap: async (mapIndex) => {
      for (const id of layerIds(get().rows)) {
        useAgentLayerStore.getState().removeLayer(id);
        useOgcLayerStore.getState().removeLayer(id);
        useTiles3dLayerStore.getState().removeLayer(id);
      }
      await placeMap(mapIndex);
    },
    addFiles: async (files) => {
      const added = await withZipContents(files);
      set((s) => ({ files: [...added, ...s.files] }));
      await placeRows(get().rows.filter(canTryAgain));
      const view = drawnBounds(get().rows);
      if (view) flyToBounds(view);
    },
    closeReport: () => set({ isReportOpen: false }),
  };
});
