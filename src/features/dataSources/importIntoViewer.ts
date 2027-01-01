/**
 * Files becoming layers. The files tab hands dropped and browsed files here,
 * and the chat's data.import_url fetches a URL and hands the result to the same
 * place, so a file imported either way is drawn the same.
 */
import { importFiles, type ImportHandler, type ImportStatus } from '../../lib/importFiles';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { featuresBounds, type LayerBounds } from '../../hooks/agentLayerBounds';
import { getViewBounds } from '../../lib/viewBounds';
import { fetchWithPlatformToken } from '../../lib/platformToken';
import { randomUuid } from '../../lib/randomUuid';

const IMPORTED_LAYER_COLOR = '#38bdf8';

function insideCurrentView([west, south, east, north]: LayerBounds): boolean {
  const view = getViewBounds();
  return west >= view.west && east <= view.east && south >= view.south && north <= view.north;
}

function importedLayer(name: string, geojson: GeoJSON.FeatureCollection): AgentLayer {
  return { id: randomUuid(), name, color: IMPORTED_LAYER_COLOR, geojson };
}

function addLayerAndShowIt(layer: AgentLayer): void {
  // a layer already on screen must not move the camera
  const bounds = featuresBounds(layer.geojson.features ?? []);
  const fit = bounds !== null && !insideCurrentView(bounds);
  useAgentLayerStore.getState().addLayer(layer, fit);
}

/** Imported features join the agent layers, so every renderer draws them. */
export function addImportedLayer(name: string, geojson: GeoJSON.FeatureCollection): void {
  addLayerAndShowIt(importedLayer(name, geojson));
}

type FinishLayer = (layer: AgentLayer) => AgentLayer;

/**
 * Fetch a file and import it under `fileName`, whose extension picks the
 * reader. Answers what the files tab would have shown about it.
 */
export async function importUrlIntoViewer(
  url: string,
  fileName: string,
  finished: FinishLayer = (layer) => layer,
): Promise<ImportStatus> {
  const response = await fetchWithPlatformToken(url);
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
  return importFileIntoViewer(new File([await response.arrayBuffer()], fileName), finished);
}

export async function importFileIntoViewer(file: File, finished: FinishLayer): Promise<ImportStatus> {
  // importFiles reports nothing for a file it sends to the tileset builder
  let status: ImportStatus = { text: `${file.name}: offered to the tileset builder`, failed: false };
  const add: ImportHandler = (name, geojson) => addLayerAndShowIt(finished(importedLayer(name, geojson)));
  await importFiles([file], add, (reported) => {
    status = reported;
  });
  return status;
}
