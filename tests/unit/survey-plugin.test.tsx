import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as turf from '@turf/turf';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { coordinatesFromLonLat, coordinatesToLonLat, readDescription } from '../../src/overlay/projicio';
import { initSync } from '../../src/overlay/wasm/projicio_wasm';
import { PluginPanel } from '../../src/plugins/PluginHost';
import { useAuthStore } from '../../src/features/auth/store';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { featuresToGeoJSON, useDrawStore } from '../../src/store/draw';
import { blankCourse, type Deed, GRID_DISTANCES, plotDeed } from '../../src/plugins/survey/deed';
import {
  fetchSavedParcels,
  openParcel,
  saveParcel,
  updateParcel,
} from '../../src/plugins/survey/savedParcels';
import { attachDataset } from '../../src/projects/api';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { wkbHexToGeojson } from '../../src/lib/wkb';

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

const DESCRIPTION = readFileSync(join(process.cwd(), 'tests/fixtures/blm_deed_with_a_curve.txt'), 'utf8');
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

async function pick(label: string, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

async function typeDeed() {
  await pick('Deed unit', 'US survey foot');
  type('Projected CRS', MINNESOTA_CENTRAL_FEET);
  type('Start easting', '2624666');
  type('Start northing', '656166');
  for (const [index, course] of DEED.entries()) {
    if (index > 0) fireEvent.click(screen.getByRole('button', { name: 'Add course' }));
    if ('radius' in course) await pick(`Course ${index + 1} type`, 'Tangent curve');
    for (const [field, value] of Object.entries(course)) {
      type(`Course ${index + 1} ${field}`, value);
    }
  }
}

const layer = (id: string) => useAgentLayerStore.getState().layers.find((l) => l.id.startsWith(id));
const report = async () => {
  await waitFor(() => expect(layer('survey-deed')).toBeDefined());
  return screen.findByTestId('survey-report');
};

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
    await typeDeed();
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
    await pick('Deed unit', 'Metre');
    expect(screen.getByText('Enter a projected CRS.')).toBeInTheDocument();
    type('Projected CRS', 'EPSG:32615');
    expect(screen.getByText(/easting and northing of the start/)).toBeInTheDocument();
    type('Start easting', '500000');
    type('Start northing', '5000000');
    expect(await report()).toHaveTextContent('100.000 m N 45°00\'00" E');
  });

  it('takes the deed off the map while a course is wrong and says which', async () => {
    await typeDeed();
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
    await typeDeed();
    type('Course 1 distance', '460.78');
    await waitFor(async () => expect(await report()).toHaveTextContent('10.00'));
    await pick('Adjust', 'Compass rule');
    await waitFor(() => expect(layer('survey-closing-gap')).toBeUndefined());
    const line = layer('survey-deed')?.geojson.features[0].geometry as GeoJSON.LineString;
    const [first, last] = [line.coordinates[0], line.coordinates.at(-1) as GeoJSON.Position];
    expect(last[0]).toBeCloseTo(first[0], 10);
    expect(last[1]).toBeCloseTo(first[1], 10);
    fireEvent.click(screen.getByRole('button', { name: 'Add to map' }));
    expect(useDrawStore.getState().features[0].coords).toHaveLength(line.coordinates.length - 1);
  });

  it('gives the crossing courses in place of the area and adds no polygon', async () => {
    await typeDeed();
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

  it('leaves the deed of another member of a live map alone', async () => {
    await typeDeed();
    await waitFor(() => expect(layer('survey-deed')).toBeDefined());
    const theirs = useAgentLayerStore.getState().layers;
    unmount();
    useAgentLayerStore.setState({ layers: theirs });

    ({ unmount } = render(
      <MantineProvider env="test">
        <PluginPanel pluginId="survey" onClose={() => {}} />
      </MantineProvider>,
    ));
    await typeDeed();
    await waitFor(() => expect(useAgentLayerStore.getState().layers).toHaveLength(theirs.length * 2));

    unmount();
    expect(useAgentLayerStore.getState().layers).toEqual(theirs);
  });

  it('takes its layers off the map when it closes', async () => {
    await typeDeed();
    await report();
    await waitFor(() => expect(layer('survey-deed')).toBeDefined());
    unmount();
    expect(useAgentLayerStore.getState().layers).toEqual([]);
    expect(useAppStore.getState().layers).toEqual([]);
  });
});

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const fieldValue = (label: string) => screen.getByLabelText<HTMLInputElement>(label).value;
const deedLine = () => {
  const geometry = layer('survey-deed')?.geojson.features[0].geometry;
  if (geometry?.type !== 'LineString') throw new Error('the deed is not on the map');
  return geometry.coordinates;
};

