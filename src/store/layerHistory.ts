import { create } from 'zustand';
import { withDrawnFeatures } from '../features/symbology/symbology';
import { isLiveDocumentActive } from '../live/liveStore';
import { useAgentLayerStore, type AgentLayer, type AgentRasterLayer } from './agentLayers';
import { useAppStore, type LayerItem } from './app';
import { layerOrder, useLayerOrderStore } from './layerOrder';
import { useOgcLayerStore, type OGCLayer } from './ogcLayers';
import { isLocalFileLayer, useTiles3dLayerStore, type Tiles3dLayer } from './tiles3dLayers';

interface LayersOnMap {
  listed: LayerItem[];
  features: AgentLayer[];
  images: AgentRasterLayer[];
  services: OGCLayer[];
  models: Tiles3dLayer[];
  order: string[];
}

interface LayerReversal {
  // the layer and the fields it changes
  key: string;
  isPossible: () => boolean;
  run: () => void;
}

interface HistoryStep {
  reversals: LayerReversal[];
  before: LayersOnMap;
  after: LayersOnMap;
  time: number;
}

interface LayerHistoryState {
  undoSteps: HistoryStep[];
  redoSteps: HistoryStep[];
  undo: () => void;
  redo: () => void;
  clear: () => void;
}

function layersOnMap(): LayersOnMap {
  const { layers: features, rasterLayers: images } = useAgentLayerStore.getState();
  return {
    listed: useAppStore.getState().layers,
    features,
    images,
    services: useOgcLayerStore.getState().layers,
    models: useTiles3dLayerStore.getState().layers,
    order: layerOrder(),
  };
}

const FEATURE_FIELDS = ['geojson', 'sourceGeojson'];

function listReversals<Layer extends { id: string; liveFeed?: unknown }>(
  before: Layer[],
  after: Layer[],
  read: () => Layer[],
  write: (layers: Layer[]) => void,
): LayerReversal[] {
  const find = (layers: Layer[], id: string) => layers.find((layer) => layer.id === id);

  const removed = before
    .filter(({ id }) => !find(after, id))
    .map((layer) => ({
      key: `${layer.id} removed`,
      isPossible: () => !find(read(), layer.id),
      run: () => write([...read(), layer]),
    }));

  const added = after
    .filter(({ id }) => !find(before, id))
    .map(({ id }) => ({
      key: `${id} added`,
      isPossible: () => find(read(), id) !== undefined,
      run: () => write(read().filter((layer) => layer.id !== id)),
    }));

  const changed = after.flatMap((layer) => {
    const earlier = find(before, layer.id);
    if (!earlier || earlier === layer) return [];
    const fields = ([...new Set([...Object.keys(earlier), ...Object.keys(layer)])] as (keyof Layer)[]).filter(
      // the feed changes the features of its layer between two changes by the user
      (field) => earlier[field] !== layer[field] && !(layer.liveFeed && FEATURE_FIELDS.includes(String(field))),
    );
    const earlierFields = Object.fromEntries(fields.map((field) => [field, earlier[field]]));
    return {
      key: `${layer.id} ${fields.join()}`,
      isPossible: () => {
        const current = find(read(), layer.id);
        return current !== undefined && fields.every((field) => current[field] === layer[field]);
      },
      run: () => write(read().map((current) => (current.id === layer.id ? { ...current, ...earlierFields } : current))),
    };
  });

  return [...removed, ...added, ...changed];
}

function stepBetween(before: LayersOnMap, after: LayersOnMap): HistoryStep {
  const reversals = [
    ...listReversals(
      before.listed,
      after.listed,
      () => useAppStore.getState().layers,
      (layers) => useAppStore.setState({ layers }),
    ),
    ...listReversals(
      before.features,
      after.features,
      () => useAgentLayerStore.getState().layers,
      (layers) =>
        useAgentLayerStore.setState({ layers: layers.map((layer) => (layer.liveFeed ? withDrawnFeatures(layer) : layer)) }),
    ),
    ...listReversals(
      // saving a project map without an image deletes its attachment, so this one is uploaded again
      before.images.map((image) => (after.images.some(({ id }) => id === image.id) ? image : { ...image, attachmentId: undefined })),
      after.images,
      () => useAgentLayerStore.getState().rasterLayers,
      (rasterLayers) => useAgentLayerStore.setState({ rasterLayers }),
    ),
    ...listReversals(
      before.services,
      after.services,
      () => useOgcLayerStore.getState().layers,
      (layers) => useOgcLayerStore.setState({ layers }),
    ),
    ...listReversals(
      // a removed layer of a local file has released its tiles
      before.models.filter((model) => !isLocalFileLayer(model) || after.models.some(({ id }) => id === model.id)),
      after.models,
      () => useTiles3dLayerStore.getState().layers,
      (layers) => useTiles3dLayerStore.setState({ layers }),
    ),
  ];
  return { reversals, before, after, time: Date.now() };
}

