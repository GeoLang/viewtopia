import { notifications } from '@mantine/notifications';
import { useAppStore, asRenderer, type Renderer, type Basemap, type CustomBasemap } from '../../store/app';
import { BASEMAP_OPTIONS } from '../../hooks/basemapTiles';
import {
  useAgentLayerStore,
  withoutFeedFeatures,
  type AgentLayer,
  type AgentMarker,
  type AgentRasterLayer,
  type ImageOverlayEntry,
} from '../../store/agentLayers';
import { overlayImages } from '../../offline/db';
import {
  getProjectAttachmentDataUrl,
  PtolemyRequestError,
  uploadProjectAttachment,
} from '../../projects/api';
import {
  migrateLegacyChoropleth,
  withDrawnFeatures,
  withoutDrawnFeatures,
} from '../symbology/symbology';
import { useLayerHistoryStore } from '../../store/layerHistory';
import { layerOrder, useLayerOrderStore } from '../../store/layerOrder';
import { isFromLocalFile, useOgcLayerStore, loadPmtilesLayer, type OGCLayer } from '../../store/ogcLayers';
import { isLocalFileLayer, useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { useSplitViewStore, asPaneRenderer, type Pane } from '../../store/splitView';
import { reduceMotionEnabled } from '../../store/accessibility';
import { CAMERA_FLIGHT_SECONDS, captureCameraState, flyToCameraState, type CameraState } from '../../store/cameraViews';
import { getActiveCesiumViewer, getActiveMapLibre } from '../../viewer/registry';
import { getSharedCamera, setSharedCamera } from '../../hooks/sharedCamera';
import { readDeal, type Deal } from '../deals/deal';
import { useDealStore } from '../deals/store';
import { captureModelStates, readModelStates, restoreModelStates } from './modelStates';

export const PROJECT_SCHEMA_VERSION = 2;

/**
 * The whole workspace as one file: what is on screen and where the camera is.
 * Chat, settings, bookmarks and offline stores stay out, they belong to the
 * browser rather than to the map being shared.
 */
export interface ViewtopiaProject {
  app: 'viewtopia';
  // project maps saved at version 1 reach applyProject unparsed
  schemaVersion: 1 | typeof PROJECT_SCHEMA_VERSION;
  name: string;
  savedAt: string;
  renderer: Renderer;
  basemap: Basemap;
  customBasemap?: CustomBasemap;
  /** name of the .pmtiles behind basemap 'local'; the file itself never travels */
  localBasemap?: { name: string };
  camera: CameraState;
  splitView?: { active: boolean; comparePanes: Pane[] };
  agentLayers: AgentLayer[];
  markers: AgentMarker[];
  ogcLayers: OGCLayer[];
  // absent from a project map loadProjectMap reads from ptolemy without parseProject
  tiles3dLayers?: Tiles3dLayer[];
  // the bottom layer is first. absent from a project map loadProjectMap reads from ptolemy without parseProject
  layerOrder?: string[];
  // absent from a version 1 project map, which loadProjectMap reads without parseProject
  modelStatesByAsset?: Record<string, unknown>;
  /**
   * Draped images, without their bitmaps: those live in IndexedDB and, for a
   * project saved to the server, in a ptolemy project attachment the entry names.
   */
  imageOverlays: ImageOverlayEntry[];
  deal?: Deal;
}

/** MapLibre zoom and Cesium height, the conversion the share link already uses. */
function heightFromZoom(zoom: number): number {
  return 4e7 / 2 ** zoom;
}

function zoomFromHeight(height: number): number {
  return Math.max(0, Math.log2(4e7 / Math.max(height || 1, 1)));
}

/**
 * Camera off the renderer that is on screen, falling back to the shared camera
 * when no viewer is live. Cesium pitch convention: 0 = horizon, -90 = down.
 */
export function liveCamera(renderer: Renderer): CameraState {
  if (renderer === 'cesium') {
    const viewer = getActiveCesiumViewer();
    const cam = viewer ? captureCameraState(viewer) : null;
    if (cam) return cam;
  }
  if (renderer === 'maplibre') {
    const map = getActiveMapLibre();
    if (map) {
      const c = map.getCenter();
      return {
        lng: c.lng,
        lat: c.lat,
        height: heightFromZoom(map.getZoom()),
        heading: map.getBearing(),
        pitch: map.getPitch() - 90,
        roll: 0,
      };
    }
  }
  const shared = getSharedCamera();
  return {
    lng: shared.longitude,
    lat: shared.latitude,
    height: heightFromZoom(shared.zoom),
    heading: shared.bearing,
    pitch: shared.pitch - 90,
    roll: 0,
  };
}

export function serializeProject(name: string): ViewtopiaProject {
  const app = useAppStore.getState();
  const agent = useAgentLayerStore.getState();
  const split = useSplitViewStore.getState();
  const { deal } = useDealStore.getState();
  const agentLayers = agent.layers.filter((layer) => !layer.staysInBrowser).map(withoutDrawnFeatures).map(withoutFeedFeatures);
  // browser files are gone after a reload
  const ogcLayers = useOgcLayerStore.getState().layers.filter((layer) => !isFromLocalFile(layer));
  const imageOverlays: ImageOverlayEntry[] = [
    ...agent.rasterLayers.map(({ url: _url, ...entry }) => entry),
    ...agent.missingOverlays,
  ];
  const savedIds = new Set([...agentLayers, ...ogcLayers, ...imageOverlays].map(({ id }) => id));
  return {
    app: 'viewtopia',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    name,
    savedAt: new Date().toISOString(),
    renderer: app.renderer,
    basemap: app.basemap,
    ...(app.basemap === 'custom' && app.customBasemap
      ? { customBasemap: app.customBasemap }
      : {}),
    ...(app.basemap === 'local' && app.localBasemap
      ? { localBasemap: { name: app.localBasemap.name } }
      : {}),
    camera: liveCamera(app.renderer),
    splitView: { active: split.active, comparePanes: split.comparePanes },
    agentLayers,
    markers: agent.markers,
    imageOverlays,
    ogcLayers,
    layerOrder: layerOrder().filter((id) => savedIds.has(id)),
    tiles3dLayers: useTiles3dLayerStore.getState().layers.filter((layer) => !isLocalFileLayer(layer)),
    modelStatesByAsset: captureModelStates(),
    ...(deal ? { deal } : {}),
  };
}

const KNOWN_BASEMAPS: string[] = [...BASEMAP_OPTIONS.map((o) => o.value), 'custom', 'local'];

/** Saved compare panes, minus any naming a renderer or basemap the app no longer has. */
function readComparePanes(saved: unknown): Pane[] {
  const list = Array.isArray(saved) ? saved : [];
  return list.flatMap((entry: Partial<Pane>) => {
    const renderer = asPaneRenderer(entry.renderer);
    if (!renderer || !KNOWN_BASEMAPS.includes(entry.basemap as string)) return [];
    return [{ renderer, basemap: entry.basemap as Basemap }];
  });
}

function requireArray(value: unknown, field: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`project file: ${field} is not a list`);
  return value;
}

