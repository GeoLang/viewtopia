import { notifications, notificationsStore } from '@mantine/notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  maps: new Map<
    string,
    { id: string; userId: string; map: unknown; unpushed?: boolean; base?: unknown }
  >(),
}));

const api = vi.hoisted(() => ({
  getProjectState: vi.fn(),
  replaceProjectState: vi.fn(),
  uploadProjectAttachment: vi.fn(),
  getProjectAttachmentDataUrl: vi.fn(),
  deleteProjectAttachment: vi.fn(),
}));

vi.mock('../../src/projects/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/projects/api')>()),
  ...api,
}));

vi.mock('../../src/offline/db', () => ({
  projectMaps: {
    getAll: vi.fn(async () => [...state.maps.values()]),
    get: vi.fn(async (_userId: string, id: string) => state.maps.get(id)),
    put: vi.fn(
      async (entry: {
        id: string;
        userId: string;
        map: unknown;
        unpushed?: boolean;
        base?: unknown;
      }) => {
        state.maps.set(entry.id, entry);
      },
    ),
    remove: vi.fn(async (_userId: string, id: string) => {
      state.maps.delete(id);
    }),
    clear: vi.fn(async () => {
      state.maps.clear();
    }),
  },
  overlayImages: {
    get: vi.fn(async () => undefined),
    put: vi.fn(async () => undefined),
  },
}));

import {
  forgetUnsavedMaps,
  loadProjectMap,
  pushUnsavedMaps,
  restoreProjectMap,
  saveProjectMap,
  scheduleMapSave,
  watchMapForSaving,
  MAP_STATE_KEY,
  SAVE_DEBOUNCE_MS,
} from '../../src/projects/mapSync';
import { PtolemyRequestError } from '../../src/projects/api';
import type { Role } from '../../src/projects/types';
import { useAuthStore } from '../../src/features/auth/store';
import { sessionToken } from './stubs/sessions';
import { useLiveStore } from '../../src/live/liveStore';
import { setSharedCamera } from '../../src/hooks/sharedCamera';
import type { ViewtopiaProject } from '../../src/features/project/projectFile';
import type { SavedModelState } from '../../src/features/project/modelStates';
import {
  useAgentLayerStore,
  type AgentLayer,
  type ImageOverlayEntry,
} from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { startDeal, type Deal } from '../../src/features/deals/deal';
import { useDealStore } from '../../src/features/deals/store';
import { useElementStore } from '../../src/features/elements/store';
import { applyTilesetSection } from '../../src/features/scene/tilesetSection';
import type { Cesium3DTileset } from 'cesium';

const PROJECT = 'project-1';
const USER = 'ada';

function snapshot(savedAt: string, layers: AgentLayer[] = []): ViewtopiaProject {
  return {
    app: 'viewtopia',
    schemaVersion: 1,
    name: 'Venice',
    savedAt,
    renderer: 'maplibre',
    basemap: 'liberty',
    camera: { lng: 12.33, lat: 45.44, height: 1e5, heading: 0, pitch: -30, roll: 0 },
    agentLayers: layers,
    markers: [],
    ogcLayers: [],
    imageOverlays: [],
  };
}

const canals: AgentLayer = {
  id: 'canals',
  name: 'Venice canals',
  color: '#38bdf8',
  geojson: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [12.33, 45.44] },
      },
    ],
  },
};

function layerNamed(id: string): AgentLayer {
  return { ...canals, id, name: id };
}

function layerIdsOnScreen(): string[] {
  return useAgentLayerStore.getState().layers.map((layer) => layer.id);
}

function savedMap(): ViewtopiaProject {
  return api.replaceProjectState.mock.lastCall?.[2] as ViewtopiaProject;
}

async function openServerMap(map: ViewtopiaProject): Promise<void> {
  api.getProjectState.mockResolvedValue({ value: map, updatedAt: 'version-1', updatedBy: 'ada' });
  await loadProjectMap(PROJECT);
}

const sitePlan: ImageOverlayEntry = {
  id: 'site-plan',
  name: 'Site plan',
  attachmentId: 'attachment-1',
  corners: {
    topLeft: [12.3, 45.5],
    topRight: [12.4, 45.5],
    bottomRight: [12.4, 45.4],
    bottomLeft: [12.3, 45.4],
  },
  opacity: 1,
  visible: true,
};

