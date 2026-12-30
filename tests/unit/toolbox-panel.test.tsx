import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

/**
 * The panel drives runTool and nothing else, so the worker is the only thing
 * stubbed here: the wasm side is covered by toolbox-topoi.test.ts.
 */
vi.mock('cesium', () => ({ Math: { toDegrees: (r: number) => (r * 180) / Math.PI } }));
vi.mock('../../src/viewer/registry', () => ({
  getActiveCesiumViewer: vi.fn(() => null),
  getActiveMapLibre: vi.fn(() => null),
}));
vi.mock('../../src/toolbox/engine', () => ({ runTool: vi.fn() }));

import { ToolboxPanel } from '../../src/toolbox/ToolboxPanel';
import { runTool } from '../../src/toolbox/engine';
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
// Mantine's Combobox scrolls the active option into view
Element.prototype.scrollIntoView = vi.fn();

function square(west: number): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { kind: 'plot' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [west, 45],
              [west + 0.01, 45],
              [west + 0.01, 45.01],
              [west, 45.01],
              [west, 45],
            ],
          ],
        },
      },
    ],
  };
}

const features = (fc: GeoJSON.FeatureCollection) => ({ kind: 'features' as const, geojson: fc });

function renderPanel() {
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [] });
  useAgentLayerStore.getState().addLayer(
    { id: 'plots', name: 'Plots', color: '#fff', geojson: square(7) },
    false,
  );
  render(
    <MantineProvider>
      <ToolboxPanel onClose={() => {}} />
    </MantineProvider>,
  );
}

/** Mantine selects are comboboxes: open the input, then click the option. */
function pick(select: string, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: select }));
  fireEvent.click(within(screen.getByRole('listbox', { name: select })).getByText(option));
}

beforeEach(() => {
  vi.mocked(runTool).mockReset();
});

afterEach(() => {
  cleanup();
});

describe('the toolbox panel renders from the catalogue', () => {
  it('shows the inputs and parameters the picked tool declares', () => {
    renderPanel();

    expect(screen.getByRole('combobox', { name: 'Input layer' })).toBeInTheDocument();
    expect(screen.getByLabelText('Distance (m)')).toBeInTheDocument();
    expect(screen.getByLabelText('Segments')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Predicate' })).toBeNull();

    pick('Tool', 'Spatial join');
    expect(screen.getByRole('combobox', { name: 'Source layer' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Predicate' })).toBeInTheDocument();
    expect(screen.getByLabelText('Property prefix')).toBeInTheDocument();
    expect(screen.queryByLabelText('Distance (m)')).toBeNull();

    pick('Tool', 'Split lines by length');
    expect(screen.getByLabelText('Piece length (m)')).toBeInTheDocument();

    // a grid reads no layer at all, and its extent falls back to the view
    pick('Tool', 'Square grid');
    expect(screen.queryByRole('combobox', { name: 'Input layer' })).toBeNull();
    expect(screen.getByLabelText('Cell size (m)')).toBeInTheDocument();
    expect(screen.getByLabelText('Extent (w,s,e,n)')).toBeInTheDocument();
  });
});

describe('running a tool', () => {
  it('passes the picked layer and metric parameters, and adds the result as a layer', async () => {
    vi.mocked(runTool).mockResolvedValue(features(square(8)));
    renderPanel();

    pick('Input layer', 'Plots');
    fireEvent.change(screen.getByLabelText('Distance (m)'), { target: { value: '250' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));
    });

    expect(runTool).toHaveBeenCalledTimes(1);
    const [tool, inputs, params] = vi.mocked(runTool).mock.calls[0];
    expect(tool).toBe('buffer');
    expect(inputs.a?.features).toEqual(square(7).features);
    expect(inputs.b).toBeNull();
    expect(params.distance).toBe(250);
    expect(params.extent).toBeNull();

    expect(screen.getByText('Buffer: 1 features')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add as layer' }));
    const added = useAgentLayerStore.getState().layers.find((l) => l.name === 'Buffer');
    expect(added?.geojson.features).toEqual(square(8).features);
  });

  it('shows the warning of a result whose distances are off', async () => {
    const warning = 'East to west distances are up to 25% off';
    vi.mocked(runTool).mockResolvedValue({ ...features(square(8)), warning });
    renderPanel();

    pick('Input layer', 'Plots');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));
    });

    expect(screen.getByText(warning)).toBeInTheDocument();
  });

  it('reports the failure instead of a layer', async () => {
    vi.mocked(runTool).mockRejectedValue(new Error('the layers do not overlap'));
    renderPanel();

    pick('Input layer', 'Plots');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));
    });

    expect(await screen.findByText('the layers do not overlap')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add as layer' })).toBeNull();
  });
});

