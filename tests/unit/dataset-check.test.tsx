import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/toolbox/engine', () => ({
  runTool: vi.fn(async () => ({
    kind: 'report',
    report: {
      valid: false,
      invalid: [
        {
          feature: 1,
          issues: [
            { kind: 'duplicate_vertices', message: 'repeats a vertex' },
            { kind: 'self_intersection', message: 'exterior ring crosses itself' },
          ],
        },
      ],
    },
  })),
  overlapsOf: vi.fn(async (pairs: unknown[]) =>
    pairs.map(() => ({ type: 'Point', coordinates: [7.5, 45.5] })),
  ),
}));

import { DatasetCheck } from '../../src/features/datasetCheck/DatasetCheck';
import { utmCodeAround } from '../../src/features/datasetCheck/datasetChecks';
import { placesOf } from '../../src/features/datasetCheck/places';
import { overlapsOf } from '../../src/toolbox/engine';
import type { BranchFeature } from '../../src/lib/branchFeatures';
import { useAgentLayerStore } from '../../src/store/agentLayers';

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
Element.prototype.scrollIntoView = vi.fn();

const FIRST = '018f0000-0000-7000-8000-000000000001';
const SECOND = '018f0000-0000-7000-8000-000000000002';
const UNLOADED = '018f0000-0000-7000-8000-00000000000f';

function plot(id: string, name: string, west: number): BranchFeature {
  return {
    id,
    properties: { name },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [west, 45],
          [west + 1, 45],
          [west + 1, 46],
          [west, 45],
        ],
      ],
    },
  };
}

const PLOTS = [plot(FIRST, 'lot 1', 7), plot(SECOND, 'lot 2', 7.5)];

const violation = (feature_id: string, message: string) => ({
  feature_id,
  field: null,
  rule: 'any',
  message,
});

interface Sent {
  method: string;
  path: string;
  body: unknown;
}

let sent: Sent[] = [];

function serve(answers: Record<string, unknown>) {
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace('/api/v1', '');
      const method = init?.method ?? 'GET';
      sent.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const key = `${method} ${path}`;
      if (!(key in answers)) throw new Error(`nothing answers ${key}`);
      const answer = answers[key];
      return { ok: true, status: 200, json: async () => answer } as Response;
    }),
  );
}

function renderCheck(changes: Partial<Parameters<typeof DatasetCheck>[0]> = {}) {
  const onBranchWritten = vi.fn();
  render(
    <MantineProvider env="test">
      <DatasetCheck
        dataset={{ id: 'ds', name: 'parcels' }}
        datasets={[
          { id: 'ds', name: 'parcels' },
          { id: 'town', name: 'town limits' },
        ]}
        branchId="br"
        features={PLOTS}
        isTruncated={false}
        hasUncommittedEdits={false}
        onBranchWritten={onBranchWritten}
        {...changes}
      />
    </MantineProvider>,
  );
  return { onBranchWritten };
}

const QUALITY = {
  total_features: 2,
  errors: [],
  statistics: { null_geometry_count: 0, invalid_geometry_count: 1 },
};

const ANSWERS = {
  'GET /datasets/ds/attribute-rules': [],
  'GET /branches/br/quality': QUALITY,
  'POST /checks': { id: 'check-1' },
  'POST /checks/check-1/topology-rules': null,
  'POST /checks/check-1/run': {
    violations: [
      violation(FIRST, `overlaps feature ${SECOND}`),
      violation(SECOND, `overlaps feature ${FIRST}`),
    ],
  },
};

beforeEach(() => {
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [], generation: 0 });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('places of a check', () => {
  it('reports an overlap found from both sides once, with the shared area', async () => {
    const places = await placesOf(ANSWERS['POST /checks/check-1/run'].violations, PLOTS);
    expect(places).toHaveLength(1);
    expect(places[0].message).toBe('overlaps lot 2');
    expect(places[0].geometry).toEqual({ type: 'Point', coordinates: [7.5, 45.5] });
    expect(vi.mocked(overlapsOf).mock.calls[0][0]).toEqual([
      { first: PLOTS[0].geometry, second: PLOTS[1].geometry },
    ]);
  });

  it('takes the point out of the message and falls back to the feature', async () => {
    const places = await placesOf(
      [
        violation(FIRST, 'has a dangling end at POINT(-7.25 4.5e-7)'),
        violation(SECOND, 'crosses itself'),
        violation(UNLOADED, 'crosses itself'),
      ],
      PLOTS,
    );
    expect(places.map(({ label, message, geometry }) => ({ label, message, geometry }))).toEqual([
      {
        label: 'lot 1',
        message: 'has a dangling end',
        geometry: { type: 'Point', coordinates: [-7.25, 4.5e-7] },
      },
      { label: 'lot 2', message: 'crosses itself', geometry: PLOTS[1].geometry },
      { label: UNLOADED.slice(0, 8), message: 'crosses itself', geometry: null },
    ]);
  });

  it('measures in the UTM zone of the data on either side of the equator', () => {
    const at = (x: number, y: number): GeoJSON.FeatureCollection => ({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [x, y] } }],
    });
    expect(utmCodeAround(at(9.5, 47.1))).toBe(32632);
    expect(utmCodeAround(at(-79.4, 43.7))).toBe(32617);
    expect(utmCodeAround(at(151.2, -33.9))).toBe(32756);
    expect(utmCodeAround(at(180, 10))).toBe(32660);
  });
});

