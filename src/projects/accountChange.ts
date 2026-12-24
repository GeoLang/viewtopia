import { notifications } from '@mantine/notifications';
import type { StoreApi } from 'zustand';
import { useConfirmStore } from '../actions/confirm';
import { useVirtualFieldStore } from '../features/attributes/virtualFields';
import { useAuthStore } from '../features/auth/store';
import { useDashboardsStore } from '../features/dashboards/store';
import { useElementStore } from '../features/elements/store';
import { stopCompare } from '../features/scenario/compare';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { useStacStore, type StacFavorite } from '../features/stac/store';
import { useTerrainAnalysisStore } from '../features/terrain/analysis';
import { useTilesetStore } from '../features/tilesets/store';
import { useHeatmapStore } from '../lib/mapHeatmap';
import { isLiveDocumentActive, useLiveStore } from '../live/liveStore';
import { useAnnotationStore, type Annotation } from '../store/annotations';
import { useAppStore, type Bookmark } from '../store/app';
import { useChatStore, type Session } from '../store/chat';
import { useCollabStore } from '../store/collaboration';
import { useDrawStore } from '../store/draw';
import { useFlythroughStore } from '../store/flythrough';
import { useMeasureStore } from '../store/measure';
import { useOpenDocumentAssetStore } from '../store/openDocumentAssets';
import { removeVectorTileSource, useVectorTileSourceStore } from '../store/vectorTileSources';
import { cacheUnsavedMap, clearMap } from './mapSync';
import { useProjectsStore } from './projectsStore';

interface BrowserOnlyContent {
  annotations: Annotation[];
  bookmarks: Bookmark[];
  chatSessions: Session[];
  activeSessionId: string | null;
  favoriteCatalogs: StacFavorite[];
}

const NO_CONTENT: BrowserOnlyContent = {
  annotations: [],
  bookmarks: [],
  chatSessions: [],
  activeSessionId: null,
  favoriteCatalogs: [],
};

function browserOnlyContentKey(userId: string): string {
  return `viewtopia-content-of-${userId}`;
}

function swapBrowserOnlyContent(leavingUserId: string, arrivingUserId: string): void {
  const { sessions, activeSessionId } = useChatStore.getState();
  const leaving: BrowserOnlyContent = {
    annotations: useAnnotationStore.getState().annotations,
    bookmarks: useAppStore.getState().bookmarks,
    chatSessions: sessions,
    activeSessionId,
    favoriteCatalogs: useStacStore.getState().favorites,
  };
  const kept = localStorage.getItem(browserOnlyContentKey(arrivingUserId));
  const arriving: BrowserOnlyContent = kept ? JSON.parse(kept) : NO_CONTENT;

  useAnnotationStore.setState({ annotations: arriving.annotations, pendingPlacement: null });
  useAppStore.setState({ bookmarks: arriving.bookmarks });
  useChatStore.setState({
    sessions: arriving.chatSessions,
    activeSessionId: arriving.activeSessionId,
    streaming: false,
    followUp: null,
    followUpCount: 0,
    queuedPrompt: null,
  });
  useStacStore.setState({ favorites: arriving.favoriteCatalogs, rasterAnalysisUrl: '' });
  localStorage.removeItem(browserOnlyContentKey(arrivingUserId));
  // localStorage has room for this copy only after the stores above dropped theirs
  localStorage.setItem(browserOnlyContentKey(leavingUserId), JSON.stringify(leaving));
}

function resetStore<State>(store: StoreApi<State>): void {
  store.setState(store.getInitialState(), true);
}

function clearSessionContent(): void {
  stopCompare();
  for (const assetId of Object.keys(useOpenDocumentAssetStore.getState().openAssets)) {
    useOpenDocumentAssetStore.getState().closeAsset(assetId);
  }
  for (const source of useVectorTileSourceStore.getState().sources) removeVectorTileSource(source);
  useCollabStore.getState().disconnect();
  useCollabStore.setState({ messages: [] });
  useDrawStore.getState().setMode(null);
  useDrawStore.getState().clearAll();
  resetStore(useMeasureStore);
  resetStore(useSpaceTimeStore);
  resetStore(useHeatmapStore);
  resetStore(useTerrainAnalysisStore);
  resetStore(useVirtualFieldStore);
  resetStore(useFlythroughStore);
  resetStore(useElementStore);
  resetStore(useTilesetStore);
  resetStore(useConfirmStore);
}

function leaveLiveMap(): void {
  if (!isLiveDocumentActive()) return;
  useLiveStore.getState().disconnect();
  notifications.show({
    title: 'Live map closed',
    message: 'Another account signed in. Open the live map link again to go back to it.',
    color: 'yellow',
  });
}

function changeUser(leavingUserId: string, arrivingUserId: string): void {
  // leaving a live map opens the active project
  useProjectsStore.setState({ items: [], activeProjectId: null });
  useDashboardsStore.getState().refresh();
  leaveLiveMap();
  clearSessionContent();
  clearMap();
  swapBrowserOnlyContent(leavingUserId, arrivingUserId);
}

export function watchAccount(): () => void {
  return useAuthStore.subscribe((state, previous) => {
    if (previous.token !== null && state.token !== previous.token) {
      cacheUnsavedMap(useProjectsStore.getState().getActive()).catch((failure: unknown) => {
        console.warn('could not cache the unsaved project map', failure);
      });
    }
    if (previous.lastUserId === null || state.lastUserId === null) return;
    if (state.lastUserId !== previous.lastUserId) changeUser(previous.lastUserId, state.lastUserId);
  });
}
