import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { notifications, notificationsStore } from '@mantine/notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface SavedMap {
  value: unknown;
  updatedAt: string;
  updatedBy: string;
}

const ptolemy = vi.hoisted(() => ({
  projects: [] as Array<{ id: string; workspaceId: string; name: string; roles: Record<string, string> }>,
  workspaces: [] as Array<{ id: string; name: string }>,
  maps: new Map<string, unknown>(),
  saves: 0,
}));
const cache = vi.hoisted(() => ({
  maps: new Map<string, { id: string; userId: string; map: unknown; unpushed: boolean }>(),
}));

vi.mock('../../src/projects/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/projects/api')>();
  const { signedInSubject } = await import('./stubs/sessions');
  const roleIn = (projectId: string) =>
    ptolemy.projects.find((project) => project.id === projectId)?.roles[signedInSubject() ?? ''];
  const requireRole = (projectId: string, method: string) => {
    if (signedInSubject() === null) throw new real.PtolemyRequestError(401, '', method, projectId);
    if (!roleIn(projectId)) throw new real.PtolemyRequestError(404, '', method, projectId);
  };
  return {
    ...real,
    listWorkspaces: async () =>
      ptolemy.workspaces.map((workspace) => ({ ...workspace, role: 'owner' })),
    listProjects: async () =>
      ptolemy.projects
        .filter((project) => roleIn(project.id))
        .map((project) => ({ ...project, role: roleIn(project.id) })),
    getProjectState: async (projectId: string) => {
      requireRole(projectId, 'GET');
      return ptolemy.maps.get(projectId) ?? null;
    },
    putProjectState: async () => undefined,
    replaceProjectState: async (
      projectId: string,
      _key: string,
      value: unknown,
      expected: string | null,
    ) => {
      requireRole(projectId, 'PUT');
      const saved = ptolemy.maps.get(projectId) as SavedMap | undefined;
      if ((saved?.updatedAt ?? null) !== expected) {
        throw new real.PtolemyRequestError(409, '', 'PUT', projectId);
      }
      ptolemy.saves += 1;
      const updatedAt = `save-${ptolemy.saves}`;
      ptolemy.maps.set(projectId, { value: structuredClone(value), updatedAt, updatedBy: '' });
      return updatedAt;
    },
  };
});

vi.mock('../../src/offline/db', () => ({
  projectMaps: {
    getAll: async () => [...cache.maps.values()],
    get: async (userId: string, id: string) => cache.maps.get(`${userId} ${id}`),
    put: async (entry: { id: string; userId: string; map: unknown; unpushed: boolean }) => {
      cache.maps.set(`${entry.userId} ${entry.id}`, entry);
    },
    remove: async (userId: string, id: string) => {
      cache.maps.delete(`${userId} ${id}`);
    },
    clear: async () => cache.maps.clear(),
  },
  overlayImages: { get: async () => undefined, put: async () => undefined },
}));

import { signIn } from './stubs/sessions';
import { useAuthStore, endRefusedSession } from '../../src/features/auth/store';
import { startDeal } from '../../src/features/deals/deal';
import { useDealStore } from '../../src/features/deals/store';
import type { ViewtopiaProject } from '../../src/features/project/projectFile';
import { startDocumentBridge } from '../../src/live/documentBridge';
import { emptyLiveDocument } from '../../src/live/types';
import { useLiveStore } from '../../src/live/liveStore';
import { watchAccount } from '../../src/projects/accountChange';
import {
  captureMapOnScreen,
  forgetUnsavedMaps,
  restoreMapOnScreen,
  saveProjectMap,
} from '../../src/projects/mapSync';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { useWorkspacesStore } from '../../src/projects/workspacesStore';
import { ProjectSwitcher } from '../../src/projects/ProjectSwitcher';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAnnotationStore } from '../../src/store/annotations';
import { useAppStore } from '../../src/store/app';
import { useChatStore } from '../../src/store/chat';
import { useDrawStore } from '../../src/store/draw';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';

const HARBOUR = 'harbour';
const CAMPUS = 'campus';

