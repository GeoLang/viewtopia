import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applySymbology, buildGraduated } from '../../src/features/symbology/symbology';
import { useLiveStore } from '../../src/live/liveStore';
import { cornersOfBbox } from '../../src/overlay/georeference';
import { useAgentLayerStore, type AgentLayer, type AgentRasterLayer } from '../../src/store/agentLayers';
import { changeLayers, useLayerHistoryStore } from '../../src/store/layerHistory';
import { layerOrder, moveLayer, useLayerOrderStore } from '../../src/store/layerOrder';
import { useOgcLayerStore } from '../../src/store/ogcLayers';

const towns = (id: string): AgentLayer => ({
  id,
  name: id,
  color: '#ff0000',
  geojson: {
    type: 'FeatureCollection',
    features: [1, 2, 3].map((rent) => ({
      type: 'Feature',
      properties: { rent },
      geometry: { type: 'Point', coordinates: [7.4 + rent / 100, 43.7] },
    })),
  },
});

const plan: AgentRasterLayer = {
  id: 'plan',
  name: 'plan',
  url: 'data:image/png;base64,AAA',
  attachmentId: 'attachment-1',
  corners: cornersOfBbox([7, 43, 8, 44]),
  visible: true,
  opacity: 1,
};

const agent = () => useAgentLayerStore.getState();
const feature = (id: string) => agent().layers.find((layer) => layer.id === id);
const { undo, redo } = useLayerHistoryStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
  useLiveStore.setState({ documentId: null });
  useLayerOrderStore.setState({ ids: [] });
  useOgcLayerStore.setState({ layers: [{ id: 'photo', name: 'photo', type: 'wms', url: 'https://maps.example/wms' }] });
  useAgentLayerStore.setState({ layers: [towns('a'), towns('b'), towns('c')], rasterLayers: [plan], missingOverlays: [] });
  useLayerHistoryStore.getState().clear();
});

describe('undo of layer changes', () => {
  it('brings a removed layer back with its style, place and features', () => {
    const symbology = buildGraduated(towns('b'), 'rent');
    if (!symbology) throw new Error('expected classes');
    const styled = applySymbology(towns('b'), symbology);
    useAgentLayerStore.setState({ layers: [towns('a'), styled, towns('c')] });

    changeLayers(() => agent().removeLayer('b'));
    agent().addLayer(towns('later'), false);
    undo();
    expect(feature('b')).toEqual(styled);
    expect(layerOrder()).toEqual(['photo', 'plan', 'a', 'b', 'c', 'later']);

    redo();
    expect(feature('b')).toBeUndefined();
    undo();
    expect(feature('b')).toEqual(styled);
  });

  it('brings a removed image back without the attachment that saving deleted', () => {
    changeLayers(() => agent().removeRasterLayer('plan'));
    undo();
    expect(agent().rasterLayers).toEqual([{ ...plan, attachmentId: undefined }]);
  });

  it('takes back a move and a style in turn', () => {
    changeLayers(() => moveLayer('photo', 4));
    changeLayers(() => agent().setSymbology('a', buildGraduated(towns('a'), 'rent')));
    changeLayers(() => agent().removeLayer('a'));
    undo();
    expect(feature('a')?.symbology?.kind).toBe('graduated');
    undo();
    expect(feature('a')).toMatchObject({ geojson: towns('a').geojson, symbology: undefined });
    expect(layerOrder()).toEqual(['plan', 'a', 'b', 'c', 'photo']);
    undo();
    expect(layerOrder()).toEqual(['photo', 'plan', 'a', 'b', 'c']);
    for (let step = 0; step < 3; step += 1) redo();
    expect(layerOrder()).toEqual(['plan', 'b', 'c', 'photo']);
  });

  it('counts one drag of a slider as one change', () => {
    for (const opacity of [0.5, 0.6, 0.7]) changeLayers(() => agent().setLayerOpacity('a', opacity));
    vi.advanceTimersByTime(5000);
    changeLayers(() => agent().setLayerOpacity('a', 0.9));
    undo();
    expect(feature('a')?.style?.opacity).toBe(0.7);
    undo();
    expect(feature('a')?.style).toBeUndefined();
  });

  it('leaves alone a style that was replaced since', () => {
    changeLayers(() => agent().setLayerColor('a', '#00ff00'));
    agent().setLayerColor('a', '#0000ff');
    undo();
    expect(feature('a')?.color).toBe('#0000ff');
    expect(useLayerHistoryStore.getState().undoSteps).toEqual([]);
  });

  it('keeps no step while a live map is open, which has its own undo', () => {
    useLiveStore.setState({ documentId: 'doc-1' });
    changeLayers(() => agent().removeLayer('a'));
    expect(feature('a')).toBeUndefined();
    expect(useLayerHistoryStore.getState().undoSteps).toEqual([]);
  });
});