function readCamera(value: unknown): CameraState {
  const c = value as Partial<CameraState> | undefined;
  if (!c || !Number.isFinite(c.lng) || !Number.isFinite(c.lat)) {
    throw new Error('project file: missing or invalid camera');
  }
  return {
    lng: c.lng as number,
    lat: c.lat as number,
    height: Number.isFinite(c.height) ? (c.height as number) : 1e6,
    heading: c.heading ?? 0,
    pitch: c.pitch ?? -30,
    roll: c.roll ?? 0,
  };
}

export function parseProject(text: string): ViewtopiaProject {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('project file: not valid JSON');
  }
  const p = raw as Partial<ViewtopiaProject> | null;
  if (!p || typeof p !== 'object' || p.app !== 'viewtopia') {
    throw new Error('not a Viewtopia project file');
  }
  if (p.schemaVersion !== 1 && p.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    throw new Error(`project file: unsupported schema version ${String(p.schemaVersion)}`);
  }
  const renderer = asRenderer(p.renderer);
  if (!renderer) throw new Error(`project file: unknown renderer ${String(p.renderer)}`);
  if (typeof p.basemap !== 'string' || !KNOWN_BASEMAPS.includes(p.basemap)) {
    throw new Error(`project file: unknown basemap ${String(p.basemap)}`);
  }

  return {
    app: 'viewtopia',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    name: typeof p.name === 'string' ? p.name : 'workspace',
    savedAt: typeof p.savedAt === 'string' ? p.savedAt : '',
    renderer,
    basemap: p.basemap,
    ...(p.customBasemap ? { customBasemap: p.customBasemap } : {}),
    ...(p.localBasemap?.name ? { localBasemap: { name: p.localBasemap.name } } : {}),
    camera: readCamera(p.camera),
    ...(p.splitView
      ? {
          splitView: {
            active: !!p.splitView.active,
            comparePanes: readComparePanes(p.splitView.comparePanes),
          },
        }
      : {}),
    agentLayers: (requireArray(p.agentLayers, 'agentLayers') as AgentLayer[]).map(
      migrateLegacyChoropleth,
    ),
    markers: requireArray(p.markers, 'markers') as AgentMarker[],
    ogcLayers: requireArray(p.ogcLayers, 'ogcLayers') as OGCLayer[],
    tiles3dLayers: requireArray(p.tiles3dLayers, 'tiles3dLayers') as Tiles3dLayer[],
    layerOrder: requireArray(p.layerOrder, 'layerOrder') as string[],
    modelStatesByAsset: readModelStates(p.modelStatesByAsset),
    // ptolemy attachments are readable only through the project they were uploaded to
    imageOverlays: (requireArray(p.imageOverlays, 'imageOverlays') as ImageOverlayEntry[]).map(
      ({ attachmentId: _otherProject, ...overlay }) => overlay,
    ),
    ...(p.deal === undefined ? {} : { deal: readDeal(p.deal) }),
  };
}

