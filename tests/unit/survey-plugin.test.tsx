import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as turf from '@turf/turf';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { coordinatesFromLonLat, coordinatesToLonLat } from '../../src/overlay/projicio';
import { initSync } from '../../src/overlay/wasm/projicio_wasm';
import { PluginPanel } from '../../src/plugins/PluginHost';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { featuresToGeoJSON, useDrawStore } from '../../src/store/draw';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Element.prototype.scrollIntoView = vi.fn();

const MINNESOTA_CENTRAL_FEET = 'EPSG:26850';

// BLM, Specifications for Descriptions of Land, chapter III
const DEED = [
  { direction: 'South 00° 16\' 00" West', distance: '450.78' },
  { direction: 'South 89° 54\' 41" West', distance: '1325.26' },
  { direction: 'North 00° 12\' 00" East', distance: '823.02' },
  { direction: 'South 78° 48\' 00" East', distance: '462.00' },
  { radius: '419.43', 'central angle': '42° 57\' 00"', arc: '314.42' },
  { direction: 'South 35° 51\' 00" East', distance: '327.16' },
  { direction: 'North 70° 20\' 02" East', distance: '447.26' },
];

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function pick(label: string, option: string) {
  fireEvent.click(screen.getByRole('textbox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

function typeDeed() {
  pick('Deed unit', 'US survey foot');
  type('Projected CRS', MINNESOTA_CENTRAL_FEET);
  type('Start easting', '2624666');
  type('Start northing', '656166');
  for (const [index, course] of DEED.entries()) {
    if (index > 0) fireEvent.click(screen.getByRole('button', { name: 'Add course' }));
    if ('radius' in course) pick(`Course ${index + 1} type`, 'Tangent curve');
    for (const [field, value] of Object.entries(course)) {
      type(`Course ${index + 1} ${field}`, value);
    }
  }
}

const layer = (id: string) => useAgentLayerStore.getState().layers.find((l) => l.id === id);
const report = () => screen.findByTestId('survey-report');

let unmount: () => void;

beforeAll(() => {
  const wasmPath = join(process.cwd(), 'src/overlay/wasm/projicio_wasm_bg.wasm');
  initSync({ module: readFileSync(wasmPath) });
});

beforeEach(() => {
  cleanup();
  useAgentLayerStore.setState({ layers: [], markers: [], generation: 0 });
  useAppStore.setState({ layers: [] });
  useDrawStore.setState({ features: [] });
  ({ unmount } = render(
    <MantineProvider env="test">
      <PluginPanel pluginId="survey" onClose={() => {}} />
    </MantineProvider>,
  ));
});

describe('the survey plugin', () => {
  it('plots a deed with a curve, reports its closure and adds it as a polygon', async () => {
    typeDeed();
    expect(await report()).toHaveTextContent('17.642 acres');
    expect(await report()).toHaveTextContent('0.004 US ft S 38°43\'57" W');
    expect(await report()).toHaveTextContent('1:1,143,525');

    const gap = layer('survey-closing-gap')?.geojson.features[0].geometry as GeoJSON.LineString;
    const line = layer('survey-deed')?.geojson.features[0].geometry as GeoJSON.LineString;
    expect(gap.coordinates).toEqual([line.coordinates.at(-1), line.coordinates[0]]);

    fireEvent.click(screen.getByRole('button', { name: 'Add to map' }));
    const drawn = featuresToGeoJSON(useDrawStore.getState().features);
    expect(drawn.features).toHaveLength(1);
    expect(drawn.features[0].geometry.type).toBe('Polygon');
    expect(drawn.features[0].properties).toEqual({ acres: '17.642', closure_ratio: '1:1143525' });
    // turf measures on a sphere, within half a percent of the grid area
    const acres = turf.area(drawn) / 4046.8564224;
    expect(Math.abs(acres / 17.642 - 1)).toBeLessThan(0.005);
    const [longitude, latitude] = line.coordinates[0];
    expect(longitude).toBeCloseTo(-94.25, 4);
    expect(latitude).toBeCloseTo(45.9, 1);
  });

  it('needs a unit, a CRS and a start before it plots', async () => {
    type('Course 1 direction', 'N 45 E');
    type('Course 1 distance', '100');
    expect(screen.getByText('Pick the unit the deed is written in.')).toBeInTheDocument();
    pick('Deed unit', 'Metre');
    expect(screen.getByText('Enter a projected CRS.')).toBeInTheDocument();
    type('Projected CRS', 'EPSG:32615');
    expect(screen.getByText(/easting and northing of the start/)).toBeInTheDocument();
    type('Start easting', '500000');
    type('Start northing', '5000000');
    expect(await report()).toHaveTextContent('100.000 m N 45°00\'00" E');
  });

  it('takes the deed off the map while a course is wrong and says which', async () => {
    typeDeed();
    await report();
    type('Course 5 arc', '341.42');
    expect(await screen.findByText(/course 5: the arc is 341.42/)).toBeInTheDocument();
    await waitFor(() => expect(layer('survey-deed')).toBeUndefined());
    expect(screen.queryByTestId('survey-report')).toBeNull();
    type('Course 5 arc', '314.42');
    await report();
    expect(layer('survey-deed')).toBeDefined();
  });

  it('closes an adjusted deed and drops the closing gap', async () => {
    typeDeed();
    type('Course 1 distance', '460.78');
    await waitFor(async () => expect(await report()).toHaveTextContent('10.00'));
    pick('Adjust', 'Compass rule');
    await waitFor(() => expect(layer('survey-closing-gap')).toBeUndefined());
    const line = layer('survey-deed')?.geojson.features[0].geometry as GeoJSON.LineString;
    const [first, last] = [line.coordinates[0], line.coordinates.at(-1) as GeoJSON.Position];
    expect(last[0]).toBeCloseTo(first[0], 10);
    expect(last[1]).toBeCloseTo(first[1], 10);
    fireEvent.click(screen.getByRole('button', { name: 'Add to map' }));
    expect(useDrawStore.getState().features[0].coords).toHaveLength(line.coordinates.length - 1);
  });

  it('gives the crossing courses in place of the area and adds no polygon', async () => {
    typeDeed();
    await report();
    type('Course 6 direction', 'South 35° 51\' 00" West');
    type('Course 6 distance', '827.16');
    await waitFor(async () =>
      expect(await report()).toHaveTextContent('No area: course 2 and course 6 cross or overlap'),
    );
    const shown = await report();
    expect(shown).not.toHaveTextContent('acres');
    expect(shown).not.toHaveTextContent('m²');
    expect(shown).toHaveTextContent(/Misclosure\d+\.\d{3} US ft/);
    expect(shown).toHaveTextContent(/Closure ratio1:\d/);
    expect(shown).toHaveTextContent('Perimeter4649.89 US ft');
    expect(layer('survey-deed')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Add to map' })).toBeDisabled();

    type('Course 6 direction', 'South 35° 51\' 00" East');
    type('Course 6 distance', '327.16');
    await waitFor(async () => expect(await report()).toHaveTextContent('17.642 acres'));
    expect(screen.getByRole('button', { name: 'Add to map' })).toBeEnabled();
  });

  it('takes the start point from a click on the map', async () => {
    type('Projected CRS', MINNESOTA_CENTRAL_FEET);
    fireEvent.click(screen.getByRole('button', { name: 'Pick on map' }));
    act(() => {
      window.dispatchEvent(
        new CustomEvent('viewtopia:map:click', { detail: { lng: -94.25, lat: 45.9 } }),
      );
    });
    await waitFor(() => expect(screen.getByLabelText('Start easting')).not.toHaveValue(''));
    const typed = (label: string) => Number(screen.getByLabelText<HTMLInputElement>(label).value);
    const start = new Float64Array([typed('Start easting'), typed('Start northing')]);
    const [longitude, latitude] = await coordinatesToLonLat(MINNESOTA_CENTRAL_FEET, start);
    expect(longitude).toBeCloseTo(-94.25, 8);
    expect(latitude).toBeCloseTo(45.9, 8);
    expect(screen.getByRole('button', { name: 'Pick on map' })).toBeInTheDocument();
  });

  it('takes its layers off the map when it closes', async () => {
    typeDeed();
    await report();
    await waitFor(() => expect(layer('survey-deed')).toBeDefined());
    unmount();
    expect(useAgentLayerStore.getState().layers).toEqual([]);
    expect(useAppStore.getState().layers).toEqual([]);
  });
});

describe('coordinatesFromLonLat', () => {
  it('projects to the easting and northing of the CRS', async () => {
    // Krueger series of sixth order, as in overlay-georeference.test.ts
    const flat = await coordinatesFromLonLat('EPSG:32630', new Float64Array([-0.1278, 51.5074]));
    expect(flat[0]).toBeCloseTo(699316.234, 2);
    expect(flat[1]).toBeCloseTo(5710163.758, 2);
  });
});
