import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { PluginPanel } from '../../src/plugins/PluginHost';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';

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

const SETTINGS_KEY = 'viewtopia-plugin-settings:real-estate';
const PROJECT_ID = 'project-1';

const DATASETS = [
  { id: 'ada-parcels', name: 'parcels', created_by: 'ada', project_id: null, visibility: 'public' },
  { id: 'bob-parcels', name: 'parcels', created_by: 'bob', project_id: PROJECT_ID, visibility: 'private' },
  { id: 'bob-sales', name: 'sales', created_by: 'bob', project_id: null, visibility: 'public' },
];
const PARCEL = { id: 'p-1', apn: '12', address: '1 Main St', owner: null, zoning: null, sqft: null, properties: {}, geometry_wkb_hex: '' };

const asked: string[] = [];

async function answer(input: RequestInfo | URL): Promise<Response> {
  const url = String(input);
  asked.push(url);
  const branchesOf = /\/datasets\/([^/]+)\/branches$/.exec(url)?.[1];
  const branchOf = /\/branches\/(.+)-main$/.exec(url)?.[1];
  if (url === '/api/v1/datasets') return Response.json(DATASETS);
  if (branchesOf) {
    return Response.json([
      { id: `${branchesOf}-draft`, name: 'draft' },
      { id: `${branchesOf}-main`, name: 'main' },
    ]);
  }
  if (branchOf) return Response.json({ dataset_id: branchOf });
  if (url.endsWith('/metadata')) return Response.json({ attribution: null });
  if (url.startsWith('/api/v1/parcels/search?')) return Response.json([PARCEL]);
  return new Response('missing', { status: 404 });
}

const searchedBranches = () =>
  asked
    .filter((url) => url.startsWith('/api/v1/parcels/search?'))
    .map((url) => new URLSearchParams(url.split('?')[1]).get('branch_id'));

const renderPanel = () =>
  render(
    <MantineProvider env="test">
      <PluginPanel pluginId="real-estate" onClose={() => {}} />
    </MantineProvider>,
  );

const search = () => {
  fireEvent.change(screen.getByPlaceholderText('123 Main St'), { target: { value: '1 Main St' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
};

const parcelsInput = () => screen.getByRole('combobox', { name: 'Parcels dataset' });

async function chooseParcels(label: string) {
  fireEvent.click(parcelsInput());
  fireEvent.click(await screen.findByRole('option', { name: label }));
  await waitFor(() => expect(parcelsInput()).toHaveValue(label));
}

describe('the datasets of the Real Estate panel', () => {
  beforeEach(() => {
    asked.length = 0;
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(answer));
    useAgentLayerStore.setState({ layers: [] });
    useProjectsStore.setState({ activeProjectId: PROJECT_ID });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('searches no dataset until one is chosen, even when one is named parcels', async () => {
    renderPanel();
    await waitFor(() => expect(asked).toContain('/api/v1/datasets'));
    search();
    expect(await screen.findByText('Pick a parcels dataset first.')).toBeInTheDocument();
    expect(searchedBranches()).toEqual([]);
  });

  it('searches the chosen one of two datasets with the same name, and again after a reopen', async () => {
    renderPanel();
    await chooseParcels('parcels (bob)');
    search();
    await waitFor(() => expect(searchedBranches()).toEqual(['bob-parcels-main']));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toEqual({
      parcelBranchId: 'bob-parcels-main',
    });

    cleanup();
    renderPanel();
    await waitFor(() => expect(parcelsInput()).toHaveValue('parcels (bob)'));
    search();
    await waitFor(() =>
      expect(searchedBranches()).toEqual(['bob-parcels-main', 'bob-parcels-main']),
    );
  });

  it('lists the datasets of the open project first', async () => {
    renderPanel();
    fireEvent.click(parcelsInput());
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['parcels (bob)', 'parcels (ada)', 'sales']);
  });

  it('drops the selected parcels of the dataset it leaves', async () => {
    renderPanel();
    await chooseParcels('parcels (bob)');
    search();
    fireEvent.click(await screen.findByRole('button', { name: /add to selection/i }));
    fireEvent.click(document.querySelector('input[value="split"]')!);
    expect(screen.getByText('Splitting: 12')).toBeInTheDocument();

    await chooseParcels('parcels (ada)');
    expect(screen.queryByText('Splitting: 12')).not.toBeInTheDocument();
  });

  it('shows why a saved branch could not be read', async () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ parcelBranchId: 'deleted' }));
    renderPanel();
    expect(await screen.findByText(/missing/)).toBeInTheDocument();
  });
});