describe('a repair run', () => {
  it('passes the repair settings and lists what each step changed', async () => {
    vi.mocked(runTool).mockResolvedValue({
      ...features(square(7)),
      repairs: [
        { label: 'Line ends joined', count: 12 },
        { label: 'Crossings cut', count: 0 },
      ],
    });
    renderPanel();
    pick('Tool', 'Repair lines');
    pick('Input layer', 'Plots');
    fireEvent.change(screen.getByLabelText('Snap distance (m)'), { target: { value: '0.25' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Cut lines where they cross' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));

    expect(await screen.findByText('Line ends joined: 12')).toBeInTheDocument();
    expect(screen.getByText('Crossings cut: 0')).toBeInTheDocument();
    const [tool, , params] = vi.mocked(runTool).mock.calls[0];
    expect(tool).toBe('repair-lines');
    expect(params).toMatchObject({ snapDistance: 0.25, cutCrossings: false, looseEnd: 2 });
  });
});

describe('the batch runner', () => {
  it('feeds each step the one before it and stops at the first error', async () => {
    renderPanel();
    pick('Input layer', 'Plots');
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    pick('Tool', 'Simplify');
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));

    vi.mocked(runTool)
      .mockResolvedValueOnce(features(square(8)))
      .mockRejectedValueOnce(new Error('nothing left'));

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run batch' }));
    });

    await waitFor(() =>
      expect(screen.getByText('step 2 (Simplify) failed: nothing left')).toBeInTheDocument(),
    );
    // step 2 read step 1's output rather than the layer it started from
    expect(vi.mocked(runTool).mock.calls[1][1].a?.features).toEqual(square(8).features);
    expect(screen.getByText('1 features')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add step 1 as layer' }));
    expect(useAgentLayerStore.getState().layers.some((l) => l.name === 'Buffer')).toBe(true);
  });
});

describe('the validity report', () => {
  it('lists the issue per feature and hands the same input to make valid', async () => {
    vi.mocked(runTool).mockResolvedValue({
      kind: 'report',
      report: {
        valid: false,
        invalid: [{ feature: 0, issues: [{ kind: 'self_intersection', message: 'ring crosses itself' }] }],
      },
    });
    renderPanel();

    pick('Tool', 'Check validity');
    pick('Input layer', 'Plots');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));
    });

    expect(screen.getByText('1 invalid features')).toBeInTheDocument();
    expect(screen.getByText('Feature 1: ring crosses itself')).toBeInTheDocument();

    vi.mocked(runTool).mockResolvedValue(features(square(7)));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Make valid' }));
    });

    const [tool, inputs] = vi.mocked(runTool).mock.calls[1];
    expect(tool).toBe('make-valid');
    expect(inputs.a?.features).toEqual(square(7).features);
    expect(screen.getByText('Make valid: 1 features')).toBeInTheDocument();
  });
});

