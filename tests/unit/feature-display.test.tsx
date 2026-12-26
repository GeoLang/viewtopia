import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { buildGraduated } from '../../src/features/symbology/symbology';
import { FeatureDisplayEditor } from '../../src/features/featureDisplay/FeatureDisplayEditor';
import { featureLabels } from '../../src/features/featureDisplay/featureLabels';
import { applyProject, parseProject, serializeProject } from '../../src/features/project/projectFile';
import { useGeoJsonSources } from '../../src/lib/geojsonSources';
import { labelsWithRoom } from '../../src/lib/markerLayout';
import { type AgentLayer, useAgentLayerStore } from '../../src/store/agentLayers';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const SITES = [
  { name: 'King West', rent: 30 },
  { name: 'Leslieville', rent: 40 },
  { name: 'Junction', rent: 90 },
];

const sites = (): AgentLayer => ({
  id: 'sites',
  name: 'Sites',
  geojson: {
    type: 'FeatureCollection',
    features: SITES.map((properties, index) => ({
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: [index, 43] },
    })),
  },
});

const store = () => useAgentLayerStore.getState();
const layer = () => store().layers[0];
const shownNames = () => layer().geojson.features.map((f) => f.properties?.name);
const underForty = [{ field: 'rent', op: '<=' as const, value: '40' }];

beforeEach(() => {
  store().clear();
  store().addLayer(sites());
});

describe('filtering a layer', () => {
  it('leaves the matching features for every tool, and gives the rest back when cleared', () => {
    store().setFeatureDisplay('sites', { filter: underForty });
    expect(shownNames()).toEqual(['King West', 'Leslieville']);
    const { result } = renderHook(() => useGeoJsonSources());
    expect(result.current[0].geojson.features).toHaveLength(2);

    act(() => store().setFeatureDisplay('sites', { filter: [] }));
    expect(shownNames()).toEqual(['King West', 'Leslieville', 'Junction']);
    expect(layer().sourceGeojson).toBeUndefined();
  });

  it('needs every condition to match, and ignores one with no value typed yet', () => {
    store().setFeatureDisplay('sites', {
      filter: [
        ...underForty,
        { field: 'name', op: '!=', value: 'King West' },
        { field: 'name', op: '==', value: '' },
      ],
    });
    expect(shownNames()).toEqual(['Leslieville']);
  });

  it('keeps the colour of a feature when the filter hides others', () => {
    store().setSymbology('sites', buildGraduated(layer(), 'rent'));
    const colourOf = (name: string) =>
      layer().geojson.features.find((f) => f.properties?.name === name)?.properties?.['marker-color'];
    const before = colourOf('Leslieville');
    expect(before).toBeDefined();
    store().setFeatureDisplay('sites', { filter: underForty });
    expect(colourOf('Leslieville')).toBe(before);
    store().setSymbology('sites', null);
    expect(shownNames()).toEqual(['King West', 'Leslieville']);
  });

  it('filters features written to the layer later', () => {
    store().setFeatureDisplay('sites', { filter: underForty });
    const complete = layer().sourceGeojson!;
    store().setLayerFeatures('sites', {
      ...complete,
      features: complete.features.map((f) => ({ ...f, properties: { ...f.properties, rent: 90 - f.properties!.rent } })),
    });
    expect(shownNames()).toEqual(['Junction']);
    expect(layer().sourceGeojson?.features).toHaveLength(3);
  });

  it('survives a project save and load, even when nothing matches', () => {
    const display = {
      filter: [{ field: 'rent', op: '>' as const, value: '1000' }],
      labelField: 'name',
      clickFields: ['rent'],
    };
    store().setFeatureDisplay('sites', display);
    const saved = JSON.stringify(serializeProject('sites'));
    store().clear();
    vi.useFakeTimers();
    try {
      applyProject(parseProject(saved));
      vi.advanceTimersByTime(4200);
    } finally {
      vi.useRealTimers();
    }
    expect(layer()).toMatchObject(display);
    expect(shownNames()).toEqual([]);
    store().setFeatureDisplay('sites', { filter: undefined });
    expect(shownNames()).toHaveLength(3);
    expect(layer().labelField).toBe('name');
  });
});

describe('labelling a layer', () => {
  it('writes one text per shown feature and none for an empty value', () => {
    const [first, second, third] = sites().geojson.features;
    store().setLayerFeatures('sites', {
      type: 'FeatureCollection',
      features: [first, { ...second, properties: { rent: 40, name: null } }, third],
    });
    store().setFeatureDisplay('sites', { labelField: 'name', filter: underForty });
    expect(featureLabels(layer()).map(({ text, position }) => [text, position])).toEqual([
      ['King West', [0, 43]],
    ]);
  });

  it('puts the text of a polygon inside it, centred', () => {
    const square: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]],
    };
    store().setLayerFeatures('sites', {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { name: 'Park' }, geometry: square }],
    });
    store().setFeatureDisplay('sites', { labelField: 'name' });
    const [label] = featureLabels(layer());
    expect(label.gap).toBeNull();
    expect(label.position[0]).toBeCloseTo(1);
    expect(label.position[1]).toBeCloseTo(1);
  });

  it('hides a text that would cover an earlier one or is off the map', () => {
    const points = [{ x: 50, y: 50 }, { x: 60, y: 52 }, { x: 50, y: 90 }, { x: 500, y: 50 }];
    const labels = points.map(() => ({ width: 40, gap: null }));
    expect(labelsWithRoom(points, labels, { width: 200, height: 100 })).toEqual([true, false, true, false]);
  });
});

function LiveEditor() {
  const [current] = useAgentLayerStore((s) => s.layers);
  return <FeatureDisplayEditor layer={current} />;
}

describe('FeatureDisplayEditor', () => {
  it('filters as the user types and says how many features are left', async () => {
    render(<MantineProvider><LiveEditor /></MantineProvider>);
    fireEvent.click(screen.getByText('Add condition'));
    expect(shownNames()).toHaveLength(3);
    fireEvent.change(screen.getByLabelText('Filter value'), { target: { value: 'Junction' } });
    expect(shownNames()).toEqual(['Junction']);
    await waitFor(() =>
      expect(screen.getByTestId('layer-filter-count').textContent).toBe('1 of 3 features'),
    );
    fireEvent.click(screen.getByLabelText('Remove condition'));
    expect(layer().filter).toBeUndefined();
    expect(shownNames()).toHaveLength(3);
  });
});
