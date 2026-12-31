import { useMemo } from 'react';
import { create } from 'zustand';
import {
  useAgentLayerStore,
  type AgentLayer,
  type AgentRasterLayer,
  type ImageOverlayEntry,
} from './agentLayers';
import { useAppStore, type LayerItem } from './app';
import { useOgcLayerStore, type OGCLayer } from './ogcLayers';
import { useTiles3dLayerStore, type Tiles3dLayer } from './tiles3dLayers';

interface LayerOrderState {
  // the bottom layer is first
  ids: string[];
}

export const useLayerOrderStore = create<LayerOrderState>(() => ({ ids: [] }));

interface LayerLists {
  listed: LayerItem[];
  features: AgentLayer[];
  images: AgentRasterLayer[];
  missingImages: ImageOverlayEntry[];
  services: OGCLayer[];
  models: Tiles3dLayer[];
}

function bottomToTop(ids: string[], lists: LayerLists): string[] {
  const { listed, features, images, missingImages, services, models } = lists;
  const inDrawingStores = new Set([...features, ...images, ...services, ...models].map(({ id }) => id));
  const listedOnly = listed.filter(({ id }) => !inDrawingStores.has(id));
  const idsOf = (layers: { id: string }[]) => layers.map(({ id }) => id);

  const pictures = new Set([
    ...idsOf(listedOnly.filter(({ type }) => type === 'raster')),
    // the features of a wfs service are a layer of their own
    ...idsOf(services.filter(({ type }) => type !== 'wfs')),
    ...idsOf(images),
    ...idsOf(missingImages),
  ]);
  const others = [...idsOf(listedOnly.filter(({ type }) => type !== 'raster')), ...idsOf(features)];

  const placed = ids.filter((id) => pictures.has(id) || others.includes(id));
  const isNew = (id: string) => !placed.includes(id);
  const aboveTopPicture = Math.max(-1, ...placed.map((id, place) => (pictures.has(id) ? place : -1))) + 1;
  return [
    ...placed.slice(0, aboveTopPicture),
    ...[...pictures].filter(isNew),
    ...placed.slice(aboveTopPicture),
    ...others.filter(isNew),
  ];
}

export function layerOrder(): string[] {
  const { layers: features, rasterLayers: images, missingOverlays: missingImages } = useAgentLayerStore.getState();
  return bottomToTop(useLayerOrderStore.getState().ids, {
    listed: useAppStore.getState().layers,
    features,
    images,
    missingImages,
    services: useOgcLayerStore.getState().layers,
    models: useTiles3dLayerStore.getState().layers,
  });
}

export function useLayerOrder(): string[] {
  const ids = useLayerOrderStore((s) => s.ids);
  const listed = useAppStore((s) => s.layers);
  const features = useAgentLayerStore((s) => s.layers);
  const images = useAgentLayerStore((s) => s.rasterLayers);
  const missingImages = useAgentLayerStore((s) => s.missingOverlays);
  const services = useOgcLayerStore((s) => s.layers);
  const models = useTiles3dLayerStore((s) => s.layers);
  const order = JSON.stringify(bottomToTop(ids, { listed, features, images, missingImages, services, models }));
  // leaflet draws every layer again for a new array
  return useMemo(() => JSON.parse(order) as string[], [order]);
}

export function stackLayers(ids: string[]): void {
  const current = layerOrder();
  const moved = ids.filter((id) => current.includes(id));
  let next = 0;
  // the other layers stay where they are
  useLayerOrderStore.setState({ ids: current.map((id) => (ids.includes(id) ? moved[next++] : id)) });
}

export function moveLayer(id: string, place: number): void {
  const others = layerOrder().filter((other) => other !== id);
  stackLayers([...others.slice(0, place), id, ...others.slice(place)]);
}
