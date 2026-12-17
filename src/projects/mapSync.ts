/**
 * A project's map lives on the server, so every member opens the same one.
 *
 * The snapshot is the same `ViewtopiaProject` a saved project file holds, kept
 * under the project's `map` state key in ptolemy. IndexedDB keeps a copy as the
 * offline cache. A save names the server version it replaces, and a map another
 * member saved in between is merged before it goes up. A save the network
 * refused leaves `unpushed` set on the cached record, so it goes up again on the
 * next change, the next project switch, when the browser says it is online, or
 * when the app starts again after a reload.
 */
import { notifications } from '@mantine/notifications';
import { projectMaps, type ProjectMap, type ServerMap } from '../offline/db';
import {
  applyProject,
  serializeProject,
  storeOverlayImages,
  type ViewtopiaProject,
} from '../features/project/projectFile';
import { liveDocumentTakesScreen, useLiveStore } from '../live/liveStore';
import { useAppStore } from '../store/app';
import { useAgentLayerStore, type AgentRasterLayer } from '../store/agentLayers';
import { useOgcLayerStore } from '../store/ogcLayers';
import { useSplitViewStore } from '../store/splitView';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { useDealStore } from '../features/deals/store';
import { useBimModeStore } from '../features/bim/store';
import { useElementStore } from '../features/elements/store';
import { subscribeTilesetSections } from '../features/scene/tilesetSection';
import {
  deleteProjectAttachment,
  getProjectState,
  PtolemyRequestError,
  replaceProjectState,
} from './api';
import { canonicalJson, mergeProjectMaps } from './mergeProjectMaps';
import { canEdit, type Project } from './types';

export const MAP_STATE_KEY = 'map';

/** How long the map sits still before it goes to the server. */
export const SAVE_DEBOUNCE_MS = 4000;

type SavableProject = Pick<Project, 'id' | 'name' | 'role'>;

interface ProjectOnScreen {
  id: string;
  base: ServerMap | null | undefined;
  savedContent: string | null;
}

let projectOnScreen: ProjectOnScreen | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let lastSave: Promise<void> = Promise.resolve();

function isLive(): boolean {
  return liveDocumentTakesScreen(useLiveStore.getState());
}

function hasStatus(failure: unknown, status: number): boolean {
  return failure instanceof PtolemyRequestError && failure.status === status;
}

function afterLastSave(save: () => Promise<void>): Promise<void> {
  const next = lastSave.then(save);
  lastSave = next.catch(() => undefined);
  return next;
}

function contentOf(map: ViewtopiaProject): string {
  const { name: _name, savedAt: _savedAt, camera: _camera, ...content } = map;
  return canonicalJson(content);
}

async function readServerMap(projectId: string): Promise<ServerMap | null> {
  const state = await getProjectState<ViewtopiaProject>(projectId, MAP_STATE_KEY);
  return state ? { map: state.value, updatedAt: state.updatedAt } : null;
}

function mergedOnto(server: ServerMap | null, local: ProjectMap): ProjectMap {
  return {
    id: local.id,
    map: server
      ? mergeProjectMaps({ base: local.base?.map, ours: local.map, theirs: server.map })
      : local.map,
    unpushed: true,
    base: server,
  };
}

async function newestMap(projectId: string): Promise<ProjectMap | null> {
  const cached = await projectMaps.get(projectId);
  let server: ServerMap | null;
  try {
    server = await readServerMap(projectId);
  } catch (failure) {
    if (!cached) throw failure;
    console.warn('could not read the project map from the server', failure);
    return cached;
  }

  if (cached && (cached.unpushed || !server)) {
    const merged = mergedOnto(server, cached);
    await projectMaps.put(merged);
    return merged;
  }
  if (!server) return null;
  const entry: ProjectMap = { id: projectId, map: server.map, unpushed: false, base: server };
  await projectMaps.put(entry);
  return entry;
}

async function openNewestMap(projectId: string, mayDraw: () => boolean): Promise<void> {
  projectOnScreen = null;
  let newest: ProjectMap | null;
  try {
    newest = await newestMap(projectId);
  } catch (failure) {
    console.warn('could not read the project map', failure);
    notifications.show({
      title: 'Project map not loaded',
      message:
        'The server did not return it. Reload the page to try again. Changes made until then are not saved to the project.',
      color: 'red',
    });
    return;
  }
  if (!mayDraw()) return;

  if (newest) {
    applyProject(newest.map, projectId);
  } else {
    // a new project keeps the map on screen, whose overlays are attachments of another project
    useAgentLayerStore.setState((state) => ({
      rasterLayers: state.rasterLayers.map(({ attachmentId: _other, ...overlay }) => overlay),
    }));
  }
  if (!isLive()) {
    projectOnScreen = {
      id: projectId,
      base: newest ? newest.base : null,
      savedContent: newest ? contentOf(serializeProject('')) : null,
    };
  }
  if (newest?.unpushed) await pushMap(newest);
}