describe('ground distances', () => {
  it('scale the plotted line and leave the numbers of the deed', async () => {
    await typeDeed();
    await report();
    await waitFor(() => expect(layer('survey-deed')).toBeDefined());
    const onGrid = deedLine();
    fireEvent.click(screen.getByLabelText('Ground distances'));
    expect(screen.getByText('Enter the height above sea level.')).toBeInTheDocument();
    await pick('Factor from', 'Project factor');
    type('Project factor', '0.999');
    await waitFor(async () => expect(await report()).toHaveTextContent('0.9990000 on course 1'));
    expect(await report()).toHaveTextContent('17.642 acres');
    expect(await report()).toHaveTextContent('Perimeter4149.89 US ft');
    await waitFor(() => expect(deedLine()).not.toEqual(onGrid));
    const length = (line: GeoJSON.Position[]) => turf.length(turf.lineString(line));
    expect(length(deedLine()) / length(onGrid)).toBeCloseTo(0.999, 6);
  });

  it('take the factor from the heights and the CRS', async () => {
    await typeDeed();
    fireEvent.click(screen.getByLabelText('Ground distances'));
    type('Above sea level', '1000');
    type('Geoid height', '-90');
    expect(screen.getByText('Pick the unit of the heights.')).toBeInTheDocument();
    await pick('Height unit', 'US survey foot');
    // 910 feet over a mean radius of 20.92 million
    await waitFor(async () => expect(await report()).toHaveTextContent('Elevation factor0.99995'));
    expect(await report()).toHaveTextContent(/Convergence-?0\.0000/);
  });
});

describe('a legal description', () => {
  beforeEach(() => click('Legal description'));
  const paste = async (text: string) => {
    type('Paste description', text);
    click('Read description');
    await waitFor(() => expect(fieldValue('Course 1 direction')).not.toBe(''));
  };
  const typeSettings = async () => {
    await pick('Deed unit', 'US survey foot');
    type('Projected CRS', MINNESOTA_CENTRAL_FEET);
    type('Start easting', '2624666');
    type('Start northing', '656166');
  };

  it('fills the table, plots, and lists the clauses that are not courses', async () => {
    await typeSettings();
    await paste(DESCRIPTION);
    expect(await report()).toHaveTextContent('17.642 acres');
    expect(fieldValue('Course 1 direction')).toBe('S 0°16\'00" W');
    expect(fieldValue('Course 1 distance')).toBe('450.78');
    expect(fieldValue('Course 5 arc')).toBe('314.42');
    expect(screen.queryByLabelText('Course 8 distance')).toBeNull();
    const passedOver = screen.getByTestId('survey-passed-over');
    expect(passedOver).toHaveTextContent('COMMENCING at the corner of sections 15');
    expect(passedOver).toHaveTextContent('point of beginning: THENCE');
    expect(passedOver).toHaveTextContent('a distance of 867.90 feet');
    expect(passedOver).toHaveTextContent('BASIS OF BEARINGS');
  });

  it('marks a clause it did not read, and does not plot until it is filled in', async () => {
    await typeSettings();
    await paste(DESCRIPTION.replace('North 70° 20\' 02" East, a distance of 447.26 feet', 'along the fence'));
    expect(screen.getByTestId('course-7-clause')).toHaveTextContent('Not read: it has no direction');
    expect(screen.getByTestId('course-7-clause')).toHaveTextContent('along the fence to a 1/2 inch');
    expect(screen.getByText(/Fill in course 7 or remove it/)).toBeInTheDocument();
    expect(screen.queryByTestId('survey-report')).toBeNull();
    type('Course 7 direction', 'N 70°20\'02" E');
    type('Course 7 distance', '447.26');
    expect(await report()).toHaveTextContent('17.642 acres');
    expect(screen.getByTestId('course-7-clause')).not.toHaveTextContent('Not read');
  });

  it('marks a new curve without a radius or a turn after another curve', async () => {
    const clauses = await readDescription(
      'Beginning at a pipe; thence along a curve to the left with a radius of 50 feet and an arc of 20 feet; ' +
        'thence along a curve to the right with an arc of 30 feet; ' +
        'thence along a curve with a radius of 60 feet and an arc of 30 feet; ' +
        'thence continuing along said curve, an arc distance of 10 feet',
      'us-survey-foot',
    );
    expect(clauses.map(({ reading }) => reading)).toEqual([
      'introduction',
      'course',
      'unread',
      'unread',
      'unread',
    ]);
  });

  it('is copied from the table with its closure', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await typeDeed();
    await report();
    click('Copy description');
    await screen.findByRole('button', { name: 'Copied' });
    const [text] = writeText.mock.calls[0] as unknown as [string];
    expect(text).toContain('THENCE South 00°16\'00" West, a distance of 450.78 feet;');
    expect(text).toContain('containing 17.64 acres.');
    expect(text).toContain('one part in 1,143,525.');
  });

  it('can be written for a drawn polygon', async () => {
    await typeSettings();
    const corners = new Float64Array([2624666, 656166, 2624766, 656166, 2624766, 656366]);
    const flat = await coordinatesToLonLat(MINNESOTA_CENTRAL_FEET, corners);
    const coords: [number, number][] = [0, 2, 4].map((at) => [flat[at], flat[at + 1]]);
    act(() =>
      useDrawStore.setState({
        features: [{ id: 'drawn', type: 'Polygon', coords, color: '#000000', lineWidth: 2 }],
      }),
    );
    click('Take drawn polygon');
    await waitFor(() => expect(fieldValue('Course 2 distance')).toBe('200.00'));
    expect(fieldValue('Course 1 distance')).toBe('100.00');
    expect(fieldValue('Course 2 direction')).toMatch(/^[NS] 0°00'00" [EW]$/);
    expect(await report()).toHaveTextContent('10000.0 square US ft');
  });
});