function withOverlay(savedAt: string): ViewtopiaProject {
  return { ...snapshot(savedAt), imageOverlays: [sitePlan] };
}

/** Every watcher a test started, stopped even when the test failed first. */
let stopWatching: (() => void) | null = null;

function watch(activeProject: () => { id: string; name: string; role: Role } | null): void {
  stopWatching = watchMapForSaving(activeProject);
}

const activeProject = () => ({ id: PROJECT, name: 'Venice', role: 'editor' as Role });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  state.maps.clear();
  forgetUnsavedMaps();
  useAuthStore.setState({ token: sessionToken(USER), lastUserId: USER });
  api.getProjectState.mockResolvedValue(null);
  api.replaceProjectState.mockResolvedValue('version-saved');
  api.getProjectAttachmentDataUrl.mockResolvedValue('data:image/png;base64,AA');
  api.deleteProjectAttachment.mockResolvedValue(undefined);
  useAppStore.setState({ renderer: 'maplibre', basemap: 'liberty', layers: [] });
  useAgentLayerStore.setState({
    layers: [],
    rasterLayers: [],
    missingOverlays: [],
    markers: [],
    generation: 0,
  });
  useOgcLayerStore.setState({ layers: [] });
  useDealStore.setState({ deal: null });
});

afterEach(() => {
  stopWatching?.();
  stopWatching = null;
  forgetUnsavedMaps();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('loading a project map', () => {
  it('applies the server map and caches it when the server is ahead', async () => {
    state.maps.set(PROJECT, { id: PROJECT, userId: USER, map: snapshot('2026-08-23T10:00:00Z') });
    api.getProjectState.mockResolvedValue({
      value: snapshot('2026-08-23T11:00:00Z', [canals]),
      updatedAt: '2026-08-23T11:00:00Z',
      updatedBy: 'other-member',
    });

    await loadProjectMap(PROJECT);

    expect(api.getProjectState).toHaveBeenCalledWith(PROJECT, MAP_STATE_KEY);
    expect(useAgentLayerStore.getState().layers.map((layer) => layer.id)).toEqual(['canals']);
    const cached = state.maps.get(PROJECT)?.map as ViewtopiaProject;
    expect(cached.savedAt).toBe('2026-08-23T11:00:00Z');
  });

  it('keeps the changes this browser has not sent yet, and sends them up', async () => {
    const mine = snapshot('2026-08-23T12:00:00Z', [canals]);
    state.maps.set(PROJECT, { id: PROJECT, userId: USER, map: mine, unpushed: true });
    api.getProjectState.mockResolvedValue({
      value: snapshot('2026-08-23T11:00:00Z'),
      updatedAt: '2026-08-23T11:00:00Z',
      updatedBy: 'other-member',
    });

    await loadProjectMap(PROJECT);

    expect(useAgentLayerStore.getState().layers.map((layer) => layer.id)).toEqual(['canals']);
    expect(api.replaceProjectState).toHaveBeenCalledWith(
      PROJECT,
      MAP_STATE_KEY,
      expect.objectContaining({ agentLayers: [canals] }),
      '2026-08-23T11:00:00Z',
    );
  });

  it('sends up a cached map the server has never seen', async () => {
    const mine = snapshot('2026-08-23T12:00:00Z', [canals]);
    state.maps.set(PROJECT, { id: PROJECT, userId: USER, map: mine });

    await loadProjectMap(PROJECT);

    expect(api.replaceProjectState).toHaveBeenCalledWith(PROJECT, MAP_STATE_KEY, mine, null);
  });

  it('sends nothing up when the server already has the newer map', async () => {
    state.maps.set(PROJECT, { id: PROJECT, userId: USER, map: snapshot('2026-08-23T10:00:00Z') });
    api.getProjectState.mockResolvedValue({
      value: snapshot('2026-08-23T11:00:00Z', [canals]),
      updatedAt: '2026-08-23T11:00:00Z',
      updatedBy: 'other-member',
    });

    await loadProjectMap(PROJECT);

    expect(api.replaceProjectState).not.toHaveBeenCalled();
  });

  it('falls back to the cache when the server cannot be reached', async () => {
    state.maps.set(PROJECT, { id: PROJECT, userId: USER, map: snapshot('2026-08-23T10:00:00Z', [canals]) });
    api.getProjectState.mockRejectedValue(new Error('offline'));

    await loadProjectMap(PROJECT);

    expect(useAgentLayerStore.getState().layers.map((layer) => layer.id)).toEqual(['canals']);
  });

  it('leaves what is on screen alone when neither side has a map', async () => {
    useAgentLayerStore.getState().addLayer(canals);

    await loadProjectMap(PROJECT);

    expect(useAgentLayerStore.getState().layers.map((layer) => layer.id)).toEqual(['canals']);
  });
});

describe('saving on a debounce', () => {
  beforeEach(() => loadProjectMap(PROJECT));

  it('saves nothing when only the camera moved', async () => {
    await openServerMap(snapshot('2026-08-23T10:00:00Z', [canals]));
    watch(activeProject);

    setSharedCamera({ longitude: 2.35, latitude: 48.85, zoom: 12, bearing: 0, pitch: 0 });
    scheduleMapSave(activeProject);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).not.toHaveBeenCalled();
  });

  it('saves nothing for a member who may only view the project', async () => {
    watch(() => ({ ...activeProject(), role: 'viewer' }));

    useAgentLayerStore.getState().addLayer(canals);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).not.toHaveBeenCalled();
  });

  it('sends one save however many changes land inside the wait', async () => {
    watch(activeProject);

    useAgentLayerStore.getState().addLayer(canals);
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS - 1);
    useAppStore.getState().setBasemap('dark');
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS - 1);
    expect(api.replaceProjectState).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
    const [projectId, key, saved] = api.replaceProjectState.mock.calls[0] as [
      string,
      string,
      ViewtopiaProject,
    ];
    expect(projectId).toBe(PROJECT);
    expect(key).toBe(MAP_STATE_KEY);
    expect(saved.agentLayers.map((layer) => layer.id)).toEqual(['canals']);
    expect(saved.basemap).toBe('dark');
  });

  it('saves a 3D model layer added to the map', async () => {
    const model = { id: 'a1b2', name: 'tower.ifc', url: '/tiles/v1/assets/a1b2/tileset.json', visible: true };
    watch(activeProject);

    useTiles3dLayerStore.getState().putLayer(model);
    await vi.runAllTimersAsync();

    const saved = api.replaceProjectState.mock.calls[0][2] as ViewtopiaProject;
    expect(saved.tiles3dLayers).toEqual([model]);
    useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  });

  it('saves when the element selection or the model section of a 3D model changes', async () => {
    const model = { id: 'a1b2', name: 'tower.ifc', url: '/tiles/v1/assets/a1b2/tileset.json', visible: true };
    const tileset = { clippingPlanes: undefined } as unknown as Cesium3DTileset;
    useTiles3dLayerStore.setState({ layers: [model], loaded: { a1b2: tileset } });
    useElementStore.getState().openModel(model);
    watch(activeProject);

    useElementStore.getState().selectElements(['wall-1']);
    await vi.runAllTimersAsync();
    applyTilesetSection(tileset, { axis: 'z', position: 2, flip: false, enabled: true }, () => undefined);
    await vi.runAllTimersAsync();

    const saves = api.replaceProjectState.mock.calls.map(
      (call) => (call[2] as ViewtopiaProject).modelStatesByAsset as Record<string, SavedModelState> | undefined,
    );
    expect(saves).toHaveLength(2);
    expect(saves[0]?.a1b2.selected).toEqual(['wall-1']);
    expect(saves[1]?.a1b2.section).toEqual({ axis: 'z', position: 2, flip: false, enabled: true, outlined: true });
    useElementStore.setState({ model: null, selected: new Set(), hidden: new Set(), isolated: null, focused: null });
    useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  });

  it('writes nothing while no project is active', async () => {
    watch(() => null);

    useAgentLayerStore.getState().addLayer(canals);
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).not.toHaveBeenCalled();
  });
});