function layerNamed(id: string): AgentLayer {
  return {
    id,
    name: id,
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
}

function mapWith(...layerIds: string[]): ViewtopiaProject {
  return {
    app: 'viewtopia',
    schemaVersion: 2,
    name: 'Harbour',
    savedAt: '2026-12-01T00:00:00Z',
    renderer: 'maplibre',
    basemap: 'liberty',
    camera: { lng: 12.33, lat: 45.44, height: 1e5, heading: 0, pitch: -30, roll: 0 },
    splitView: { active: false, comparePanes: [] },
    agentLayers: layerIds.map(layerNamed),
    markers: [],
    ogcLayers: [],
    tiles3dLayers: [],
    modelStatesByAsset: {},
    imageOverlays: [],
  };
}

function saveOnServer(projectId: string, ...layerIds: string[]): void {
  ptolemy.saves += 1;
  ptolemy.maps.set(projectId, {
    value: mapWith(...layerIds),
    updatedAt: `save-${ptolemy.saves}`,
    updatedBy: 'grace',
  });
}

function addProject(id: string, roles: Record<string, string>): void {
  ptolemy.projects.push({ id, workspaceId: 'workspace-1', name: id, roles });
}

function draw(layerId: string): void {
  act(() => useAgentLayerStore.getState().addLayer(layerNamed(layerId)));
}

function layerIdsOnScreen(): string[] {
  return useAgentLayerStore.getState().layers.map((layer) => layer.id).sort();
}

function layerIdsOnServer(projectId: string): string[] | null {
  const saved = ptolemy.maps.get(projectId) as { value: ViewtopiaProject } | undefined;
  return saved ? saved.value.agentLayers.map((layer) => layer.id).sort() : null;
}

function signOut(): void {
  act(() => useAuthStore.getState().logout());
}

async function projectOpened(projectId: string): Promise<void> {
  await waitFor(() => {
    expect(useProjectsStore.getState().activeProjectId).toBe(projectId);
    expect(useProjectsStore.getState().loading).toBe(false);
  });
}

const QUESTION = /is not saved in any project/;

let stops: Array<() => void> = [];

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }),
  );
  ptolemy.projects = [];
  ptolemy.workspaces = [{ id: 'workspace-1', name: 'Port authority' }];
  ptolemy.maps.clear();
  cache.maps.clear();
  forgetUnsavedMaps();
  notifications.clean();
  useAuthStore.setState({ ...useAuthStore.getInitialState(), token: null, loggedIn: false, lastUserId: null });
  useProjectsStore.setState({ items: [], activeProjectId: null, loading: false });
  useWorkspacesStore.setState({ items: [], activeWorkspaceId: null, loading: false });
  useAgentLayerStore.getState().clear();
  useOgcLayerStore.setState({ layers: [] });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  useDealStore.setState({ deal: null });
  useAnnotationStore.getState().setAnnotations([]);
  useAppStore.setState({ layers: [], bookmarks: [], renderer: 'maplibre', basemap: 'liberty' });
  useChatStore.setState({ sessions: [], activeSessionId: null });
  useDrawStore.getState().clearAll();
  localStorage.clear();
  stops = [watchAccount()];
  render(
    <MantineProvider env="test">
      <ModalsProvider>
        <ProjectSwitcher />
      </ModalsProvider>
    </MantineProvider>,
  );
});

afterEach(() => {
  cleanup();
  for (const stop of stops) stop();
  useLiveStore.setState({ documentId: null, guest: false, openingShareLink: false });
  vi.unstubAllGlobals();
});

describe('the first sign-in of a browser', () => {
  beforeEach(() => {
    addProject(HARBOUR, { ada: 'owner' });
    saveOnServer(HARBOUR, 'docks');
  });

  it('opens the project with no question when the map is empty', async () => {
    await signIn('ada');
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['docks']);
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it('adds the map drawn before it to the project when the user says so', async () => {
    draw('sketch');
    await signIn('ada');

    await screen.findByText(QUESTION);
    expect(layerIdsOnScreen()).toEqual(['sketch']);
    fireEvent.click(screen.getByRole('button', { name: 'Add to project' }));
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['docks', 'sketch']);
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks', 'sketch']);
  });

  it('drops that map when the user says so', async () => {
    draw('sketch');
    await signIn('ada');

    fireEvent.click(await screen.findByRole('button', { name: 'Drop it' }));
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['docks']);
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks']);
  });

  it('asks before a project with no saved map takes that map', async () => {
    ptolemy.maps.clear();
    draw('sketch');
    await signIn('ada');

    fireEvent.click(await screen.findByRole('button', { name: 'Drop it' }));
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual([]);
    expect(layerIdsOnServer(HARBOUR)).toBeNull();
  });

  it('offers a file for that map when the user may only view the project', async () => {
    ptolemy.projects[0].roles = { ada: 'viewer' };
    draw('sketch');
    await signIn('ada');

    await screen.findByText(QUESTION);
    expect(screen.queryByRole('button', { name: 'Add to project' })).toBeNull();
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:map', revokeObjectURL: () => {} }));
    fireEvent.click(screen.getByRole('button', { name: 'Save to a file' }));
    await projectOpened(HARBOUR);

    expect(downloads).toEqual(['map-before-sign-in.viewtopia.json']);
    expect(layerIdsOnScreen()).toEqual(['docks']);
  });
});