describe('the intersect row', () => {
  // Ghilani and Wolf, problem 11.13
  const typeLoci = async (distance: string) => {
    click('Intersect');
    await pick('Deed unit', 'US survey foot');
    type('Projected CRS', MINNESOTA_CENTRAL_FEET);
    type('Intersect 1 easting', '1248.16');
    type('Intersect 1 northing', '3133.35');
    type('Intersect 1 direction', '98-25-00');
    await pick('Intersect 2 by', 'Distance');
    type('Intersect 2 easting', '1509.15');
    type('Intersect 2 northing', '1101.89');
    type('Intersect 2 distance', distance);
    click('Find crossings');
  };

  it('finds both points and starts the deed at the one picked', async () => {
    await typeLoci('2657.45');
    const points = await screen.findAllByTestId('survey-intersection');
    expect(points).toHaveLength(2);
    expect(points[1]).toHaveTextContent('3560.560, 2791.197');
    fireEvent.click(screen.getAllByRole('button', { name: 'Start here' })[1]);
    expect(Number(fieldValue('Start easting'))).toBeCloseTo(3560.56, 2);
    expect(Number(fieldValue('Start northing'))).toBeCloseTo(2791.197, 2);
  });

  it('says when the two do not meet', async () => {
    await typeLoci('100');
    expect(await screen.findByText('They do not meet.')).toBeInTheDocument();
  });
});

const PROJECT_ID = 'project-1';

interface StoredFeature {
  id: string;
  geometryHex: string;
  properties: Record<string, unknown>;
  nativeHex: string;
  nativeSrid: number;
}

interface StoredDataset {
  id: string;
  name: string;
  geometry_type: string;
  project_id: string | null;
  created_by: string;
  fields: { name: string; field_type: string }[];
  branches: { id: string; name: string }[];
  features: StoredFeature[];
  commits: { id: string; featureIds: string[] }[];
}

interface CommitOperation {
  type: 'insert' | 'update' | 'delete';
  feature_id: string;
  geometry_wkb_hex: string;
  properties: Record<string, unknown>;
  native_geometry_wkb_hex: string;
  native_srid: number;
}

function applyCommit(dataset: StoredDataset, operations: CommitOperation[]): string {
  for (const operation of operations) {
    const at = dataset.features.findIndex(({ id }) => id === operation.feature_id);
    if ((operation.type === 'insert') !== (at === -1)) {
      throw new Error(`${operation.type} of feature ${operation.feature_id}`);
    }
    if (at !== -1) dataset.features.splice(at, 1);
    if (operation.type === 'delete') continue;
    dataset.features.push({
      id: operation.feature_id,
      geometryHex: operation.geometry_wkb_hex,
      properties: operation.properties,
      nativeHex: operation.native_geometry_wkb_hex,
      nativeSrid: operation.native_srid,
    });
  }
  const id = `${dataset.id}-commit-${dataset.commits.length + 1}`;
  dataset.commits.push({ id, featureIds: operations.map(({ feature_id }) => feature_id) });
  return id;
}

const bytesOf = (hex: string) => [...Buffer.from(hex, 'hex')];

function tokenOf(user: string): string {
  return `header.${btoa(JSON.stringify({ sub: user }))}.signature`;
}

function signIn(user: string) {
  act(() => useAuthStore.setState({ token: tokenOf(user) }));
}

