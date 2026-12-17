import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

// jsdom has no indexeddb, the panel and the sync engine stay real
const queued = vi.hoisted(() => new Map<string, { id: string }>());
vi.mock('../../src/offline/db', () => ({
  hasIndexedDb: () => true,
  pendingOps: {
    getAll: async () => [...queued.values()],
    change: async (id: string, change: (operation: unknown) => { id: string } | null) => {
      const next = change(queued.get(id));
      if (next) queued.set(id, next);
      else queued.delete(id);
    },
    remove: async (id: string) => {
      queued.delete(id);
    },
    clear: async () => queued.clear(),
    count: async () => queued.size,
    updateAttempts: async () => {},
  },
}));
vi.mock('../../src/offline/network', () => ({ isOnline: () => true }));

import { DatasetEditorPanel } from '../../src/components/tools/DatasetEditorPanel';
import { resolveAllConflicts } from '../../src/offline/conflicts';
import {
  applyConflictResolutions,
  discardPending,
  getSyncState,
  syncNow,
} from '../../src/offline/sync';
import { geojsonToWkbHex } from '../../src/lib/wkb';
import { useDrawStore } from '../../src/store/draw';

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

const FEATURE_ID = 'ft-1';

interface Head {
  properties: Record<string, unknown>;
  geometryHex: string;
}

let head: Head;
let commits: Head[];

function answer(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}

async function fakePtolemy(url: string, init?: RequestInit): Promise<Response> {
  if (url.endsWith('/datasets')) return answer([{ id: 'ds-1', name: 'parcels' }]);
  if (url.endsWith('/branches')) return answer([{ id: 'br-1', name: 'main' }]);
  if (url.endsWith('/commit')) {
    const [operation] = JSON.parse(init?.body as string).operations;
    head = { properties: operation.properties, geometryHex: operation.geometry_wkb_hex };
    commits.push(head);
    return answer({});
  }
  if (url.endsWith(`/features/${FEATURE_ID}`)) {
    return answer({
      feature_id: FEATURE_ID,
      geometry_wkb_hex: head.geometryHex,
      properties: head.properties,
    });
  }
  if (url.includes('/features?')) {
    const geometry_wkb = [...Buffer.from(head.geometryHex, 'hex')];
    return answer({ features: [{ id: FEATURE_ID, geometry_wkb, properties: head.properties }] });
  }
  throw new Error(`unexpected fetch ${url}`);
}

async function openFeature() {
  render(
    <MantineProvider>
      <DatasetEditorPanel onClose={() => {}} />
    </MantineProvider>,
  );
  fireEvent.click(await screen.findByPlaceholderText('Pick a dataset'));
  fireEvent.click(await screen.findByText('parcels'));
  fireEvent.click(await screen.findByText('lot 4'));
}

function type(property: string, value: string) {
  fireEvent.change(screen.getByTestId(`property-value-${property}`), { target: { value } });
}

async function syncQueued() {
  await waitFor(() => expect(queued.size).toBe(1));
  await act(() => syncNow());
}

beforeEach(async () => {
  queued.clear();
  await discardPending();
  head = {
    properties: { name: 'lot 4', acres: 12.5 },
    geometryHex: geojsonToWkbHex({ type: 'Point', coordinates: [1, 2] }),
  };
  commits = [];
  useDrawStore.setState({ mode: null, features: [], pending: [], vertexEdit: null });
  vi.stubGlobal('fetch', vi.fn(fakePtolemy));
});

afterEach(async () => {
  cleanup();
  await discardPending();
  vi.unstubAllGlobals();
});

describe('editing a feature again after its first edit synced by itself', () => {
  it('commits the second value of a property', async () => {
    await openFeature();

    type('name', 'lot 5');
    await syncQueued();
    type('name', 'lot 6');
    await syncQueued();

    expect(getSyncState().conflicts).toEqual([]);
    expect(commits.map((commit) => commit.properties)).toEqual([
      { name: 'lot 5', acres: 12.5 },
      { name: 'lot 6', acres: 12.5 },
    ]);
  });

  it('commits the second drag of a vertex', async () => {
    await openFeature();
    fireEvent.click(screen.getByTestId('dataset-editor-edit-vertices'));

    act(() => useDrawStore.getState().moveVertex([], [5, 6]));
    await syncQueued();
    act(() => useDrawStore.getState().moveVertex([], [7, 8]));
    await syncQueued();

    expect(getSyncState().conflicts).toEqual([]);
    expect(commits.map((commit) => commit.geometryHex)).toEqual([
      geojsonToWkbHex({ type: 'Point', coordinates: [5, 6] }),
      geojsonToWkbHex({ type: 'Point', coordinates: [7, 8] }),
    ]);
  });

  it('keeps the row a user is adding when the sync finishes', async () => {
    await openFeature();

    fireEvent.click(screen.getByRole('button', { name: 'Add Property' }));
    await syncQueued();

    expect(screen.getByTestId('property-value-')).toBeInTheDocument();
  });
});

describe('a conflict with another member', () => {
  it('shows the version the user picked, so the next edit does not undo it', async () => {
    await openFeature();

    type('name', 'mine');
    head = { ...head, properties: { name: 'theirs', acres: 12.5 } };
    await syncQueued();
    expect(getSyncState().conflicts).toHaveLength(1);

    await act(() =>
      applyConflictResolutions(resolveAllConflicts(getSyncState().conflicts, 'theirs')),
    );
    expect(screen.getByTestId('property-value-name')).toHaveValue('theirs');

    type('acres', '13');
    await syncQueued();
    expect(getSyncState().conflicts).toEqual([]);
    expect(commits.at(-1)?.properties).toEqual({ name: 'theirs', acres: 13 });
  });
});