describe('the project deal', () => {
  const shortlisted: Deal = {
    name: 'Queen West expansion',
    status: 'shortlisted',
    shortlist: [{ featureId: 'parcel-1', label: '100 King St W' }],
    commentIds: ['thread-1'],
  };

  it('goes to the server when it changes', async () => {
    await loadProjectMap(PROJECT);
    watch(activeProject);

    useDealStore.getState().setDeal(startDeal('Queen West expansion'));
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
    const [, , saved] = api.replaceProjectState.mock.calls[0] as [string, string, ViewtopiaProject];
    expect(saved.deal).toEqual(startDeal('Queen West expansion'));
  });

  it('comes back from the server when the project loads after a reload', async () => {
    api.getProjectState.mockResolvedValue({
      value: { ...snapshot('2026-09-23T10:00:00.000Z'), deal: shortlisted },
    });

    await loadProjectMap(PROJECT);

    expect(useDealStore.getState().deal).toEqual(shortlisted);
  });
});

describe('a save the server refused', () => {
  beforeEach(() => loadProjectMap(PROJECT));

  it('still writes the cache, so nothing on screen is lost', async () => {
    api.replaceProjectState.mockRejectedValue(new Error('offline'));

    await saveProjectMap(PROJECT, 'Venice');

    expect(state.maps.has(PROJECT)).toBe(true);
  });

  it.each([403, 404])('is not sent again after a %i, which the server answers every time', async (status) => {
    api.replaceProjectState.mockRejectedValue(new PtolemyRequestError(status, '', 'PUT', '/state/map'));
    await saveProjectMap(PROJECT, 'Venice');

    await pushUnsavedMaps();

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
  });

  it('goes out again on the next change', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    await saveProjectMap(PROJECT, 'Venice');
    expect(api.replaceProjectState).toHaveBeenCalledOnce();

    watch(activeProject);
    useAgentLayerStore.getState().addLayer(canals);
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    await vi.runAllTimersAsync();

    // the change's own save, then the one the server refused earlier
    expect(api.replaceProjectState.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('goes out again when the browser says it is online', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    await saveProjectMap(PROJECT, 'Venice');

    watch(activeProject);
    window.dispatchEvent(new Event('online'));
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).toHaveBeenCalledTimes(2);
  });

  it('is reported until the server takes the map', async () => {
    notifications.clean();
    await openServerMap(snapshot('2026-07-01T00:00:00.000Z', [canals]));
    useAgentLayerStore.setState({ layers: [canals, layerNamed('parcels')] });
    api.replaceProjectState.mockRejectedValueOnce(
      new PtolemyRequestError(413, 'too large', 'PUT', '/projects/project-1/state/map'),
    );

    await saveProjectMap(PROJECT, 'Venice');
    const [notice] = notificationsStore.getState().notifications;
    expect(notice.title).toBe('Map of project Venice not saved');
    expect(notice.message).toContain('too large for the server');

    await pushUnsavedMaps();
    expect(notificationsStore.getState().notifications).toEqual([]);
  });

  it('is not reported when the request never reached the server', async () => {
    notifications.clean();
    await openServerMap(snapshot('2026-07-01T00:00:00.000Z', [canals]));
    api.replaceProjectState.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await saveProjectMap(PROJECT, 'Venice');

    expect(notificationsStore.getState().notifications).toEqual([]);
  });

  it('stops retrying once the server takes it', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    await saveProjectMap(PROJECT, 'Venice');

    await pushUnsavedMaps();
    expect(api.replaceProjectState).toHaveBeenCalledTimes(2);

    await pushUnsavedMaps();
    expect(api.replaceProjectState).toHaveBeenCalledTimes(2);
  });

  it('drops a queued project whose cached map is gone', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    await saveProjectMap(PROJECT, 'Venice');

    state.maps.delete(PROJECT);
    await pushUnsavedMaps();

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
  });
});