describe('the Check tab', () => {
  it('checks the picked branch and puts the places on the map', async () => {
    serve(ANSWERS);
    renderCheck();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Gaps' }));
    fireEvent.click(screen.getByTestId('dataset-check-run'));

    await waitFor(() => expect(screen.getByText('Overlaps: 1')).toBeInTheDocument());
    expect(screen.getByText('Broken shapes: 1')).toBeInTheDocument();
    expect(sent.find(({ path }) => path.endsWith('/topology-rules'))?.body).toEqual([
      {
        rule: 'polygons_must_not_overlap',
        dataset_id: 'ds',
        branch_id: 'br',
        covering_dataset_id: null,
        tolerance: 0.01,
        tolerance_srid: 32632,
      },
    ]);
    const [layer] = useAgentLayerStore.getState().layers;
    expect(
      layer.geojson.features.map(({ properties, geometry }) => [properties?.problem, geometry.type]),
    ).toEqual([
      ['exterior ring crosses itself', 'LineString'],
      ['overlaps lot 2', 'Point'],
    ]);
  });

  it('asks for the boundary dataset and shows its name in place of its id', async () => {
    serve({
      ...ANSWERS,
      'POST /checks/check-1/run': { violations: [violation(FIRST, 'is not inside dataset town')] },
    });
    renderCheck();
    for (const name of ['Overlaps', 'Gaps', 'Areas outside a boundary']) {
      fireEvent.click(screen.getByRole('checkbox', { name }));
    }
    fireEvent.click(screen.getByTestId('dataset-check-run'));
    await screen.findByText('Pick the boundary dataset first.');

    fireEvent.click(screen.getByRole('combobox', { name: 'Boundary dataset' }));
    fireEvent.click(await screen.findByRole('option', { name: 'town limits' }));
    fireEvent.click(screen.getByTestId('dataset-check-run'));
    await screen.findByText('lot 1: is not inside town limits');
    expect(sent.find(({ path }) => path.endsWith('/topology-rules'))?.body).toMatchObject([
      { rule: 'must_be_covered_by_dataset', covering_dataset_id: 'town' },
    ]);
  });

  it('repairs only after a check found broken shapes and reloads the branch', async () => {
    serve({ ...ANSWERS, 'POST /branches/br/repair': { features_fixed: 1 } });
    const { onBranchWritten } = renderCheck();
    expect(screen.queryByTestId('dataset-check-repair')).toBeNull();
    fireEvent.click(screen.getByTestId('dataset-check-run'));
    fireEvent.click(await screen.findByTestId('dataset-check-repair'));
    await screen.findByText('1 broken shape repaired in parcels.');
    expect(onBranchWritten).toHaveBeenCalledOnce();
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('runs the attribute rules a dataset has', async () => {
    const rule = (id: string, name: string, rule_type: string, batch: boolean) => ({
      id,
      name,
      rule_type,
      batch,
      enabled: true,
    });
    serve({
      ...ANSWERS,
      'GET /datasets/ds/attribute-rules': [
        rule('r1', 'positive width', 'validation', true),
        rule('r2', 'full address', 'calculation', true),
        rule('r3', 'on every edit', 'calculation', false),
      ],
      'POST /branches/br/validate': { rules: 1, features: 2, errors: 1 },
      'GET /branches/br/rule-errors?exceptions=false': [
        { rule_id: 'r1', feature_id: FIRST, message: 'width is 0', is_exception: false },
      ],
      'POST /branches/br/calculate': { updated: 2, errors: 1 },
    });
    const { onBranchWritten } = renderCheck();
    fireEvent.click(await screen.findByTestId('dataset-check-rule-errors'));
    await screen.findByText('lot 1: positive width: width is 0');
    fireEvent.click(screen.getByTestId('dataset-check-compute'));
    await screen.findByText('2 features got new values. 1 rule run failed.');
    expect(onBranchWritten).toHaveBeenCalledOnce();
  });

  it('refuses to compute columns of a branch it did not load whole', async () => {
    serve({
      ...ANSWERS,
      'GET /datasets/ds/attribute-rules': [
        { id: 'r2', name: 'full address', rule_type: 'calculation', batch: true, enabled: true },
      ],
    });
    renderCheck({ isTruncated: true });
    fireEvent.click(await screen.findByTestId('dataset-check-compute'));
    await screen.findByText(/up to 50,000 features/);
    expect(sent.some(({ path }) => path.endsWith('/calculate'))).toBe(false);
  });

  it('writes nothing while edits wait to be committed', async () => {
    serve(ANSWERS);
    renderCheck({ hasUncommittedEdits: true });
    fireEvent.click(screen.getByTestId('dataset-check-run'));
    expect(await screen.findByTestId('dataset-check-repair')).toBeDisabled();
    expect(screen.getByText(/Commit your edits first/)).toBeInTheDocument();
  });
});