/**
 * Put the project's map on screen: the server's, with the changes this browser
 * has not sent yet. A project nobody has left a map in keeps what is on screen,
 * so switching into a fresh one never throws work away.
 */
export function loadProjectMap(projectId: string): Promise<void> {
  return afterLastSave(() => openNewestMap(projectId, () => true));
}

export async function restoreProjectMap(projectId: string): Promise<void> {
  if (isLive()) return;
  // the user can join a live map while the project map is being read
  await afterLastSave(() => openNewestMap(projectId, () => !isLive()));
}

interface CapturedMap {
  entry: ProjectMap;
  overlays: AgentRasterLayer[];
}

function captureMap(projectId: string, name: string): CapturedMap | null {
  if (projectOnScreen?.id !== projectId) return null;
  return {
    entry: {
      id: projectId,
      map: serializeProject(name),
      unpushed: true,
      base: projectOnScreen.base,
    },
    overlays: useAgentLayerStore.getState().rasterLayers,
  };
}

async function saveCapturedMap({ entry, overlays }: CapturedMap): Promise<void> {
  const uploaded = await storeOverlayImages(overlays, entry.id).catch((failure: unknown) => {
    console.warn('could not upload an overlay bitmap', failure);
    return new Map<string, string>();
  });
  const saving: ProjectMap = {
    ...entry,
    map: {
      ...entry.map,
      imageOverlays: entry.map.imageOverlays.map((overlay) => {
        const attachmentId = uploaded.get(overlay.id);
        return attachmentId ? { ...overlay, attachmentId } : overlay;
      }),
    },
  };
  // cache first, so a push that hangs or fails cannot lose what is on screen
  await projectMaps.put(saving);
  await pushMap(saving);
}

/**
 * Write what is on screen to the cache and to the server. A server that refuses
 * leaves the cache written and the project queued for the next push.
 */
export function saveProjectMap(projectId: string, name: string): Promise<void> {
  return afterLastSave(async () => {
    const captured = captureMap(projectId, name);
    if (captured) await saveCapturedMap(captured);
  });
}

function attachmentIdsOf(map: ViewtopiaProject | undefined): string[] {
  return (map?.imageOverlays ?? []).flatMap((overlay) => overlay.attachmentId ?? []);
}

/**
 * Drop the ptolemy attachments the map has stopped drawing. Only after the
 * server took the snapshot that stopped naming them, so another member never
 * reads a snapshot pointing at an attachment that is already gone.
 */
async function deleteDroppedAttachments(
  projectId: string,
  before: ViewtopiaProject | undefined,
  after: ViewtopiaProject,
): Promise<void> {
  const kept = new Set(attachmentIdsOf(after));
  for (const attachmentId of attachmentIdsOf(before)) {
    if (kept.has(attachmentId)) continue;
    await deleteProjectAttachment(projectId, attachmentId).catch((failure: unknown) => {
      console.warn('could not delete the attachment behind a removed overlay', failure);
    });
  }
}

async function mergeWithServer(entry: ProjectMap): Promise<ProjectMap> {
  const server = await readServerMap(entry.id);
  if (projectOnScreen?.id !== entry.id) {
    const merged = mergedOnto(server, entry);
    await projectMaps.put(merged);
    return merged;
  }

  // applyProject reads every overlay's bitmap back from this cache
  await storeOverlayImages(useAgentLayerStore.getState().rasterLayers);
  const onScreen = serializeProject(entry.map.name);
  const merged = mergedOnto(server, { ...entry, map: onScreen });
  if (contentOf(merged.map) !== contentOf(onScreen)) applyProject(merged.map, entry.id);
  projectOnScreen = { ...projectOnScreen, base: server };
  await projectMaps.put(merged);
  return merged;
}

const CONFLICT = 409;
const FORBIDDEN = 403;
const TOO_LARGE = 413;
const MERGES_PER_SAVE = 3;

async function replaceServerMap(entry: ProjectMap, mergesLeft: number): Promise<void> {
  if (entry.base === undefined) {
    await replaceServerMap(await mergeWithServer(entry), mergesLeft - 1);
    return;
  }

  let updatedAt: string;
  try {
    updatedAt = await replaceProjectState(
      entry.id,
      MAP_STATE_KEY,
      entry.map,
      entry.base?.updatedAt ?? null,
    );
  } catch (failure) {
    if (!hasStatus(failure, CONFLICT) || mergesLeft === 0) throw failure;
    await replaceServerMap(await mergeWithServer(entry), mergesLeft - 1);
    return;
  }

  const saved: ServerMap = { map: entry.map, updatedAt };
  await projectMaps.put({ id: entry.id, map: entry.map, unpushed: false, base: saved });
  if (projectOnScreen?.id === entry.id) {
    projectOnScreen = { id: entry.id, base: saved, savedContent: contentOf(entry.map) };
  }
  await deleteDroppedAttachments(entry.id, entry.base?.map, entry.map);
}