describe('the attachment behind an overlay that was removed', () => {
  beforeEach(async () => {
    await openServerMap(withOverlay('2026-08-23T10:00:00Z'));
    await vi.waitFor(() => expect(useAgentLayerStore.getState().rasterLayers).toHaveLength(1));
  });

  it('is deleted once the server has taken the snapshot that drops it', async () => {
    useAgentLayerStore.getState().removeRasterLayer(sitePlan.id);

    await saveProjectMap(PROJECT, 'Venice');

    expect(api.deleteProjectAttachment).toHaveBeenCalledWith(PROJECT, 'attachment-1');
    const [saved] = api.replaceProjectState.mock.invocationCallOrder;
    const [deleted] = api.deleteProjectAttachment.mock.invocationCallOrder;
    expect(deleted).toBeGreaterThan(saved);
  });

  it('stays while the server has not taken that snapshot', async () => {
    api.replaceProjectState.mockRejectedValue(new Error('offline'));
    useAgentLayerStore.getState().removeRasterLayer(sitePlan.id);

    await saveProjectMap(PROJECT, 'Venice');

    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();
  });

  it('stays while the map still draws the overlay', async () => {
    await saveProjectMap(PROJECT, 'Venice');

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();
  });

  it('is deleted on the retry after the server refused the snapshot that dropped it', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    useAgentLayerStore.getState().removeRasterLayer(sitePlan.id);

    await saveProjectMap(PROJECT, 'Venice');
    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();

    await pushUnsavedMaps();

    expect(api.deleteProjectAttachment).toHaveBeenCalledWith(PROJECT, 'attachment-1');
  });

  it('is deleted on the retry a later save makes, across a second refused push', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    useAgentLayerStore.getState().removeRasterLayer(sitePlan.id);

    await saveProjectMap(PROJECT, 'Venice');
    useAgentLayerStore.getState().addLayer(canals);
    await saveProjectMap(PROJECT, 'Venice');
    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();

    await pushUnsavedMaps();

    expect(api.deleteProjectAttachment).toHaveBeenCalledWith(PROJECT, 'attachment-1');
  });

  it('stays when the overlay is drawn again before the retry goes through', async () => {
    api.replaceProjectState.mockRejectedValueOnce(new Error('offline'));
    const [drawn] = useAgentLayerStore.getState().rasterLayers;
    useAgentLayerStore.getState().removeRasterLayer(sitePlan.id);

    await saveProjectMap(PROJECT, 'Venice');
    useAgentLayerStore.getState().addRasterLayer(drawn);
    await saveProjectMap(PROJECT, 'Venice');

    expect(api.replaceProjectState).toHaveBeenCalledTimes(2);
    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();
  });
});

