import { notifications } from '@mantine/notifications';
import {
  ALL_IMPORT_FORMATS,
  VECTOR_IMPORT_FORMATS,
  parseImport,
} from './importGeoJson';
import { HAS_SERVER, takesUploads } from './deployment';
import { isInFolder } from './folderFiles';
import { parseCsv, skippedRowsNote } from './csv';
import { hasPlaceColumns, placeCsvRows, placedRowsNote } from './placeCsvRows';
import { leftOutNote, lonLatFeatures } from './lonLatFeatures';
import { importVectorFiles, type VectorImport } from '../duckdb/importVector';
import { timedImport, loadTimedImport } from './importTime';
import { applyProject, asProject } from '../features/project/projectFile';
import { addLocalPmtiles } from '../features/pmtiles/source';
import { useOgcLayerStore } from '../store/ogcLayers';
import { openLocalIfc } from '../features/localIfc/localIfc';
import { openLocalScan } from '../features/localScans/localScans';
import { importRasters } from '../features/localRasters/importRasters';
import { importOverlayFiles } from '../overlay/importOverlay';
import { OVERLAY_ACCEPT, overlayFileKind } from '../overlay/worldFile';
import { tilesetFormat, tooLargeForBrowser } from '../features/tilesets/api';
import { useTilesetStore } from '../features/tilesets/store';
import { geodatabaseLayers, type Geodatabase, type StoredLayer } from '../features/geodatabase/geodatabases';
import { geodatabasesAmong, importGeodatabase } from '../features/geodatabase/importGeodatabase';
import { needsLayerChoice, useLayerChoiceStore } from '../features/geodatabase/layerChoice';
import { PROJECT_FORMATS, projectAmong } from '../features/gisProject/projectFiles';
import { useGisProjectStore } from '../features/gisProject/store';
import { useAreaTableStore } from '../features/areaTable/store';
import { uploadFileToAgent } from '../features/dataSources/uploadToAgent';

const extOf = (name: string) => '.' + name.split('.').pop()?.toLowerCase();

const SCAN_FORMATS = ['.las', '.laz'];

// .pmtiles, .tif, .ifc, scans and the overlay formats stay out of ALL_IMPORT_FORMATS: they
// become tile layers, 3D layers and a draped image, none of which is GeoJSON. .geojson.gz has
// no reader here at all and goes to the tileset builder
export const ACCEPT_FORMATS = [
  ...ALL_IMPORT_FORMATS,
  ...(HAS_SERVER ? ['.geojson.gz'] : []),
  '.pmtiles',
  '.tif',
  '.tiff',
  '.ifc',
  ...SCAN_FORMATS,
  ...PROJECT_FORMATS,
  ...OVERLAY_ACCEPT,
];

export interface ImportStatus {
  text: string;
  failed: boolean;
}

export type ImportHandler = (name: string, geojson: GeoJSON.FeatureCollection) => void;
export type StatusHandler = (status: ImportStatus) => void;

function reportFailure(names: string, failure: unknown, onStatus: StatusHandler) {
  const reason = failure instanceof Error ? failure.message : 'import failed';
  onStatus({ text: `${names}: ${reason}`, failed: true });
  notifications.show({ title: 'Import failed', message: `${names} — ${reason}`, color: 'red' });
}