/**
 * Keep the bitmaps the saved snapshot will ask for by id when it is opened.
 *
 * With a project id the bitmap also goes to ptolemy as a project attachment and
 * the snapshot carries the attachment id, so another member's browser can draw
 * an overlay it has never seen. IndexedDB stays the local cache either way, and
 * a project saved to a file still names only ids.
 */
export async function storeOverlayImages(
  overlays: AgentRasterLayer[],
  projectId?: string,
): Promise<Map<string, string>> {
  const uploaded = new Map<string, string>();
  // every bitmap is cached before the first upload, so an upload that fails
  // offline does not leave the later overlays out of this browser's cache
  for (const overlay of overlays) {
    await overlayImages.put({ id: overlay.id, dataUrl: overlay.url });
  }
  if (!projectId) return uploaded;
  for (const overlay of overlays) {
    if (overlay.attachmentId) continue;
    const attachmentId = await uploadProjectAttachment(projectId, overlay.name, overlay.url);
    uploaded.set(overlay.id, attachmentId);
    useAgentLayerStore.setState((state) => ({
      rasterLayers: state.rasterLayers.map((layer) =>
        layer.id === overlay.id ? { ...layer, attachmentId } : layer,
      ),
    }));
  }
  return uploaded;
}

const NOT_FOUND = 404;

async function readOverlayBitmap(
  entry: ImageOverlayEntry,
  projectId: string | undefined,
): Promise<string | null> {
  const cached = await overlayImages.get(entry.id);
  if (cached) return cached.dataUrl;
  if (!projectId || !entry.attachmentId) return null;
  const dataUrl = await getProjectAttachmentDataUrl(projectId, entry.attachmentId);
  await overlayImages.put({ id: entry.id, dataUrl });
  return dataUrl;
}

/**
 * Put back the overlays this browser can draw: the bitmap it still holds, or
 * the project attachment the entry names. An overlay with neither is not drawn,
 * and stays in `missingOverlays` so the next save keeps it.
 */
export async function restoreImageOverlays(
  entries: ImageOverlayEntry[],
  projectId?: string,
): Promise<void> {
  useAgentLayerStore.setState({ missingOverlays: entries });
  const isStillMissing = (entry: ImageOverlayEntry) =>
    useAgentLayerStore.getState().missingOverlays.includes(entry);
  const forget = (entry: ImageOverlayEntry) =>
    useAgentLayerStore.setState((state) => ({
      missingOverlays: state.missingOverlays.filter((missing) => missing !== entry),
    }));

  for (const entry of entries) {
    try {
      const url = await readOverlayBitmap(entry, projectId);
      // another project can be opened while a bitmap downloads
      if (!isStillMissing(entry)) continue;
      if (url === null) {
        console.warn(`image overlay "${entry.name}" skipped: its picture is not in this browser`);
        continue;
      }
      forget(entry);
      useAgentLayerStore.getState().addRasterLayer({ ...entry, url });
    } catch (failure) {
      console.warn(`image overlay "${entry.name}" could not be downloaded`, failure);
      if (failure instanceof PtolemyRequestError && failure.status === NOT_FOUND) forget(entry);
    }
  }
}

const mapLibreCamera = ({ lng, lat, height, heading, pitch }: CameraState) => ({
  center: [lng, lat] as [number, number],
  zoom: zoomFromHeight(height),
  bearing: heading || 0,
  pitch: (pitch || 0) + 90,
});

/**
 * Seed the shared camera, move a MapLibre map that is already on screen, then
 * fly the Cesium viewer once it exists.
 *
 * A MapLibre map reads the shared camera when it is built and never again, so
 * without the jump a project opened over a live map leaves the view where it
 * was.
 */