describe('an overlay whose bitmap is not on screen yet', () => {
  it('stays in a save made while the bitmap downloads', async () => {
    api.getProjectAttachmentDataUrl.mockReturnValue(new Promise(() => {}));
    await openServerMap(withOverlay('2026-08-23T10:00:00Z'));
    useAgentLayerStore.getState().addLayer(canals);

    await saveProjectMap(PROJECT, 'Venice');

    expect(savedMap().imageOverlays).toEqual([sitePlan]);
    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();
  });

  it('stays in a save made after the download failed', async () => {
    const download = Promise.reject(new PtolemyRequestError(503, '', 'GET', '/attachments'));
    api.getProjectAttachmentDataUrl.mockReturnValue(download);
    await openServerMap(withOverlay('2026-08-23T10:00:00Z'));
    await vi.runAllTimersAsync();
    useAgentLayerStore.getState().addLayer(canals);

    await saveProjectMap(PROJECT, 'Venice');

    expect(savedMap().imageOverlays).toEqual([sitePlan]);
    expect(api.deleteProjectAttachment).not.toHaveBeenCalled();
  });
});

describe('a map another member saved first', () => {
  it('is merged with this one, on screen and in the next save', async () => {
    await openServerMap(snapshot('2026-08-23T10:00:00Z', [canals]));
    useAgentLayerStore.getState().addLayer(layerNamed('parks'));
    api.replaceProjectState.mockRejectedValueOnce(
      new PtolemyRequestError(409, 'the state changed', 'PUT', '/state/map'),
    );
    api.getProjectState.mockResolvedValue({
      value: snapshot('2026-08-23T11:00:00Z', [canals, layerNamed('rivers')]),
      updatedAt: 'version-2',
      updatedBy: 'other-member',
    });

    await saveProjectMap(PROJECT, 'Venice');

    expect(api.replaceProjectState.mock.calls.map((call) => call[3])).toEqual([
      'version-1',
      'version-2',
    ]);
    const everyLayer = ['canals', 'parks', 'rivers'];
    expect(savedMap().agentLayers.map((layer) => layer.id).sort()).toEqual(everyLayer);
    expect(layerIdsOnScreen().sort()).toEqual(everyLayer);
    expect(state.maps.get(PROJECT)?.unpushed).toBe(false);
  });
});