function serveInMemoryPtolemy() {
  const datasets: StoredDataset[] = [];
  const failures = { nextWriteTo: null as string | null, attachRefusedFor: null as string | null };
  const answer = (json: unknown, status = 200) => new Response(JSON.stringify(json), { status });
  const respond = async (url: string, init?: RequestInit): Promise<Response> => {
    const { pathname, searchParams } = new URL(url, 'http://viewer');
    const path = pathname.replace('/api/v1', '');
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if (body && failures.nextWriteTo && path.endsWith(`/${failures.nextWriteTo}`)) {
      failures.nextWriteTo = null;
      return answer('the write failed', 500);
    }
    if (path === '/datasets' && body) {
      const token = new Headers(init?.headers).get('Authorization')?.replace('Bearer ', '');
      const created_by = token ? JSON.parse(atob(token.split('.')[1])).sub : body.created_by;
      const isUsed = datasets.some(
        (dataset) => dataset.name === body.name && dataset.created_by === created_by,
      );
      if (isUsed) return answer('name is used', 409);
      const id = `dataset-${datasets.length + 1}`;
      const dataset = { ...body, id, created_by, project_id: null, fields: [], branches: [], features: [], commits: [] };
      datasets.push(dataset);
      return answer(dataset, 201);
    }
    if (path === '/datasets') return answer(datasets);
    const [, collection, id, resource, featureId] = path.split('/');
    if (collection === 'datasets') {
      const dataset = datasets.find((candidate) => candidate.id === id);
      if (!dataset) return answer('no such dataset', 404);
      if (resource === 'schema') dataset.fields = body.fields;
      if (resource === 'project') {
        if (failures.attachRefusedFor === id) return answer('not the dataset admin', 403);
        dataset.project_id = body.project_id;
      }
      if (resource === 'branches' && body) {
        dataset.branches.push({ id: `${id}-main`, name: body.name });
        return answer(dataset.branches[0], 201);
      }
      return answer(resource === 'branches' ? dataset.branches : { dataset_id: id, ...body });
    }
    const datasetOf = (branchId: string) =>
      datasets.find(({ branches }) => branches.some((branch) => branch.id === branchId));
    if (path === '/commits') {
      const written = body.branches as {
        branch_id: string;
        expected_head: string | null;
        operations: CommitOperation[];
      }[];
      const isStale = written.some(
        ({ branch_id, expected_head }) =>
          (datasetOf(branch_id)?.commits.at(-1)?.id ?? null) !== expected_head,
      );
      if (isStale) return answer({ error: 'a newer commit' }, 409);
      return answer(
        written.map(({ branch_id, operations }) => ({
          id: applyCommit(datasetOf(branch_id)!, operations),
        })),
        201,
      );
    }
    if (collection === 'diff') {
      const { commits } = datasets.find((candidate) => candidate.commits.some((c) => c.id === id))!;
      const [from, to] = [id, resource].map((head) => commits.findIndex((c) => c.id === head));
      const featureIds = commits.slice(from + 1, to + 1).flatMap((commit) => commit.featureIds);
      return answer({
        operations: featureIds.map((feature_id) => ({ Update: { feature_id } })),
      });
    }
    const dataset = datasetOf(id);
    if (collection !== 'branches' || !dataset) return answer('no such branch', 404);
    if (!resource) return answer({ id, head: dataset.commits.at(-1)?.id ?? null });
    const listed = dataset.features.map((feature) => ({
      id: feature.id,
      geometry_wkb: bytesOf(feature.geometryHex),
      properties: feature.properties,
    }));
    if (featureId === 'count') return answer({ count: listed.length });
    if (featureId === 'bbox') {
      expect(Number(searchParams.get('min_x'))).toBeLessThan(Number(searchParams.get('max_x')));
      return answer(listed.reverse());
    }
    const feature = dataset.features.find((candidate) => candidate.id === featureId);
    if (featureId && path.endsWith(featureId)) {
      if (!feature) return answer('no such feature', 404);
      return answer({
        feature_id: featureId,
        geometry_wkb_hex: feature.geometryHex,
        properties: feature.properties,
      });
    }
    if (featureId) {
      return answer({
        feature_id: featureId,
        native_geometry_wkb_hex: feature?.nativeHex ?? null,
        native_srid: feature?.nativeSrid ?? null,
      });
    }
    return answer({ features: listed, next_cursor: null });
  };
  vi.stubGlobal('fetch', vi.fn(respond));
  const named = (name: string) => datasets.find((dataset) => dataset.name === name)!;
  return { datasets, named, failures };
}

function openProject(role: 'owner' | 'viewer') {
  const project = {
    id: PROJECT_ID,
    workspaceId: 'workspace-1',
    name: 'Sherburne',
    createdAt: '',
    updatedAt: '',
    createdBy: 'surveyor',
    role,
  };
  act(() => useProjectsStore.setState({ items: [project], activeProjectId: PROJECT_ID }));
}

const TRIANGLE: Deed = {
  crs: 'EPSG:32630',
  unit: 'metre',
  varaMetres: '',
  easting: '500000',
  northing: '5700000',
  azimuthsFrom: 'north',
  packedAngles: false,
  rotation: '',
  ground: GRID_DISTANCES,
  adjustment: 'none',
  courses: [
    { ...blankCourse(), direction: '0', distance: '100' },
    { ...blankCourse(), direction: '120', distance: '100' },
    { ...blankCourse(), direction: '240', distance: '100' },
  ],
};