export function applyCamera(cam: CameraState): void {
  setSharedCamera({
    longitude: cam.lng,
    latitude: cam.lat,
    zoom: zoomFromHeight(cam.height),
    bearing: cam.heading || 0,
    pitch: (cam.pitch || 0) + 90,
  });
  getActiveMapLibre()?.jumpTo(mapLibreCamera(cam));
  let tries = 0;
  const timer = setInterval(() => {
    const viewer = getActiveCesiumViewer();
    if (viewer) {
      flyToCameraState(viewer, cam, { reduceMotion: true });
      clearInterval(timer);
    } else if (++tries > 40) {
      clearInterval(timer);
    }
  }, 100);
}

export function flyToCamera(camera: CameraState): void {
  const globe = getActiveCesiumViewer();
  const map = getActiveMapLibre();
  const reduceMotion = reduceMotionEnabled();
  if (!globe && !map) applyCamera(camera);
  if (globe) flyToCameraState(globe, camera, { reduceMotion });
  map?.flyTo({ ...mapLibreCamera(camera), duration: reduceMotion ? 0 : CAMERA_FLIGHT_SECONDS * 1000 });
}

/**
 * A saved service back under its own id, which a WFS layer's features are filed
 * against. The saved archive info is dropped and read again: the pmtiles
 * protocol only resolves a url it was given a source for in this session.
 */
function restoreOgcLayer(saved: OGCLayer): void {
  const { pmtiles: _stale, ...layer } = saved;
  useOgcLayerStore.getState().putLayer(layer);
  if (layer.type !== 'pmtiles') return;
  void loadPmtilesLayer(layer).catch((failure) => {
    console.warn(`layer "${layer.name}" could not read its pmtiles archive`, failure);
  });
}

export function applyProject(project: ViewtopiaProject, projectId?: string): void {
  const app = useAppStore.getState();
  app.setRenderer(project.renderer);
  if (project.basemap === 'custom' && project.customBasemap) {
    app.setCustomBasemap(project.customBasemap);
  } else if (project.basemap === 'local' && project.localBasemap) {
    // the archive is a file on whoever saved this, so it is asked for by name
    // unless this browser already has that one open
    const open = app.localBasemap;
    app.setLocalBasemap(
      open?.name === project.localBasemap.name
        ? open
        : { name: project.localBasemap.name, status: 'needs-file' },
    );
  } else {
    app.setBasemap(project.basemap);
  }

  if (project.splitView) {
    const split = useSplitViewStore.getState();
    // a file saved before panes had their own basemap carries no pane list
    if (project.splitView.comparePanes.length > 0) {
      split.setComparePanes(project.splitView.comparePanes);
    }
    split.setActive(project.splitView.active);
  }

  useLayerHistoryStore.getState().clear();
  useLayerOrderStore.setState({ ids: project.layerOrder ?? [] });
  useAgentLayerStore.getState().setLayers(project.agentLayers.map(withDrawnFeatures));
  useAgentLayerStore.getState().setMarkers(project.markers);
  useAgentLayerStore.setState({ rasterLayers: [], editingRasterId: null });
  void restoreImageOverlays(project.imageOverlays, projectId);

  const ogc = useOgcLayerStore.getState();
  for (const layer of [...ogc.layers]) ogc.removeLayer(layer.id);
  for (const saved of project.ogcLayers) restoreOgcLayer(saved);

  const models = useTiles3dLayerStore.getState();
  for (const layer of [...models.layers]) models.removeLayer(layer.id);
  for (const saved of project.tiles3dLayers ?? []) models.putLayer(saved);
  void restoreModelStates(project.modelStatesByAsset)
    .then((notes) => {
      if (notes.length === 0) return;
      notifications.show({ title: 'Saved model state', message: notes.join(' '), color: 'yellow' });
    })
    .catch((failure: unknown) => {
      const message = failure instanceof Error ? failure.message : String(failure);
      notifications.show({
        title: 'Saved model state',
        message: `No saved model state was restored: ${message}`,
        color: 'red',
      });
    });

  useDealStore.getState().setDeal(project.deal ?? null);

  applyCamera(project.camera);
}

/** A project if the text is one, else null. Throws when it is one but unreadable. */
export function asProject(text: string): ViewtopiaProject | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const p = raw as { app?: unknown; schemaVersion?: unknown } | null;
  if (!p || typeof p !== 'object') return null;
  if (p.app !== 'viewtopia' || typeof p.schemaVersion !== 'number') return null;
  return parseProject(text);
}

function slug(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return s || 'workspace';
}

export async function saveProjectFile(name: string): Promise<void> {
  await storeOverlayImages(useAgentLayerStore.getState().rasterLayers);
  const blob = new Blob([JSON.stringify(serializeProject(name), null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug(name)}.viewtopia.json`;
  a.click();
  URL.revokeObjectURL(url);
}