describe('the same user signing in again', () => {
  beforeEach(async () => {
    addProject(HARBOUR, { ada: 'owner' });
    saveOnServer(HARBOUR, 'docks');
    await signIn('ada');
    await projectOpened(HARBOUR);
  });

  it.each([
    ['a sign-out', signOut],
    ['a refused session', () => act(() => endRefusedSession())],
  ])('keeps what was drawn after %s, merged with what others saved', async (_name, endSession) => {
    endSession();
    draw('sketch');
    saveOnServer(HARBOUR, 'docks', 'cranes');

    await signIn('ada');
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['cranes', 'docks', 'sketch']);
    expect(layerIdsOnServer(HARBOUR)).toEqual(['cranes', 'docks', 'sketch']);
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it('keeps it through a single sign-on, which loads the page again', async () => {
    act(() => endRefusedSession());
    draw('sketch');
    const kept = await captureMapOnScreen();
    forgetUnsavedMaps();
    act(() => useAgentLayerStore.getState().clear());
    act(() => restoreMapOnScreen(structuredClone(kept)));
    saveOnServer(HARBOUR, 'docks', 'cranes');

    await signIn('ada');
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['cranes', 'docks', 'sketch']);
    expect(layerIdsOnServer(HARBOUR)).toEqual(['cranes', 'docks', 'sketch']);
    expect(screen.queryByText(QUESTION)).toBeNull();
  });

  it('gets the newest map when nothing was drawn, and saves nothing', async () => {
    signOut();
    saveOnServer(HARBOUR, 'docks', 'cranes');
    const saves = ptolemy.saves;

    await signIn('ada');
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['cranes', 'docks']);
    expect(ptolemy.saves).toBe(saves);
  });

  it('keeps the screen when the server cannot be read', async () => {
    signOut();
    draw('sketch');
    ptolemy.maps.get = () => {
      throw new TypeError('Failed to fetch');
    };
    await signIn('ada');
    await projectOpened(HARBOUR);
    Reflect.deleteProperty(ptolemy.maps, 'get');

    expect(layerIdsOnScreen()).toEqual(['docks', 'sketch']);
    await act(() => saveProjectMap(HARBOUR, 'Harbour'));
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks', 'sketch']);
  });

  it('gets the edit still waiting for a save at sign-out back after a reload', async () => {
    draw('sketch');
    signOut();

    await waitFor(() => expect(cache.maps.get(`ada ${HARBOUR}`)?.unpushed).toBe(true));
    const cached = cache.maps.get(`ada ${HARBOUR}`)?.map as ViewtopiaProject;
    expect(cached.agentLayers.map((layer) => layer.id)).toEqual(['docks', 'sketch']);
  });
});

describe('a different user signing in', () => {
  beforeEach(async () => {
    addProject(HARBOUR, { ada: 'owner', grace: 'owner' });
    addProject(CAMPUS, { grace: 'owner' });
    saveOnServer(HARBOUR, 'docks');
    await signIn('ada');
    await projectOpened(HARBOUR);
  });

  it('does not get the previous map, on screen or in a project', async () => {
    ptolemy.projects[0].roles = { ada: 'owner' };
    draw('sketch');
    act(() => useDealStore.getState().setDeal(startDeal('Quay sale')));
    signOut();
    draw('after sign-out');

    await signIn('grace');
    await projectOpened(CAMPUS);
    await act(() => saveProjectMap(CAMPUS, 'Campus'));

    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(layerIdsOnScreen()).toEqual([]);
    expect(useDealStore.getState().deal).toBeNull();
    expect(layerIdsOnServer(CAMPUS)).toEqual([]);
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks']);
  });

  it('does not send the unsent map of the previous user, who sends it later', async () => {
    draw('sketch');
    signOut();
    await signIn('grace');
    await projectOpened(HARBOUR);
    expect(layerIdsOnScreen()).toEqual(['docks']);
    await act(() => useProjectsStore.getState().switchTo(CAMPUS));
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks']);

    signOut();
    await signIn('ada');
    await projectOpened(HARBOUR);

    expect(layerIdsOnScreen()).toEqual(['docks', 'sketch']);
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks', 'sketch']);
  });

  it('sees no annotation, bookmark, chat or drawing of the previous user, who gets the first three back', async () => {
    act(() => {
      useAnnotationStore.getState().addAnnotation({ id: 'a-1', label: 'Leak', color: 'red', lat: 1, lng: 2, createdAt: 1 });
      useAppStore.getState().addBookmark({ id: 'b-1', name: 'Quay', lat: 1, lng: 2, zoom: 3, createdAt: 1 });
      useChatStore.getState().createSession('Tides');
      useDrawStore.setState({
        features: [{ id: 'd-1', type: 'Point', coords: [[1, 2]], color: 'red', lineWidth: 1 }],
      });
    });
    const names = () => ({
      annotations: useAnnotationStore.getState().annotations.map((annotation) => annotation.label),
      bookmarks: useAppStore.getState().bookmarks.map((bookmark) => bookmark.name),
      sessions: useChatStore.getState().sessions.map((session) => session.name),
      drawings: useDrawStore.getState().features.length,
    });
    signOut();

    await signIn('grace');
    await projectOpened(HARBOUR);
    expect(names()).toEqual({ annotations: [], bookmarks: [], sessions: [], drawings: 0 });

    signOut();
    await signIn('ada');
    await projectOpened(HARBOUR);
    expect(names()).toEqual({ annotations: ['Leak'], bookmarks: ['Quay'], sessions: ['Tides'], drawings: 0 });
  });
});