function refusedSaveNoticeId(projectId: string): string {
  return `project-map-not-saved-${projectId}`;
}

function showRefusedSave(entry: ProjectMap, failure: PtolemyRequestError): void {
  const remedy =
    failure.status === TOO_LARGE
      ? 'It is too large for the server. Remove a large layer to save it.'
      : `${failure.message}.`;
  notifications.show({
    id: refusedSaveNoticeId(entry.id),
    title: `Map of project ${entry.map.name} not saved`,
    message: `${remedy} The changes are in this browser only, and other members do not see them.`,
    color: 'red',
    autoClose: false,
  });
}

async function pushMap(entry: ProjectMap): Promise<void> {
  try {
    await replaceServerMap(entry, MERGES_PER_SAVE);
    notifications.hide(refusedSaveNoticeId(entry.id));
  } catch (failure) {
    console.warn('could not save the project map to the server', failure);
    // a request that never reached ptolemy is sent again when the browser is online
    if (failure instanceof PtolemyRequestError) showRefusedSave(entry, failure);
    // a member who may only view the project gets the same answer on every retry
    if (hasStatus(failure, FORBIDDEN)) await projectMaps.put({ ...entry, unpushed: false });
  }
}

/** Push every cached map the server has not accepted yet. */
export function pushUnsavedMaps(): Promise<void> {
  return afterLastSave(async () => {
    for (const entry of await projectMaps.getAll()) {
      if (entry.unpushed) await pushMap(entry);
    }
  });
}

/** For a test that needs the queue empty before it starts. */
export function forgetUnsavedMaps(): void {
  void projectMaps.clear();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  projectOnScreen = null;
  lastSave = Promise.resolve();
}

function hasUnsavedChanges(project: SavableProject | null): project is SavableProject {
  if (!project || !canEdit(project.role) || projectOnScreen?.id !== project.id) return false;
  const hasOverlayToUpload = useAgentLayerStore
    .getState()
    .rasterLayers.some((overlay) => !overlay.attachmentId);
  return hasOverlayToUpload || contentOf(serializeProject('')) !== projectOnScreen.savedContent;
}

/**
 * Save the active project's map once the map stops changing. Every change
 * restarts the wait, and each save also retries whatever the server refused
 * earlier.
 */
export function scheduleMapSave(activeProject: () => SavableProject | null): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void saveChangedMap(activeProject()).catch((failure: unknown) => {
      console.warn('could not save the project map', failure);
    });
  }, SAVE_DEBOUNCE_MS);
}

async function saveChangedMap(project: SavableProject | null): Promise<void> {
  if (hasUnsavedChanges(project)) await saveProjectMap(project.id, project.name);
  await pushUnsavedMaps();
}

async function saveBeforeLiveMap(project: SavableProject | null): Promise<void> {
  let captured: CapturedMap | null = null;
  try {
    // peers' layers enter the same stores once the socket answers, so nothing may be awaited before this
    if (hasUnsavedChanges(project)) captured = captureMap(project.id, project.name);
  } finally {
    projectOnScreen = null;
  }
  const leaving = captured;
  if (leaving) await afterLastSave(() => saveCapturedMap(leaving));
}

async function restoreAfterLiveMap(project: SavableProject | null): Promise<void> {
  if (!project) return;
  // applyProject does not write the layer list, which still has the live map's entries
  useAppStore.setState({ layers: [] });
  await restoreProjectMap(project.id);
}

/**
 * Watch everything `serializeProject` reads except the camera, and start the
 * debounce when any of it changes. Returns the unsubscribe, which only a test
 * uses: the app starts this once and keeps it for the session.
 *
 * Starting also pushes every cached map a previous session left unpushed, which
 * is what carries a change made offline across a reload.
 */
export function watchMapForSaving(activeProject: () => SavableProject | null): () => void {
  void pushUnsavedMaps();
  const onChange = () => scheduleMapSave(activeProject);
  const stops = [
    useAppStore.subscribe(onChange),
    useAgentLayerStore.subscribe(onChange),
    useOgcLayerStore.subscribe(onChange),
    useTiles3dLayerStore.subscribe(onChange),
    useSplitViewStore.subscribe(onChange),
    useDealStore.subscribe(onChange),
    useElementStore.subscribe(onChange),
    useBimModeStore.subscribe(onChange),
    subscribeTilesetSections(onChange),
    useLiveStore.subscribe((state, previous) => {
      const live = liveDocumentTakesScreen(state);
      if (live === liveDocumentTakesScreen(previous)) return;
      const change = live ? saveBeforeLiveMap(activeProject()) : restoreAfterLiveMap(activeProject());
      void change.catch((failure: unknown) => {
        console.warn('could not save or reopen the project map around a live map', failure);
      });
    }),
  ];
  const onOnline = () => {
    void pushUnsavedMaps();
  };
  window.addEventListener('online', onOnline);
  return () => {
    for (const stop of stops) stop();
    window.removeEventListener('online', onOnline);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
  };
}