const sameIds = (left: string[], right: string[]) => left.join() === right.join();

function isReordered({ before, after }: HistoryStep): boolean {
  const current = layerOrder();
  const onMap = (ids: string[]) => ids.filter((id) => current.includes(id));
  return !sameIds(onMap(before.order), onMap(after.order));
}

function isEmpty(step: HistoryStep): boolean {
  return step.reversals.length === 0 && sameIds(step.before.order, step.after.order);
}

function isPossible(step: HistoryStep): boolean {
  if (step.reversals.length === 0) return isReordered(step);
  return step.reversals.every((reversal) => reversal.isPossible());
}

// returns the step that puts the change back
function takeBack({ reversals, before, after }: HistoryStep): HistoryStep {
  const current = layersOnMap();
  for (const reversal of reversals) reversal.run();
  if (!sameIds(before.order, after.order)) useLayerOrderStore.setState({ ids: before.order });
  return stepBetween(current, layersOnMap());
}

function takeBackLast(steps: HistoryStep[]): { remaining: HistoryStep[]; reverse: HistoryStep[] } {
  // a step whose layers have changed since is dropped
  const place = steps.map(isPossible).lastIndexOf(true);
  if (place === -1) return { remaining: [], reverse: [] };
  return { remaining: steps.slice(0, place), reverse: [takeBack(steps[place])] };
}

const MAXIMUM_STEPS = 50;

export const useLayerHistoryStore = create<LayerHistoryState>((set, get) => ({
  undoSteps: [],
  redoSteps: [],
  undo: () => {
    const { remaining, reverse } = takeBackLast(get().undoSteps);
    set((s) => ({ undoSteps: remaining, redoSteps: [...s.redoSteps, ...reverse] }));
  },
  redo: () => {
    const { remaining, reverse } = takeBackLast(get().redoSteps);
    set((s) => ({ redoSteps: remaining, undoSteps: [...s.undoSteps, ...reverse] }));
  },
  clear: () => set({ undoSteps: [], redoSteps: [] }),
}));

// a dragged slider sends a change for every value it passes
const ONE_CHANGE_MS = 1000;

function continuesStep(previous: HistoryStep | undefined, next: HistoryStep): previous is HistoryStep {
  if (!previous || next.time - previous.time > ONE_CHANGE_MS) return false;
  const keys = ({ reversals }: HistoryStep) => reversals.map(({ key }) => key).join('\n');
  if (next.reversals.length === 0 || keys(previous) !== keys(next)) return false;
  const { order: endOrder, ...end } = previous.after;
  const { order: startOrder, ...start } = next.before;
  const lists = Object.keys(end) as (keyof typeof end)[];
  return sameIds(endOrder, startOrder) && lists.every((list) => end[list] === start[list]);
}

export function changeLayers(change: () => void): void {
  // a live map has its own undo
  if (isLiveDocumentActive()) {
    change();
    return;
  }
  const before = layersOnMap();
  change();
  const step = stepBetween(before, layersOnMap());
  if (isEmpty(step)) return;
  useLayerHistoryStore.setState(({ undoSteps }) => {
    const previous = undoSteps.at(-1);
    const isContinued = continuesStep(previous, step);
    return {
      undoSteps: isContinued
        ? [...undoSteps.slice(0, -1), stepBetween(previous.before, step.after)]
        : [...undoSteps, step].slice(-MAXIMUM_STEPS),
      redoSteps: [],
    };
  });
}