async function drawLayers(
  names: string,
  read: () => Promise<Pick<VectorImport, 'problems'> & { layers: { name: string; geojson: GeoJSON.FeatureCollection }[] }>,
  onImport: ImportHandler,
  onStatus: StatusHandler,
): Promise<VectorImport['problems'] | null> {
  try {
    const { layers, problems } = await read();
    const imported: string[] = [];
    for (const layer of layers) {
      try {
        const { geojson, leftOutCount } = await lonLatFeatures(layer.geojson);
        onImport(layer.name, geojson);
        const count = `${geojson.features.length} features${leftOutNote(leftOutCount)}`;
        imported.push(`${layer.name}: ${count}`);
        notifications.show({
          title: 'Imported',
          message: `${layer.name} — ${count}`,
          color: 'green',
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'could not be drawn';
        problems.push({ file: layer.name, message: reason, level: 'error' });
      }
    }
    for (const problem of problems) {
      notifications.show({
        title: problem.level === 'warning' ? 'Imported with a gap' : 'Import failed',
        message: `${problem.file} — ${problem.message}`,
        color: problem.level === 'warning' ? 'yellow' : 'red',
      });
    }
    const summary = imported.length
      ? imported.join(', ')
      : problems.map((p) => `${p.file}: ${p.message}`).join(', ');
    onStatus({ text: summary || `${names}: nothing to import`, failed: imported.length === 0 });
    return imported.length > 0 ? problems : null;
  } catch (err) {
    reportFailure(names, err, onStatus);
    return null;
  }
}

async function handleGeodatabase(geodatabase: Geodatabase, onImport: ImportHandler, onStatus: StatusHandler) {
  const { name } = geodatabase;
  let layers: StoredLayer[];
  try {
    layers = await geodatabaseLayers(geodatabase);
  } catch (err) {
    reportFailure(name, err, onStatus);
    return;
  }
  const open = async (chosen: StoredLayer[]) => {
    await drawLayers(name, () => importGeodatabase(geodatabase, chosen), onImport, onStatus);
  };
  const withGeometry = layers.filter(({ isTableWithoutGeometry }) => !isTableWithoutGeometry);
  if (!needsLayerChoice(withGeometry)) {
    await open(layers);
    return;
  }
  useLayerChoiceStore.getState().offer({ geodatabaseName: name, layers: withGeometry, open });
  onStatus({ text: `${name}: choose its layers in the dialog`, failed: false });
}

// one batch, so shapefile sidecars dropped together stay together
async function handleVectorFiles(files: File[], onImport: ImportHandler, onStatus: StatusHandler) {
  const names = files.map((f) => f.name).join(', ');
  const problems = await drawLayers(names, () => importVectorFiles(files), onImport, onStatus);
  if (!problems) return;
  const unreadableFiles = new Set(problems.filter((p) => p.level !== 'warning').map((p) => p.file));
  for (const file of files) if (!unreadableFiles.has(file.name)) void uploadFileToAgent(file);
}

// the archive stays a tile source: registered on the pmtiles protocol and
// listed with the OGC layers, which only the MapLibre renderer draws
async function handlePmtilesFile(file: File, onStatus: StatusHandler) {
  try {
    const { url, info } = await addLocalPmtiles(file);
    const store = useOgcLayerStore.getState();
    const layer = store.addLayer(file.name.replace(/\.pmtiles$/i, ''), url, 'pmtiles');
    store.setPmtilesInfo(layer.id, info);
    const summary = `${info.kind} tiles, zoom ${info.minZoom}–${info.maxZoom}`;
    onStatus({ text: `${file.name}: ${summary}`, failed: false });
    notifications.show({ title: 'Imported', message: `${file.name} — ${summary}`, color: 'green' });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'import failed';
    onStatus({ text: `${file.name}: ${reason}`, failed: true });
    notifications.show({ title: 'Import failed', message: `${file.name} — ${reason}`, color: 'red' });
  }
}

// one batch, so an image and its world file dropped together stay together
async function handleOverlayFiles(files: File[], onStatus: StatusHandler) {
  const names = files.map((f) => f.name).join(', ');
  try {
    const summary = await importOverlayFiles(files);
    onStatus({ text: summary, failed: false });
    notifications.show({ title: 'Overlay added', message: summary, color: 'green' });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'overlay import failed';
    onStatus({ text: `${names}: ${reason}`, failed: true });
    notifications.show({
      title: 'Overlay import failed',
      message: `${names} — ${reason}`,
      color: 'red',
    });
  }
}

async function handleProject(files: File[], onStatus: StatusHandler): Promise<boolean> {
  const names = files.map((f) => f.name).join(', ');
  try {
    const found = await projectAmong(files);
    if (!found) return false;
    await useGisProjectStore.getState().open(found.project, found.files);
    onStatus({ text: `${names}: project opened, the report lists its layers`, failed: false });
    const isForChat = (file: File) =>
      VECTOR_IMPORT_FORMATS.includes(extOf(file.name)) && extOf(file.name) !== '.zip' && !isInFolder(file);
    for (const file of files.filter(isForChat)) {
      void uploadFileToAgent(file);
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'import failed';
    onStatus({ text: `${names}: ${reason}`, failed: true });
    notifications.show({ title: 'Import failed', message: `${names}: ${reason}`, color: 'red' });
  }
  return true;
}

/**
 * Route dropped or browsed files through every import path the app has. A file
 * the server should tile instead is offered to the tileset builder rather than
 * parsed here, and reaches the browser paths only if that offer is turned down.
 */
export async function importFiles(
  files: File[],
  onImport: ImportHandler,
  onStatus: StatusHandler = () => {},
) {
  if (await handleProject(files, onStatus)) return;
  const { geodatabases, otherFiles } = await geodatabasesAmong(files);
  for (const geodatabase of geodatabases) {
    await handleGeodatabase(geodatabase, onImport, onStatus);
  }
  const readable = otherFiles.filter((file) => !isInFolder(file) || ACCEPT_FORMATS.includes(extOf(file.name)));
  if (readable.length === 0) {
    if (geodatabases.length > 0) return;
    const text = 'The folder has no file that can be read';
    onStatus({ text, failed: true });
    notifications.show({ title: 'Nothing to import', message: text, color: 'red' });
    return;
  }
  // a gzipped GeoJSON has no browser reader at all, so it goes to the builder
  // whatever its size
  const forServer = readable.filter(
    (f) =>
      takesUploads() &&
      tilesetFormat(f.name) &&
      (tooLargeForBrowser(f) || !ALL_IMPORT_FORMATS.includes(extOf(f.name))),
  );
  for (const file of forServer) {
    const isBrowserFormat = ALL_IMPORT_FORMATS.includes(extOf(file.name));
    useTilesetStore
      .getState()
      .offer(file, isBrowserFormat ? () => void runImport([file], onImport, onStatus) : undefined);
  }
  const forBrowser = readable.filter((f) => !forServer.includes(f));
  if (forBrowser.length) await runImport(forBrowser, onImport, onStatus);
}

async function runImport(files: File[], onImport: ImportHandler, onStatus: StatusHandler) {
  const pmtilesFiles = files.filter((f) => extOf(f.name) === '.pmtiles');
  for (const file of pmtilesFiles) await handlePmtilesFile(file, onStatus);
  let rest = await importRasters(files.filter((f) => !pmtilesFiles.includes(f)), onStatus);

  const ifcFiles = rest.filter((f) => extOf(f.name) === '.ifc');
  for (const file of ifcFiles) onStatus(await openLocalIfc(file));
  rest = rest.filter((f) => !ifcFiles.includes(f));

  const scanFiles = rest.filter((f) => SCAN_FORMATS.includes(extOf(f.name)));
  if (scanFiles.length) onStatus(await openLocalScan(scanFiles));
  rest = rest.filter((f) => !scanFiles.includes(f));

  // a .prj also rides with a shapefile, so the sidecars only count as overlay
  // ones when an image or PDF came with them
  const overlayFiles = rest.filter((f) => overlayFileKind(f.name) !== null);
  const hasPicture = overlayFiles.some((f) => {
    const kind = overlayFileKind(f.name);
    return kind === 'image' || kind === 'pdf';
  });
  if (hasPicture) {
    await handleOverlayFiles(overlayFiles, onStatus);
    rest = rest.filter((f) => !overlayFiles.includes(f));
  }

  const vectorFiles = rest.filter((f) => VECTOR_IMPORT_FORMATS.includes(extOf(f.name)));
  if (vectorFiles.length) await handleVectorFiles(vectorFiles, onImport, onStatus);

  for (const file of rest.filter((f) => !vectorFiles.includes(f))) {
    const ext = extOf(file.name);
    if (!ALL_IMPORT_FORMATS.includes(ext)) {
      onStatus({ text: `${file.name}: unsupported file`, failed: true });
      notifications.show({
        title: 'Unsupported file',
        message: `${file.name} — supported: ${ALL_IMPORT_FORMATS.join(', ')}`,
        color: 'red',
      });
      continue;
    }
    try {
      const text = await file.text();
      // a saved workspace is .json too, so open it instead of reading geometry
      const project = ext === '.json' ? asProject(text) : null;
      if (project) {
        applyProject(project);
        onStatus({ text: `${file.name}: project opened`, failed: false });
        notifications.show({
          title: 'Project opened',
          message: `${file.name} — ${project.name}`,
          color: 'green',
        });
        continue;
      }
      if (ext === '.csv') {
        if (!hasPlaceColumns(parseCsv(text).columns)) {
          useAreaTableStore.getState().offer({ fileName: file.name, text });
          onStatus({ text: `${file.name}: no coordinates, choose its areas in the dialog`, failed: false });
          continue;
        }
      }
      const placed = ext === '.csv' ? await placeCsvRows(text) : null;
      const { skippedRowCount, ...parsed } = parseImport(file.name, placed?.text ?? text);
      const { geojson: collection, leftOutCount } = await lonLatFeatures(parsed);
      const count = `${collection.features.length} features${skippedRowsNote(skippedRowCount + (placed?.droppedRowCount ?? 0))}${leftOutNote(leftOutCount)}${placed ? placed.readingNote + placedRowsNote(placed) : ''}`;
      onImport(file.name, collection);
      // timestamped data goes in as CZML too, so the Cesium clock can play it
      const timed = timedImport(collection);
      const onTimeline = timed ? await loadTimedImport(file.name, timed) : false;
      void uploadFileToAgent(placed ? new File([placed.text], file.name, { type: file.type }) : file);
      const summary = onTimeline
        ? `${count}, ${timed?.features.length} on the timeline`
        : timed
          ? `${count}, timeline needs CesiumJS`
          : count;
      onStatus({ text: `${file.name}: ${summary}`, failed: false });
      notifications.show({
        title: 'Imported',
        message: `${file.name} — ${summary}`,
        color: 'green',
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'parse error';
      onStatus({ text: `${file.name}: ${reason}`, failed: true });
      notifications.show({
        title: 'Import failed',
        message: `${file.name} — ${reason}`,
        color: 'red',
      });
    }
  }
}