describe('a live map on screen', () => {
  afterEach(() => {
    useLiveStore.setState({ documentId: null, openingShareLink: false });
  });

  it('is not replaced by the active project when a share link is opening', async () => {
    useLiveStore.setState({ openingShareLink: true });
    useAgentLayerStore.getState().addLayer(layerNamed('shared'));
    api.getProjectState.mockResolvedValue({
      value: snapshot('2026-08-23T10:00:00Z', [canals]),
      updatedAt: 'version-1',
    });

    await restoreProjectMap(activeProject());

    expect(layerIdsOnScreen()).toEqual(['shared']);
  });

  it('is not replaced when it is joined while the project map is being read', async () => {
    let answer: (state: unknown) => void = () => {};
    api.getProjectState.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    const restoring = restoreProjectMap(activeProject());
    await vi.advanceTimersByTimeAsync(0);
    useLiveStore.setState({ documentId: 'doc-1' });
    useAgentLayerStore.getState().addLayer(layerNamed('shared'));
    answer({ value: snapshot('2026-08-23T10:00:00Z', [canals]), updatedAt: 'version-1' });
    await restoring;

    expect(layerIdsOnScreen()).toEqual(['shared']);
  });

  it('is never saved into the project, which reopens when the live map is left', async () => {
    await openServerMap(snapshot('2026-08-23T10:00:00Z', [canals]));
    watch(activeProject);

    useLiveStore.setState({ documentId: 'doc-1' });
    useAgentLayerStore.getState().addLayer(layerNamed('shared'));
    await vi.runAllTimersAsync();
    expect(api.replaceProjectState).not.toHaveBeenCalled();

    useLiveStore.setState({ documentId: null });
    await vi.runAllTimersAsync();

    expect(layerIdsOnScreen()).toEqual(['canals']);
    expect(api.replaceProjectState).not.toHaveBeenCalled();
  });

  it('is joined after the changes still waiting for a save are saved', async () => {
    await openServerMap(snapshot('2026-08-23T10:00:00Z'));
    watch(activeProject);
    useAgentLayerStore.getState().addLayer(canals);

    useLiveStore.setState({ documentId: 'doc-1' });
    useAgentLayerStore.getState().addLayer(layerNamed('shared'));
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
    expect(savedMap().agentLayers.map((layer) => layer.id)).toEqual(['canals']);
  });
});

describe('a cached map a previous session left unpushed', () => {
  it('goes up when watching starts, for a project that is not the open one', async () => {
    const stale = snapshot('2026-08-23T09:00:00Z', [canals]);
    state.maps.set('project-2', { id: 'project-2', userId: USER, map: stale, unpushed: true });

    watch(activeProject);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).toHaveBeenCalledWith('project-2', MAP_STATE_KEY, stale, null);
    expect(state.maps.get('project-2')?.unpushed).toBe(false);
  });

  it('is left alone when the server already took it', async () => {
    state.maps.set(PROJECT, {
      id: PROJECT,
      userId: USER,
      map: snapshot('2026-08-23T09:00:00Z'),
      unpushed: false,
    });

    watch(activeProject);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).not.toHaveBeenCalled();
  });
});

describe('scheduleMapSave on its own', () => {
  it('waits the debounce before it writes anything', async () => {
    await loadProjectMap(PROJECT);
    scheduleMapSave(activeProject);
    expect(api.replaceProjectState).not.toHaveBeenCalled();

    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS);
    await vi.runAllTimersAsync();

    expect(api.replaceProjectState).toHaveBeenCalledOnce();
  });
});
