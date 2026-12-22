/**
 * UI-spec renderer (React port of ui-spec-renderer.js).
 *
 * Besides `viewer_cmd` events, the GeoLang agent emits `ui_spec` events for
 * analysis results — a declarative map spec whose layers reference output files
 * (GPKG/SHP/GeoJSON). We fetch each via the agent's `/geojson/<file>` endpoint
 * (which converts to GeoJSON) and render it on the Cesium globe.
 */
import { notifications } from '@mantine/notifications';
import { siteLayer } from '../features/siteRanking/siteRanking';
import { applySymbology, columnSymbology } from '../features/symbology/symbology';
import { authHeaders, noticeRefusal } from '../lib/apiAuth';
import { offlineFetch } from '../offline/cache';
import { useAppStore } from '../store/app';
import { useAgentLayerStore, type AgentLayer } from '../store/agentLayers';
import { specLayerId } from '../store/agentLayerNames';

const LAYER_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

// output files are immutable per run, so a viewed result stays replayable
// offline for a month rather than the cache's one-hour default
const AGENT_LAYER_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface UiSpecLayer {
  name?: string;
  file?: string;
  path?: string;
  color?: string;
  /**
   * Column the tool that wrote the file says is worth colouring by. The layer
   * is shaded by it on arrival, and the symbology editor can change or drop it
   * like any other.
   */
  shade_by?: string;
}

/** An image or a table a run made, drawn under the reply in the chat. */
export type ReplyFigure =
  | { type: 'image'; path: string; title: string }
  | { type: 'table'; title: string; columns: string[]; rows: string[][] };

export interface UiSpec {
  type?: string;
  ui_type?: string;
  layers?: UiSpecLayer[];
  center?: [number, number];
  zoom?: number;
}

/**
 * Fetch a map ui_spec's layers and hand them to the agent-layer store. The
 * per-renderer hooks (useAgentLayers*) draw whatever is in the store, so the
 * result survives a renderer switch and can be replayed from chat history.
 */
export async function renderUISpec(spec: UiSpec): Promise<void> {
  if (!spec || (spec.type !== 'map' && spec.ui_type !== 'map')) return;
  // the agent had nothing to draw, which is not a reason to clear the globe
  if (!spec.layers?.length) return;

  // The agent's map output is a globe layer set. Every globe renderer draws from
  // the agent-layer store, so whichever one is active is left alone.
  const store = useAppStore.getState();
  if (store.activeTab !== 'globe') store.setActiveTab('globe');

  const specLayers = spec.layers ?? [];
  const loaded: AgentLayer[] = [];
  let unauthorized = 0;
  let missing = 0;
  let failed = 0;
  const shadingRefusals: string[] = [];

  for (let i = 0; i < specLayers.length; i++) {
    const layer = specLayers[i];
    // the spec's path is relative ("outputs/x.gpkg"), the endpoint takes the
    // basename; the layer keeps the path so the panel can offer a download
    const source = layer.file || layer.path || '';
    const file = source.split('/').pop();
    if (!file) continue;
    const color = layer.color || LAYER_COLORS[i % LAYER_COLORS.length];

    try {
      const res = await offlineFetch(
        `/agent/geojson/${file}`,
        { headers: authHeaders() },
        { ttl: AGENT_LAYER_CACHE_TTL_MS },
      );
      if (!res.ok) {
        noticeRefusal(res.status);
        if (res.status === 401) unauthorized++;
        else if (res.status === 404) missing++;
        else failed++;
        continue;
      }
      const geojson = (await res.json()) as GeoJSON.FeatureCollection;
      const agentLayer = siteLayer({
        id: specLayerId(file),
        name: layer.name || file,
        color,
        geojson,
        path: source,
      });
      const shading = layer.shade_by ? columnSymbology(agentLayer, layer.shade_by) : null;
      if (shading && 'refusal' in shading) shadingRefusals.push(shading.refusal);
      const shaded = shading && 'symbology' in shading;
      loaded.push(shaded ? applySymbology(agentLayer, shading.symbology) : agentLayer);
    } catch (e) {
      failed++;
      console.error('renderUISpec: failed to load layer', layer, e);
    }
  }

  // a silently empty map reads as "history is broken", so name the reason
  if (unauthorized) {
    notifications.show({
      title: 'Sign in required',
      message: 'Sign in to load analysis layers.',
      color: 'yellow',
    });
  } else if (missing) {
    // geolang resolves a layer under the caller's own outputs directory
    notifications.show({
      title: 'Layers are not in this workspace',
      message: `${missing} layer file${missing === 1 ? ' is' : 's are'} gone. Analysis outputs belong to the account that ran them, and are not kept forever.`,
      color: 'yellow',
    });
  } else if (failed) {
    notifications.show({
      title: 'Layers failed to load',
      message: `Could not load ${failed} layer${failed === 1 ? '' : 's'}.`,
      color: 'red',
    });
  }

  if (shadingRefusals.length) {
    notifications.show({
      title: 'Layer drawn in one colour',
      message: shadingRefusals.join('. '),
      color: 'yellow',
    });
  }

  // a result that loaded nothing must not hide what is on the map
  if (!loaded.length) return;
  useAgentLayerStore.getState().addLayers(loaded);
}
