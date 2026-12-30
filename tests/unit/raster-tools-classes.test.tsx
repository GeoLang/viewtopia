import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { accuracyRows } from '../../src/features/rasterTools/ClassSummaries';
import { LayerClassField } from '../../src/features/rasterTools/LayerClassField';
import type { LayerColumn } from '../../src/features/rasterTools/layerShapes';
import type { AccuracyReport, RasterOp } from '../../src/features/rasterTools/rasterOps';
import { ResultSummary } from '../../src/features/rasterTools/ResultSummary';
import { firstProblem, sentSettings } from '../../src/features/rasterTools/settings';
import { drawFeatureResult } from '../../src/features/rasterTools/showOnMap';
import { LegendPanel } from '../../src/features/symbology/LegendPanel';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useDrawStore, type DrawnFeature } from '../../src/store/draw';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import served from './fixtures/raster-ops.json';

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

const op = (kind: string) => served.ops.find((of) => of.kind === kind) as unknown as RasterOp;
const LAND_COVER = op('land_cover');
const POINT: GeoJSON.Point = { type: 'Point', coordinates: [7.6, 46.6] };
const LINE: GeoJSON.LineString = { type: 'LineString', coordinates: [[7.6, 46.6], [7.7, 46.7]] };

function feature(geometry: GeoJSON.Geometry, properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature {
  return { type: 'Feature', geometry, properties };
}

const SURVEYED = {
  id: 'surveyed',
  name: 'surveyed.geojson',
  geojson: {
    type: 'FeatureCollection' as const,
    features: [
      feature(POINT, { cover: 'forest' }),
      feature(POINT, { cover: 12 }),
      feature(POINT, { cover: null }),
      feature(LINE, { cover: 'road' }),
    ],
  },
};

const drawn = (id: string): DrawnFeature => ({
  id,
  type: 'Polygon',
  coords: [[7.6, 46.6], [7.7, 46.6], [7.7, 46.7]],
  color: '#fff',
  lineWidth: 1,
});

const show = (element: React.ReactElement) => render(<MantineProvider env="test">{element}</MantineProvider>);

beforeEach(() => {
  useAgentLayerStore.setState({ layers: [SURVEYED] });
  useDrawStore.setState({ features: [] });
  useOgcLayerStore.setState({ layers: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sends the places that have a class, as text, and no lines', () => {
  const picked: LayerColumn = { layerId: 'surveyed', column: 'cover' };
  expect(sentSettings(LAND_COVER, { examples: picked })).toEqual({
    examples: [
      { class: 'forest', geometry: POINT },
      { class: '12', geometry: POINT },
    ],
  });
  expect(firstProblem(LAND_COVER, { examples: picked })).toBeNull();
  expect(firstProblem(LAND_COVER, { examples: { ...picked, column: null } })).toBe('Pick the column with the class.');
});

it('names the shapes of a layer that are left out', () => {
  show(
    <LayerClassField
      setting={LAND_COVER.properties.examples}
      isRequired
      value={{ layerId: 'surveyed', column: 'cover' }}
      onChange={() => {}}
    />,
  );
  expect(screen.getByText('forest 1, 12 1')).toBeInTheDocument();
  expect(
    screen.getByText('Left out of 4 shapes: 1 without a class, 1 that are neither points nor areas.'),
  ).toBeInTheDocument();
});

it('gives each drawn shape a class', async () => {
  useDrawStore.setState({ features: [drawn('a'), drawn('b')] });
  const picked: LayerColumn = { layerId: 'draw:features', column: 'class' };
  show(<LayerClassField setting={LAND_COVER.properties.examples} isRequired value={picked} onChange={() => {}} />);
  expect(firstProblem(LAND_COVER, { examples: picked })).toBe('Give a class to at least 2 places.');
  for (const [index, name] of ['forest', 'water'].entries()) {
    const field = screen.getByRole('combobox', { name: `Class of place ${index + 1}` });
    await act(async () => fireEvent.change(field, { target: { value: name } }));
  }
  const { examples } = sentSettings(LAND_COVER, { examples: picked }) as { examples: { class: string }[] };
  expect(examples.map((of) => of.class)).toEqual(['forest', 'water']);
});

const ACCURACY: AccuracyReport = {
  kind: 'accuracy',
  right_share: 0.6875,
  kappa: 0.4366,
  cells: 160,
  places: 3,
  classes: [
    { name: 'forest', checked: 100, mapped: 60, precision: 1, recall: 0.6 },
    { name: 'rock', checked: 0, mapped: 10, precision: 0, recall: null },
  ],
  table: [
    [60, 40],
    [0, 0],
  ],
  notes: ['80 cells of the check places were examples the map was made from.'],
};

it('shows how good a class map is and what the numbers leave out', () => {
  show(<ResultSummary summary={ACCURACY} />);
  expect(screen.getByTestId('accuracy-overall')).toHaveTextContent('Right on 68.8 % of 160 cells in 3 places, kappa 0.437');
  expect(screen.getByText(ACCURACY.notes[0])).toBeInTheDocument();
  expect(screen.getByTestId('raster-tools-summary')).toHaveTextContent('forest100.0 %60.0 %rock0.0 %–');
  expect(screen.getByTestId('raster-tools-error-table')).toHaveTextContent('forestrockforest6040rock00');
  expect(accuracyRows(ACCURACY).slice(1, 4)).toEqual([
    ['forest', 60, 40, 0.6],
    ['rock', 0, 0, ''],
    ['Precision', 1, 0, ''],
  ]);
});

it('shows the classes of a raster in the legend, with the colours of its tiles', async () => {
  const areas = [
    { value: 1, name: 'forest', square_metres: 100, color: '#3cf28a' },
    { value: 2, name: 'water', square_metres: 50, color: '#8a3cf2' },
  ];
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return Response.json({ summary: { kind: 'classes', areas, other_square_metres: 0 } });
  });
  useAgentLayerStore.setState({ layers: [] });
  useOgcLayerStore.getState().addXyzLayer('Land cover', '/tiles/v1/assets/map/imagery/{z}/{x}/{y}.png?tile_key=key');
  useOgcLayerStore.getState().addXyzLayer('Streets', 'https://tiles.example/{z}/{x}/{y}.png');
  show(<LegendPanel />);
  expect(await screen.findByText('water')).toBeInTheDocument();
  expect(screen.getAllByTestId('legend-swatch').map((swatch) => swatch.style.background)).toEqual([
    'rgb(60, 242, 138)',
    'rgb(138, 60, 242)',
  ]);
  expect(asked).toEqual(['/tiles/v1/assets/map/imagery/tilejson.json?tile_key=key']);
});

it('colours objects by their class', async () => {
  const objects = {
    type: 'FeatureCollection',
    features: [feature(POINT, { class: 'roof' }), feature(POINT, { class: 'grass' })],
  };
  vi.stubGlobal('fetch', async () => Response.json(objects));
  await drawFeatureResult(
    { id: 'result', name: 'Objects', asset_type: 'geojson', tile_key: 'key', job_id: 'job' },
    { kind: 'objects', count: 2, areas: [], training: null },
  );
  const layer = useAgentLayerStore.getState().layers.at(-1);
  expect(layer?.symbology).toMatchObject({ kind: 'categorized', field: 'class' });
});