describe('a guest on a live map', () => {
  beforeEach(() => {
    stops.push(startDocumentBridge());
    addProject(HARBOUR, { ada: 'owner', grace: 'owner' });
    saveOnServer(HARBOUR, 'docks');
  });

  function joinAsGuest(): void {
    act(() => {
      useLiveStore.setState({ documentId: 'doc-1', guest: true, role: 'edit', document: emptyLiveDocument() });
      useAgentLayerStore.getState().addLayer(layerNamed('shared'));
    });
  }

  it('keeps the live map when signing in, and gets the project after leaving it', async () => {
    joinAsGuest();
    await signIn('ada');
    await projectOpened(HARBOUR);
    expect(layerIdsOnScreen()).toEqual(['shared']);
    expect(useLiveStore.getState().documentId).toBe('doc-1');

    act(() => useLiveStore.getState().disconnect());

    await waitFor(() => expect(layerIdsOnScreen()).toEqual(['docks']));
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks']);
  });

  it('leaves the live map when the account is not the one used before', async () => {
    await signIn('grace');
    await projectOpened(HARBOUR);
    act(() =>
      useAppStore.getState().addBookmark({ id: 'b-1', name: 'Quay', lat: 1, lng: 2, zoom: 3, createdAt: 1 }),
    );
    signOut();
    joinAsGuest();
    const sent = vi.spyOn(useLiveStore.getState(), 'sendOperations');

    await signIn('ada');
    await projectOpened(HARBOUR);

    expect(useLiveStore.getState().documentId).toBeNull();
    expect(sent).not.toHaveBeenCalled();
    expect(layerIdsOnScreen()).toEqual(['docks']);
    expect(useAppStore.getState().bookmarks).toEqual([]);
    expect(notificationsStore.getState().notifications.map((notice) => notice.title)).toContain('Live map closed');
  });
});

describe('a project the user lost access to', () => {
  it('is reported once, and its map is not sent again', async () => {
    addProject(HARBOUR, { ada: 'owner' });
    saveOnServer(HARBOUR, 'docks');
    await signIn('ada');
    await projectOpened(HARBOUR);
    ptolemy.projects[0].roles = {};
    draw('sketch');

    await act(() => saveProjectMap(HARBOUR, 'Harbour'));
    expect(notificationsStore.getState().notifications).toHaveLength(1);
    expect(cache.maps.get(`ada ${HARBOUR}`)?.unpushed).toBe(false);
  });
});

describe('moving to a workspace with no project', () => {
  beforeEach(async () => {
    addProject(HARBOUR, { ada: 'owner' });
    saveOnServer(HARBOUR, 'docks');
    ptolemy.workspaces.push({ id: 'workspace-2', name: 'Museum' });
    await signIn('ada');
    await projectOpened(HARBOUR);
  });

  it('saves the project first', async () => {
    draw('sketch');

    fireEvent.click(await screen.findByRole('button', { name: 'Port authority' }));
    fireEvent.click(await screen.findByText('Museum'));

    await waitFor(() => expect(useProjectsStore.getState().activeProjectId).toBeNull());
    expect(layerIdsOnServer(HARBOUR)).toEqual(['docks', 'sketch']);
  });
});
