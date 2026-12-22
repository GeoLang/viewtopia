import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/actions/dataset';
import { ActionError, runAction } from '../../src/actions/registry';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { ATTRIBUTION, MAIN_BRANCH, SCENARIO_BRANCH, asked, branchSize, fakePtolemy } from './stubs/fakePtolemy';

describe('dataset actions', () => {
  beforeEach(() => {
    asked.length = 0;
    branchSize.count = 2;
    useOgcLayerStore.setState({ layers: [] });
    vi.stubGlobal('fetch', vi.fn(fakePtolemy));
    useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [], generation: 0 });
    useAppStore.setState({ layers: [] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('lists every dataset with its branch names', async () => {
    const result = await runAction('dataset.list', {});
    expect(result.text).toContain('twin-assets: main, more sensors');
    expect(result.text).not.toContain('d-1');
    expect(result.text).toContain('twin-roads');
  });

  it('draws the main branch when no branch is named', async () => {
    const result = await runAction('dataset.draw_branch', { dataset: 'twin-assets' });

    expect(useAgentLayerStore.getState().layers).toMatchObject([
      { id: `ptolemy-branch-${MAIN_BRANCH.id}`, name: 'twin-assets', attribution: ATTRIBUTION },
    ]);
    expect(result.text).toBe('Drew 2 features from main of twin-assets.');
  });

  it('draws a branch too large to fetch from its tiles', async () => {
    branchSize.count = 498_569;
    const result = await runAction('dataset.draw_branch', { dataset: 'twin-assets' });

    expect(useAgentLayerStore.getState().layers).toEqual([]);
    expect(useOgcLayerStore.getState().layers).toMatchObject([
      {
        name: 'twin-assets',
        type: 'branch',
        url: `/api/v1/branches/${MAIN_BRANCH.id}/tiles/{z}/{x}/{y}`,
        attribution: ATTRIBUTION,
      },
    ]);
    expect(asked.some((path) => path.includes('/features?'))).toBe(false);
    expect(result.text).toContain('498569 features');
  });

  it('draws a named branch at a past moment', async () => {
    await runAction('dataset.draw_branch', {
      dataset: 'd-1',
      branch: 'sensors',
      at: '2026-08-01T09:00:00Z',
    });

    expect(useAgentLayerStore.getState().layers[0].id).toBe(`ptolemy-branch-${SCENARIO_BRANCH.id}`);
    expect(asked.at(-1)).toContain(
      `/branches/${SCENARIO_BRANCH.id}/features/at?at=${encodeURIComponent('2026-08-01T09:00:00.000Z')}`,
    );
  });

  it('searches the published datasets in the map view with the terms of each', async () => {
    const result = await runAction('dataset.search', { query: 'river sensors', in_view: true });

    const parameters = new URL(asked[0], 'http://viewer.test').searchParams;
    expect(parameters.get('q')).toBe('river sensors');
    expect(parameters.get('bbox')?.split(',')).toHaveLength(4);
    expect(result.text).toBe(
      'Published datasets found: 1.\n' +
        'twin-assets: Sensors along the river. 2 point features. version 2026-12-22. ' +
        `licence Twin Licence (https://licences.example/twin). credit "${ATTRIBUTION}". coverage 1, 2, 3, 4`,
    );
  });

  it('refuses a dataset name that matches both datasets', async () => {
    await expect(runAction('dataset.draw_branch', { dataset: 'twin' })).rejects.toThrow(ActionError);
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('names the branches when none matches', async () => {
    await expect(
      runAction('dataset.draw_branch', { dataset: 'twin-assets', branch: 'draft' }),
    ).rejects.toThrow('Known branches: main, more sensors');
  });

  it('refuses a moment that is not a date', async () => {
    await expect(
      runAction('dataset.draw_branch', { dataset: 'twin-assets', at: 'yesterday' }),
    ).rejects.toThrow('at is not a date');
  });
});