describe('a statistics run', () => {
  const COUNTY: GeoJSON.Feature = {
    type: 'Feature',
    properties: { name: 'Appling', income: 5, rate: 2 },
    geometry: { type: 'Point', coordinates: [-82, 31] },
  };

  function openWithCounties(tool: string) {
    renderPanel();
    act(() => {
      useAgentLayerStore.getState().addLayer(
        { id: 'counties', name: 'Counties', geojson: { type: 'FeatureCollection', features: [COUNTY] } },
        false,
      );
    });
    pick('Tool', tool);
    pick('Input layer', 'Counties');
  }

  it('lists the coefficients and problems of a regression and shades its layer', async () => {
    const results = [-1, 3, null].map((ols_standardized_residual) => ({
      ...COUNTY,
      properties: { ...COUNTY.properties, ols_standardized_residual },
    }));
    vi.mocked(runTool).mockResolvedValue({
      kind: 'features',
      geojson: { type: 'FeatureCollection', features: results },
      statistics: {
        columns: ['ols_predicted', 'ols_residual', 'ols_standardized_residual'],
        report: {
          method: 'ols',
          dependent: 'rate',
          feature_count: 2,
          left_out_count: 1,
          variables: [
            { name: 'intercept', coefficient: 23.8546, standard_error: 1.17, p: 1e-9, robust_p: 1e-9, vif: null },
            { name: 'income', coefficient: -0.34578, standard_error: 0.07, p: 0.0474, robust_p: 0.1135, vif: 8 },
          ],
          category_references: [],
          r_squared: 0.485,
          adjusted_r_squared: 0.475,
          f: 48.7,
          f_p: 1e-9,
          aicc: 908.319,
          jarque_bera: 1,
          jarque_bera_p: 0.6,
          koenker: 11.1,
          koenker_p: 0.011,
          residual_moran: { i: 0.075, expected: -0.01, z: 2.5, p: 0.013 },
        },
      },
    });
    openWithCounties('Linear regression (OLS)');
    pick('Dependent variable', 'rate');
    pick('Explanatory variables', 'income');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));
    });
    expect(vi.mocked(runTool).mock.calls[0][2]).toMatchObject({
      dependent: 'rate',
      explanatory: ['income'],
      neighbourCount: 8,
    });

    const report = within(screen.getByTestId('statistics-report'));
    const row = within(report.getByRole('row', { name: /income/ }));
    expect(row.getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      'income', '-0.3458', '0.07', '0.047', '0.114', '8.00',
    ]);
    expect(report.getByText(/Residuals are clustered \(Moran's I 0.075, p 0.013\).*Try GWR\./)).toBeInTheDocument();
    expect(report.getByText(/Koenker p 0.011/)).toBeInTheDocument();
    expect(report.getByText(/income repeat/)).toBeInTheDocument();
    expect(report.queryByText(/Jarque-Bera/)).toBeNull();
    expect(report.getByText(/1 features are left out/)).toBeInTheDocument();

    expect(screen.getByRole('combobox', { name: 'Shade by' })).toHaveValue('ols_standardized_residual');
    fireEvent.click(screen.getByRole('button', { name: 'Add as layer' }));
    const added = useAgentLayerStore.getState().layers.at(-1);
    expect(added?.color).toBe('#9ca3af');
    expect(added?.geojson.features.map((f) => f.properties?.['marker-color'])).toEqual([
      'rgb(146,197,222)',
      'rgb(202,0,32)',
      undefined,
    ]);
  });

  it('lists the local coefficients and shades the first variable with two significant values', async () => {
    const LOCAL_COLUMNS = [
      'gwr_significant_intercept',
      'gwr_coefficient_income',
      'gwr_significant_income',
      'gwr_significant_age',
      'gwr_standardized_residual',
    ];
    const results = [
      [20, -2, -2, 1, 0.5],
      [21, -3, -2, 4, -0.5],
      [22, -1, null, null, 0.1],
    ].map((values) => ({
      ...COUNTY,
      properties: {
        ...COUNTY.properties,
        ...Object.fromEntries(LOCAL_COLUMNS.map((name, index) => [name, values[index]])),
      },
    }));
    const local = (name: string, significant_count: number) => ({
      name,
      minimum_coefficient: -3,
      median_coefficient: -2,
      maximum_coefficient: -1,
      significant_count,
    });
    vi.mocked(runTool).mockResolvedValue({
      kind: 'features',
      geojson: { type: 'FeatureCollection', features: results },
      statistics: {
        columns: LOCAL_COLUMNS,
        report: {
          method: 'gwr',
          dependent: 'rate',
          feature_count: 3,
          left_out_count: 0,
          kernel: 'gaussian',
          bandwidth_kind: 'fixed',
          bandwidth: 211020,
          bandwidth_search: {
            criterion: 'aicc',
            candidate_count: 20,
            rejected_count: 4,
            is_near_upper_limit: true,
          },
          variables: [local('intercept', 3), local('income', 2), local('age', 2)],
          category_references: [],
          r_squared: 0.592,
          aicc: 896.702,
          critical_t: 2.6022,
          high_condition_number_count: 7,
          high_vif_count: 0,
          residual_moran: { i: 0.01, expected: -0.01, z: 0.5, p: 0.62 },
        },
      },
    });
    openWithCounties('Local regression (GWR)');
    pick('Dependent variable', 'rate');
    pick('Explanatory variables', 'income');
    const warning = /Categories that cluster in space often fail in GWR/;
    expect(screen.queryByText(warning)).toBeNull();
    // the list of a multi select stays open after a pick
    fireEvent.click(within(screen.getByRole('listbox', { name: 'Explanatory variables' })).getByText('name'));
    expect(screen.getByText(warning)).toBeInTheDocument();
    pick('Kernel', 'Gaussian');
    pick('Bandwidth', 'A fixed distance');
    pick('Bandwidth value', 'Enter a value');
    fireEvent.change(screen.getByRole('textbox', { name: 'Reach (m)' }), { target: { value: '211020' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Run tool' }));
    });
    expect(vi.mocked(runTool).mock.calls[0][0]).toBe('gwr');
    expect(vi.mocked(runTool).mock.calls[0][2]).toMatchObject({
      kernel: 'gaussian',
      bandwidthKind: 'fixed',
      bandwidthChoice: 'given',
      bandwidthDistance: 211020,
    });

    const report = within(screen.getByTestId('statistics-report'));
    const row = within(report.getByRole('row', { name: /income/ }));
    expect(row.getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['income', '-3', '-2', '-1', '2']);
    expect(report.getByText('Bandwidth 211 km, R² 0.592, AICc 896.70')).toBeInTheDocument();
    expect(report.getByText(/covers the whole area, so OLS describes/)).toBeInTheDocument();
    expect(report.getByText(/^4 of the 20 bandwidths/)).toBeInTheDocument();
    expect(report.getByText(/^7 features have a condition number above 30/)).toBeInTheDocument();
    expect(report.queryByText(/VIF|Residuals are clustered/)).toBeNull();

    // every significant income coefficient is -2, and one value cannot be shaded
    expect(screen.getByRole('combobox', { name: 'Shade by' })).toHaveValue('gwr_significant_age');
    fireEvent.click(screen.getByRole('button', { name: 'Add as layer' }));
    const colors = useAgentLayerStore
      .getState()
      .layers.at(-1)
      ?.geojson.features.map((f) => f.properties?.['marker-color']);
    expect(colors?.[0]).toBeDefined();
    expect(colors?.[1]).not.toBe(colors?.[0]);
    expect(colors?.[2]).toBeUndefined();
  });

  it('offers only number columns as the value of a hot spot run', () => {
    openWithCounties('Hot spots (Getis-Ord Gi*)');
    fireEvent.click(screen.getByRole('combobox', { name: 'Value' }));
    const options = within(screen.getByRole('listbox', { name: 'Value' })).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['income', 'rate']);
  });
});
