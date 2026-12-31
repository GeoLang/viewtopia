import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

interface TerrainWithGround {
  availability: object;
  ground: number;
}

// the terrain tiles come over the network
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  sampleTerrainMostDetailed: async ({ ground }: TerrainWithGround, places: import('cesium').Cartographic[]) => {
    for (const place of places) place.height = ground;
    return places;
  },
}));

import { Cartographic, DataSourceCollection, EntityCollection, Event, type Cartesian3, type Viewer } from 'cesium';
import { useAgentLayersCesium } from '../../src/hooks/useAgentLayersCesium';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';

const terrain = (ground: number): TerrainWithGround => ({ availability: {}, ground });

const viewer = {
  isDestroyed: () => false,
  flyTo: async () => true,
  terrainProvider: terrain(40),
  dataSources: new DataSourceCollection(),
  entities: new EntityCollection(),
  imageryLayers: { contains: () => false },
  camera: { changed: new Event(), moveEnd: new Event(), positionCartographic: { height: 1000 }, flyTo: () => undefined },
  scene: { terrainProviderChanged: new Event() },
};

const lineLayer = (id: string, style: AgentLayer['style']): AgentLayer => ({
  id,
  name: id,
  color: '#ff0000',
  style,
  geojson: {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { depth: 3 }, geometry: { type: 'LineString', coordinates: [[4, 52], [6, 52]] } }],
  },
});

const sewerSource = () => viewer.dataSources.getByName('agent-layer-sewers')[0];
const sewerHeight = () => {
  const [entity] = sewerSource().entities.values;
  const [start] = entity.polyline!.positions!.getValue() as Cartesian3[];
  return Number(Cartographic.fromCartesian(start).height.toFixed(3));
};

it('keeps lines below new terrain after another layer was added', async () => {
  const { addLayer } = useAgentLayerStore.getState();
  addLayer(lineLayer('sewers', { lineHeights: { from: 'depth', field: 'depth' } }));
  renderHook(() => useAgentLayersCesium({ current: viewer as unknown as Viewer }));
  await waitFor(() => expect(viewer.dataSources.length).toBe(1));
  expect(sewerHeight()).toBe(37);
  const drawnFirst = sewerSource();

  act(() => addLayer(lineLayer('roads', {})));
  await waitFor(() => expect(viewer.dataSources.length).toBe(2));
  expect(sewerSource()).toBe(drawnFirst);

  viewer.terrainProvider = terrain(100);
  viewer.scene.terrainProviderChanged.raiseEvent();
  await waitFor(() => expect(sewerHeight()).toBe(97));
});
