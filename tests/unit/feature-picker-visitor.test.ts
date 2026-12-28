import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import type * as maplibregl from 'maplibre-gl';
import { useFeaturePickerMapLibre } from '../../src/hooks/useFeaturePickerMapLibre';
import { useLiveStore } from '../../src/live/liveStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useFeaturePickerStore } from '../../src/store/featurePicker';
import { useMeasureStore } from '../../src/store/measure';

const ROAD = { layer: { id: 'road_primary' }, properties: { class: 'primary' } };
const PARCEL = { layer: { id: 'ogc-layer-parcels-fill' }, properties: { parcel: '12' } };

function mapWithFeaturesUnderCursor(features: unknown[]) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const map = {
    on: (type: string, handler: (event: unknown) => void) => {
      handlers[type] = handler;
    },
    off: vi.fn(),
    queryRenderedFeatures: () => features,
  };
  renderHook(() =>
    useFeaturePickerMapLibre({ current: map as unknown as maplibregl.Map }),
  );
  return { click: () => handlers.click({ point: { x: 10, y: 10 }, lngLat: { wrap: () => ({ lng: 7.5, lat: 46.5 }) } }) };
}

const pickedIds = () => useFeaturePickerStore.getState().selected?.map((row) => row.id) ?? null;

describe('feature picking on a view link', () => {
  beforeEach(() => {
    useLiveStore.setState({ documentId: 'doc-1', role: 'view' });
    useFeaturePickerStore.setState({ enabled: true, selected: null });
  });

  afterEach(() => {
    cleanup();
    useLiveStore.setState({ documentId: null, role: 'edit' });
    useMeasureStore.setState({ mode: null });
    useAppStore.setState({ activePanel: null });
  });

  it('shows the attributes of a shared layer over the basemap', () => {
    mapWithFeaturesUnderCursor([ROAD, PARCEL]).click();
    expect(pickedIds()).toEqual(['parcel']);
  });

  it('shows the columns chosen for a layer, in the chosen order, and never its label', () => {
    const properties = { owner: 'Ada', rent: 40, city: 'Toronto' };
    useAgentLayerStore.getState().addLayer({
      id: 'sites',
      name: 'Sites',
      geojson: {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [1, 2] } }],
      },
      clickFields: ['city', 'rent'],
    });
    const label = { layer: { id: 'agent-label-sites' }, source: 'agent-label-sites', properties: { text: '40' } };
    const site = { layer: { id: 'agent-layer-sites-circle' }, source: 'agent-layer-sites', properties };
    mapWithFeaturesUnderCursor([label, site]).click();
    expect(pickedIds()).toEqual(['city', 'rent']);
    useAgentLayerStore.getState().clear();
  });

  it('ignores a click on the basemap', () => {
    mapWithFeaturesUnderCursor([ROAD]).click();
    expect(pickedIds()).toBeNull();
    expect(useAppStore.getState().activePanel).toBeNull();
  });

  it('still inspects the basemap for an editor', () => {
    useLiveStore.setState({ role: 'edit' });
    mapWithFeaturesUnderCursor([ROAD]).click();
    expect(pickedIds()).toEqual(['class']);
  });

  it('leaves a click to the measure tool while it is armed', () => {
    useAppStore.setState({ activePanel: 'measure' });
    useMeasureStore.setState({ mode: 'distance' });
    mapWithFeaturesUnderCursor([PARCEL]).click();
    expect(pickedIds()).toBeNull();
    expect(useAppStore.getState().activePanel).toBe('measure');
  });
});
