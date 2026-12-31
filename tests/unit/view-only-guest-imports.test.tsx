import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const chatSignals = vi.hoisted(() => [] as AbortSignal[]);
vi.mock('@ag-ui/client', () => ({
  HttpAgent: class {
    runAgent({ abortController }: { abortController: AbortController }) {
      chatSignals.push(abortController.signal);
      return new Promise(() => {});
    }
  },
}));
vi.mock('../../src/lib/agentSessions', () => ({ ensureBackendSession: vi.fn(async () => {}) }));
vi.mock('../../src/components/ViewerArea', () => ({ ViewerArea: () => null }));
vi.mock('../../src/live/MapPresence', () => ({ MapPresence: () => null }));
vi.mock(import('../../src/offline/sync'), async (importOriginal) => ({
  ...(await importOriginal()),
  initSync: vi.fn(),
}));
vi.mock('../../src/offline/appShellWorker', () => ({ registerAppShellWorker: vi.fn() }));
vi.mock('../../src/hooks/useBackendDiscovery', () => ({ useBackendDiscovery: vi.fn() }));
vi.mock('../../src/offline/db', () => ({
  hasIndexedDb: () => false,
  projectMaps: { getAll: vi.fn(async () => []), get: vi.fn(), put: vi.fn(), remove: vi.fn() },
  pendingOps: { count: vi.fn(async () => 0), getAll: vi.fn(async () => []) },
}));

import { App } from '../../src/App';
import { useAuthStore } from '../../src/features/auth/store';
import { useTilesetStore } from '../../src/features/tilesets/store';
import { useLiveStore } from '../../src/live/liveStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useChatStore } from '../../src/store/chat';
import { stubMantineBrowserGlobals } from './stubs/liveTestHelpers';

Element.prototype.scrollTo = vi.fn();

const PLACES = new File(
  [JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} })],
  'places.geojson',
);

const dropPlaces = () => fireEvent.drop(window, { dataTransfer: { types: ['Files'], files: [PLACES], items: [] } });

function joinAs(role: 'view' | 'edit') {
  act(() => useLiveStore.setState({ documentId: 'doc-1', role }));
}

beforeEach(() => {
  stubMantineBrowserGlobals();
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])));
  chatSignals.length = 0;
  useAppStore.setState({ chatMode: false, activePanel: null });
  useAgentLayerStore.setState({ layers: [], rasterLayers: [] });
  useChatStore.setState({ sessions: [], activeSessionId: null, streaming: false, followUp: null, queuedPrompt: null });
});

afterEach(() => {
  cleanup();
  useLiveStore.setState({ documentId: null, role: 'edit' });
  useAuthStore.setState({ loggedIn: false, token: null });
  useTilesetStore.setState({ queue: [], offered: null, browserFallback: null });
  vi.unstubAllGlobals();
});

describe('a view only live map', () => {
  it('imports no dropped file and says why', async () => {
    render(<App />);
    joinAs('view');
    dropPlaces();

    expect(await screen.findByText('This live map is view only')).toBeInTheDocument();
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('imports a dropped file for an editor', async () => {
    render(<App />);
    joinAs('edit');
    dropPlaces();

    await waitFor(() => expect(useAgentLayerStore.getState().layers).toHaveLength(1));
  });

  it('has no offer to build a tileset', () => {
    useTilesetStore.getState().offer(PLACES);
    render(<App />);
    expect(screen.getByTestId('tileset-offer')).toBeInTheDocument();

    joinAs('view');
    expect(screen.queryByTestId('tileset-offer')).not.toBeInTheDocument();
  });

  it('has no server tilesets to add or delete in the layers panel', async () => {
    useAuthStore.setState({ loggedIn: true, token: 'jwt' });
    useAppStore.setState({ activePanel: 'layers' });
    render(<App />);
    expect(await screen.findByTestId('tilesets-section')).toBeInTheDocument();

    joinAs('view');
    expect(screen.queryByTestId('tilesets-section')).not.toBeInTheDocument();
  });

  it('has no chat, and stops the reply that was under way', async () => {
    render(<App />);
    act(() => useChatStore.getState().queuePrompt('draw the parks'));
    await waitFor(() => expect(chatSignals).toHaveLength(1));
    expect(chatSignals[0].aborted).toBe(false);

    joinAs('view');
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
    expect(chatSignals[0].aborted).toBe(true);
  });
});