describe('saved parcels', () => {
  afterEach(() => {
    act(() => useAuthStore.setState({ token: null }));
    act(() => useProjectsStore.setState({ items: [], activeProjectId: null }));
    vi.unstubAllGlobals();
  });

  it('are saved in the open project with their measurements and open as the same deed', async () => {
    const ptolemy = serveInMemoryPtolemy();
    openProject('owner');
    click('Saved parcels');
    await typeDeed();
    type('Rotate bearings right', '0°12\'34.5"');
    fireEvent.click(screen.getByLabelText('Ground distances'));
    await pick('Factor from', 'Project factor');
    type('Project factor', '0.99991');
    await waitFor(async () => expect(await report()).toHaveTextContent('0.9999100 on course 1'));
    type('Parcel name', 'Lot 4');
    await waitFor(() => expect(deedLine()).toHaveLength(93));
    const saved = deedLine();
    click('Save parcel');
    expect(await screen.findByTestId('survey-saved')).toHaveTextContent('Saved in Sherburne');

    const parcels = ptolemy.named(`Survey parcels ${PROJECT_ID}`);
    const lines = ptolemy.named(`Survey parcel lines ${PROJECT_ID}`);
    for (const dataset of [parcels, lines]) expect(dataset.project_id).toBe(PROJECT_ID);
    expect(lines.fields).toContainEqual({ name: 'Radius', field_type: 'float', required: false });
    expect(parcels.features).toHaveLength(1);
    expect(parcels.features[0].properties).toMatchObject({
      name: 'Lot 4',
      course_count: 7,
      unit: 'us-survey-foot',
      crs: MINNESOTA_CENTRAL_FEET,
    });
    expect(lines.features.map(({ nativeSrid }) => nativeSrid)).toEqual(Array(7).fill(26850));
    expect(lines.features[0].properties).toMatchObject({
      Radius: null,
      ArcLength: null,
      Radius2: null,
      is_ground: 1,
      scale: 0.99991,
      course: 1,
      parcel_id: parcels.features[0].id,
    });
    expect(lines.features[0].properties.Distance).toBeCloseTo(450.78, 9);
    expect(lines.features[0].properties.Direction).toBeCloseTo(180.266667, 6);
    expect(lines.features[0].properties.rotation).toBeCloseTo(0.2095833, 6);
    expect(lines.features[4].properties).toMatchObject({ Distance: null });
    expect(lines.features[4].properties.Radius).toBeCloseTo(419.43, 9);
    expect(lines.features[4].properties.ArcLength).toBeCloseTo(314.4127, 4);

    fireEvent.change(screen.getByLabelText('Course 1 distance'), { target: { value: '1' } });
    await pick('Saved parcel', 'Lot 4');
    click('Open deed');
    await waitFor(() => expect(fieldValue('Course 1 distance')).toBe('450.78'));
    expect(fieldValue('Course 1 direction')).toBe(DEED[0].direction);
    expect(fieldValue('Course 5 radius')).toBe('419.43');
    expect(fieldValue('Course 5 central angle')).toBe(DEED[4]['central angle']);
    expect(fieldValue('Course 5 arc')).toBe('314.42');
    expect(fieldValue('Project factor')).toBe('0.99991');
    const start = wkbHexToGeojson(lines.features[0].nativeHex) as GeoJSON.LineString;
    expect([Number(fieldValue('Start easting')), Number(fieldValue('Start northing'))]).toEqual(
      start.coordinates[0],
    );
    await waitFor(() => expect(deedLine()).toEqual(saved));

    click('Save parcel');
    expect(
      await screen.findByText('the project has a parcel named "Lot 4" already'),
    ).toBeInTheDocument();
    expect(parcels.features).toHaveLength(1);
    expect(ptolemy.datasets).toHaveLength(2);
  });

  it('need a project, and an editor in it', async () => {
    expect(screen.getByText(/Open a project to save parcels/)).toBeInTheDocument();
    serveInMemoryPtolemy();
    openProject('viewer');
    click('Saved parcels');
    await typeDeed();
    await report();
    type('Parcel name', 'Lot 4');
    expect(screen.getByRole('button', { name: 'Save parcel' })).toBeDisabled();
  });

  it('have native coordinates equal bit for bit and a negative radius to the left', async () => {
    const ptolemy = serveInMemoryPtolemy();
    const line = (direction: string, distance: string) => ({
      ...blankCourse(),
      direction,
      distance,
    });
    const deed: Deed = {
      crs: 'EPSG:26992',
      unit: 'foot',
      varaMetres: '',
      easting: '800000.1234567',
      northing: '200000.7654321',
      azimuthsFrom: 'north',
      packedAngles: false,
      rotation: '',
      ground: GRID_DISTANCES,
      adjustment: 'none',
      courses: [
        line('90', '100'),
        line('0', '100'),
        line('270', '100'),
        { ...blankCourse(), type: 'curve', turn: 'left', direction: '180', radius: '80', chord: '100' },
      ],
    };
    const plotted = await plotDeed(deed);
    await saveParcel(PROJECT_ID, 'Bay', plotted);
    const lines = ptolemy.named(`Survey parcel lines ${PROJECT_ID}`).features;
    expect(lines[3].properties.Radius).toBeCloseTo(-80 * 0.3048, 9);
    expect(lines[3].properties.Radius).toBeLessThan(0);

    const nativeOf = ({ nativeHex }: StoredFeature) =>
      wkbHexToGeojson(nativeHex) as GeoJSON.LineString;
    const positions = lines.flatMap((feature, index) =>
      nativeOf(feature).coordinates.slice(index === 0 ? 0 : 1),
    );
    expect(positions).toEqual(plotted.traverse.drawnLine);
    expect(positions[0]).toEqual([800000.1234567, 200000.7654321]);

    const [parcel] = await fetchSavedParcels(PROJECT_ID);
    const opened = await plotDeed((await openParcel(PROJECT_ID, parcel)).deed);
    expect(opened.traverse.drawnLine[0]).toEqual(plotted.traverse.drawnLine[0]);
    opened.traverse.drawnLine.forEach(([easting, northing], index) => {
      expect(easting).toBeCloseTo(plotted.traverse.drawnLine[index][0], 8);
      expect(northing).toBeCloseTo(plotted.traverse.drawnLine[index][1], 8);
    });

    lines.pop();
    await expect(openParcel(PROJECT_ID, parcel)).rejects.toThrow('4 courses and 3 saved lines');
  });

  it('open with every setting and course as it was typed', async () => {
    serveInMemoryPtolemy();
    const course = blankCourse();
    const deed: Deed = {
      crs: ' epsg:26850',
      unit: 'us-survey-foot',
      varaMetres: '0.8466670',
      easting: '2624666.10',
      northing: '656166',
      azimuthsFrom: 'south',
      packedAngles: true,
      rotation: '0.3016',
      ground: {
        distances: 'groundByHeights',
        projectFactor: '0.99995',
        heightAboveGeoid: '1000.0',
        geoidHeight: '-90',
        heightUnit: 'us-survey-foot',
      },
      adjustment: 'compass',
      courses: [
        { ...course, id: 'a', direction: '180.0000', distance: '100.00' },
        { ...course, id: 'b', direction: '270.0000', distance: '100' },
        { ...course, id: 'c', direction: '0.0000', distance: '100', clause: { text: 'THENCE North', unreadBecause: null } },
        {
          ...course,
          id: 'd',
          type: 'curve',
          direction: '90.0000',
          degreeOfCurve: '20.0000',
          degreeDefinition: 'chord',
          chord: '100.0',
        },
      ],
    };
    await saveParcel(PROJECT_ID, 'Typed', await plotDeed(deed));
    const [parcel] = await fetchSavedParcels(PROJECT_ID);
    const opened = await openParcel(PROJECT_ID, parcel);
    const lineIds = opened.lines.map(({ id }) => id);
    expect(opened.deed).toEqual({
      ...deed,
      courses: deed.courses.map((row, index) => ({ ...row, id: lineIds[index] })),
    });
  });

  it('open from the saved lines when a line was changed in another program', async () => {
    const ptolemy = serveInMemoryPtolemy();
    await saveParcel(PROJECT_ID, 'Triangle', await plotDeed(TRIANGLE));
    const [line] = ptolemy.named(`Survey parcel lines ${PROJECT_ID}`).features;
    line.properties = { ...line.properties, Distance: 101 };
    const [parcel] = await fetchSavedParcels(PROJECT_ID);
    const { deed } = await openParcel(PROJECT_ID, parcel);
    expect(deed.courses.map(({ distance }) => Number(distance))).toEqual([101, 100, 100]);
  });

  describe('that are changed', () => {
    const withCourses = (deed: Deed, courses: Deed['courses']) => plotDeed({ ...deed, courses });

    async function openTriangle() {
      const ptolemy = serveInMemoryPtolemy();
      await saveParcel(PROJECT_ID, 'Triangle', await plotDeed(TRIANGLE));
      const parcels = ptolemy.named(`Survey parcels ${PROJECT_ID}`);
      const lines = ptolemy.named(`Survey parcel lines ${PROJECT_ID}`);
      parcels.features[0].properties.owner = 'Ada';
      const [parcel] = await fetchSavedParcels(PROJECT_ID);
      return { parcels, lines, parcel, opened: await openParcel(PROJECT_ID, parcel) };
    }

    it('replace the polygon and the lines and keep the parcel id', async () => {
      const { parcels, lines, parcel, opened } = await openTriangle();
      const [first, second, third] = opened.deed.courses;
      const plotted = await withCourses(opened.deed, [
        { ...first, distance: '200' },
        { ...blankCourse(), direction: '90', distance: '50' },
        { ...third, direction: '194', distance: '206' },
      ]);
      const saved = await updateParcel(opened, plotted);

      expect(parcels.features.map(({ id }) => id)).toEqual([parcel.id]);
      expect(parcels.features[0].properties).toMatchObject({ name: 'Triangle', owner: 'Ada' });
      expect(parcels.features[0].nativeSrid).toBe(32630);
      const nativeRing = wkbHexToGeojson(parcels.features[0].nativeHex) as GeoJSON.Polygon;
      expect(nativeRing.coordinates[0].slice(0, 4)).toEqual(plotted.traverse.drawnLine);
      const lineIds = lines.features.map(({ id }) => id);
      expect(lineIds).toEqual([first.id, plotted.deed.courses[1].id, third.id]);
      expect(lineIds).not.toContain(second.id);
      expect(lines.features.map(({ properties }) => properties.course)).toEqual([1, 2, 3]);
      const nativeLines = lines.features.map(
        ({ nativeHex }) => (wkbHexToGeojson(nativeHex) as GeoJSON.LineString).coordinates,
      );
      expect(nativeLines).toEqual([0, 1, 2].map((at) => plotted.traverse.drawnLine.slice(at, at + 2)));
      expect([parcels.commits.length, lines.commits.length]).toEqual([2, 2]);

      const [reopened] = await fetchSavedParcels(PROJECT_ID);
      expect((await openParcel(PROJECT_ID, reopened)).deed).toEqual(plotted.deed);
      await updateParcel(saved, await withCourses(plotted.deed, [first, second, third].map((row, index) => ({
        ...TRIANGLE.courses[index],
        id: index === 1 ? plotted.deed.courses[1].id : row.id,
      }))));
      expect(lines.features[0].properties.Distance).toBeCloseTo(100, 9);
    });

    it('are not saved over a change made after they were opened', async () => {
      const { parcels, lines, parcel, opened } = await openTriangle();
      const change = async (distance: string) =>
        withCourses(opened.deed, [
          { ...opened.deed.courses[0], distance },
          ...opened.deed.courses.slice(1),
        ]);
      const other = await openParcel(PROJECT_ID, parcel);
      await updateParcel(other, await change('90'));
      const stored = structuredClone([parcels.features, lines.features]);
      await expect(updateParcel(opened, await change('80'))).rejects.toThrow(
        '"Triangle" was changed after you opened it',
      );
      expect([parcels.features, lines.features]).toEqual(stored);
    });

    it('are saved after someone saved another parcel', async () => {
      const { lines, opened } = await openTriangle();
      await saveParcel(PROJECT_ID, 'Second', await plotDeed(TRIANGLE));
      const [first, ...rest] = opened.deed.courses;
      await updateParcel(opened, await withCourses(opened.deed, [{ ...first, distance: '95' }, ...rest]));
      const changed = lines.features.find(({ id }) => id === first.id);
      expect(changed?.properties.Distance).toBeCloseTo(95, 9);
    });

    it.each(['owner', 'viewer'] as const)('need edit rights in the project: %s', async (role) => {
      const { lines } = await openTriangle();
      openProject(role);
      click('Saved parcels');
      await screen.findByPlaceholderText('Pick a parcel');
      await pick('Saved parcel', 'Triangle');
      click('Open deed');
      await waitFor(() => expect(fieldValue('Course 1 distance')).toBe('100'));
      type('Course 1 distance', '95');
      await report();
      const button = screen.queryByRole('button', { name: 'Save changes to Triangle' });
      if (role === 'viewer') {
        expect(button).toBeNull();
        return;
      }
      await waitFor(() => expect(button).toBeEnabled());
      click('Save changes to Triangle');
      expect(await screen.findByTestId('survey-saved')).toHaveTextContent('Changes saved in Sherburne');
      expect(lines.features[0].properties.Distance).toBeCloseTo(95, 9);
      expect(fieldValue('Course 1 distance')).toBe('95');
    });
  });

  it('are written with their lines or not at all', async () => {
    const ptolemy = serveInMemoryPtolemy();
    const plotted = await plotDeed(TRIANGLE);
    ptolemy.failures.nextWriteTo = 'commits';
    await expect(saveParcel(PROJECT_ID, 'Triangle', plotted)).rejects.toThrow('500');
    expect(ptolemy.datasets.map(({ features }) => features)).toEqual([[], []]);

    await saveParcel(PROJECT_ID, 'Triangle', plotted);
    await saveParcel(PROJECT_ID, 'Second', plotted);
    expect(ptolemy.datasets.map(({ features }) => features.length)).toEqual([6, 2]);
    const writes = vi
      .mocked(fetch)
      .mock.calls.map(([url]) => String(url))
      .filter((url) => /\/commits?$/.test(url));
    expect(writes).toEqual(Array(3).fill('/api/v1/commits'));
  });

  it('are saved in two projects of the same user', async () => {
    serveInMemoryPtolemy();
    const plotted = await plotDeed(TRIANGLE);
    for (const projectId of [PROJECT_ID, 'project-2']) {
      await saveParcel(projectId, 'Triangle', plotted);
      const parcels = await fetchSavedParcels(projectId);
      expect(parcels.map(({ name }) => name)).toEqual(['Triangle']);
      expect((await openParcel(projectId, parcels[0])).deed.courses).toHaveLength(3);
    }
  });

  it.each(['schema', 'branches', 'project'])(
    'are saved after an earlier save failed at the %s of the new dataset',
    async (resource) => {
      const ptolemy = serveInMemoryPtolemy();
      signIn('surveyor');
      const plotted = await plotDeed(TRIANGLE);
      ptolemy.failures.nextWriteTo = resource;
      await expect(saveParcel(PROJECT_ID, 'Triangle', plotted)).rejects.toThrow('500');
      expect(ptolemy.datasets.map(({ project_id }) => project_id)).toEqual([null]);

      await saveParcel(PROJECT_ID, 'Triangle', plotted);
      expect(ptolemy.datasets).toHaveLength(2);
      for (const dataset of ptolemy.datasets) {
        expect(dataset.project_id).toBe(PROJECT_ID);
        expect(dataset.fields).not.toEqual([]);
        expect(dataset.branches).toHaveLength(1);
      }
      const [parcel] = await fetchSavedParcels(PROJECT_ID);
      expect((await openParcel(PROJECT_ID, parcel)).deed.courses).toHaveLength(3);
    },
  );

  it.each(['schema', 'branches'])(
    'are saved by another member after a dataset that failed at its %s was attached by hand',
    async (resource) => {
      const ptolemy = serveInMemoryPtolemy();
      const plotted = await plotDeed(TRIANGLE);
      signIn('first member');
      ptolemy.failures.nextWriteTo = resource;
      await expect(saveParcel(PROJECT_ID, 'Triangle', plotted)).rejects.toThrow('500');
      const [halfMade] = ptolemy.datasets;
      await attachDataset(halfMade.id, PROJECT_ID);

      signIn('second member');
      expect(await fetchSavedParcels(PROJECT_ID)).toEqual([]);
      ptolemy.failures.attachRefusedFor = halfMade.id;
      await saveParcel(PROJECT_ID, 'Triangle', plotted);
      expect(ptolemy.datasets).toHaveLength(2);
      expect(halfMade.fields).not.toEqual([]);
      const [parcel] = await fetchSavedParcels(PROJECT_ID);
      expect((await openParcel(PROJECT_ID, parcel)).deed.courses).toHaveLength(3);
    },
  );

  it('are not saved in a dataset of the same name that someone else made', async () => {
    const ptolemy = serveInMemoryPtolemy();
    const plotted = await plotDeed(TRIANGLE);
    signIn('someone else');
    ptolemy.failures.nextWriteTo = 'project';
    await expect(saveParcel(PROJECT_ID, 'Theirs', plotted)).rejects.toThrow('500');

    signIn('surveyor');
    await saveParcel(PROJECT_ID, 'Triangle', plotted);
    const [theirs, ...own] = ptolemy.datasets;
    expect(theirs).toMatchObject({ created_by: 'someone else', project_id: null, features: [] });
    expect(own.map(({ created_by }) => created_by)).toEqual(['surveyor', 'surveyor']);
  });

  it('are listed and opened from the datasets of two members', async () => {
    const ptolemy = serveInMemoryPtolemy();
    const plotted = await plotDeed(TRIANGLE);
    signIn('first member');
    await saveParcel(PROJECT_ID, 'First', plotted);
    const ofSecondMember = ptolemy.datasets.map((dataset) => ({
      ...dataset,
      id: `second-${dataset.id}`,
      created_by: 'second member',
      branches: [{ id: `second-${dataset.id}-main`, name: 'main' }],
      features: [],
      commits: [],
    }));
    ptolemy.datasets.unshift(...ofSecondMember);

    signIn('second member');
    await saveParcel(PROJECT_ID, 'Second', plotted);
    expect(ptolemy.datasets.map(({ features }) => features.length)).toEqual([3, 1, 3, 1]);
    const parcels = await fetchSavedParcels(PROJECT_ID);
    expect(parcels.map(({ name }) => name).sort()).toEqual(['First', 'Second']);
    for (const parcel of parcels) {
      expect((await openParcel(PROJECT_ID, parcel)).deed.courses).toHaveLength(3);
    }
  });

  it('are not shared again by a save after their dataset was detached', async () => {
    const ptolemy = serveInMemoryPtolemy();
    signIn('surveyor');
    const plotted = await plotDeed(TRIANGLE);
    await saveParcel(PROJECT_ID, 'Triangle', plotted);
    for (const dataset of ptolemy.datasets) dataset.project_id = null;
    await expect(saveParcel(PROJECT_ID, 'Second', plotted)).rejects.toThrow('was detached');
    expect(ptolemy.datasets.map(({ project_id }) => project_id)).toEqual([null, null]);
  });

  it('are not saved in a CRS without an EPSG code', async () => {
    serveInMemoryPtolemy();
    const plotted = await plotDeed({
      crs: 'ESRI:102100',
      unit: 'metre',
      varaMetres: '',
      easting: '0',
      northing: '0',
      azimuthsFrom: 'north',
      packedAngles: false,
      rotation: '',
      ground: GRID_DISTANCES,
      adjustment: 'none',
      courses: [
        { ...blankCourse(), direction: '0', distance: '100' },
        { ...blankCourse(), direction: '120', distance: '100' },
        { ...blankCourse(), direction: '240', distance: '100' },
      ],
    });
    await expect(saveParcel(PROJECT_ID, 'Sphere', plotted)).rejects.toThrow('not one');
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
