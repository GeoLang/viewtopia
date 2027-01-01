import { notifications } from '@mantine/notifications';
import { create } from 'zustand';
import type { ImportStatus } from '../../lib/importFiles';
import { randomUuid } from '../../lib/randomUuid';
import { failureText } from '../../ifcPage/openIfcModels';
import { MOST_CHOICES } from '../../scanPage/PlacePanel';
import { readScan, scanName, thinningNote, type ReadScan } from '../../scanPage/readScan';
import type { ColorMode } from '../../scanPage/scanColors';
import type { Reading } from '../../scanPage/ScanReading';
import { drawnTileset, type DrawnTileset } from '../../scanPage/scanReader';
import type { MapPlace } from '../../scanPage/scanViewer';
import type { PlacedTileset, PointReadout, ProjectionChoice } from '../../scanPage/worker';
import { useAppStore } from '../../store/app';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { addModelToGlobe } from '../../viewer/addModelToGlobe';
import { showCesiumGlobe } from '../../viewer/showCesiumGlobe';

interface ScanFiles extends ReadScan {
  files: File[];
}

export interface LocalScan extends ScanFiles {
  layerId: string;
  // null for a scan whose files have a coordinate system
  chosenEpsgCode: number | null;
  placed: PlacedTileset;
  drawn: DrawnTileset;
  colorMode: ColorMode;
  point: PointReadout | null;
}

export interface ScanToPlace extends ScanFiles {
  clickedPlace: MapPlace | null;
  choices: ProjectionChoice[] | null;
  chosen: ProjectionChoice | null;
  isPlacing: boolean;
  failure: string | null;
}

interface LocalScanState {
  reading: (Reading & { cancel: () => void }) | null;
  scanToPlace: ScanToPlace | null;
  scans: LocalScan[];
  selectedLayerId: string | null;
}

export const useLocalScanStore = create<LocalScanState>(() => ({
  reading: null,
  scanToPlace: null,
  scans: [],
  selectedLayerId: null,
}));

export const isPlacingLocalScan = () => useLocalScanStore.getState().scanToPlace !== null;

export const findLocalScan = (layerId: string) =>
  useLocalScanStore.getState().scans.find((scan) => scan.layerId === layerId);

export const selectedLocalScan = ({ scans, selectedLayerId }: LocalScanState) =>
  scans.find(({ layerId }) => layerId === selectedLayerId);

export function changeLocalScan(layerId: string, changes: Partial<Pick<LocalScan, 'colorMode' | 'point'>>): void {
  useLocalScanStore.setState(({ scans }) => ({
    scans: scans.map((scan) => (scan.layerId === layerId ? { ...scan, ...changes } : scan)),
  }));
}

export function changeScanToPlace(changes: Partial<ScanToPlace>): void {
  useLocalScanStore.setState(({ scanToPlace }) => ({ scanToPlace: scanToPlace && { ...scanToPlace, ...changes } }));
}

export function selectLocalScan(layerId: string): void {
  useLocalScanStore.setState({ selectedLayerId: layerId });
  useAppStore.getState().setActivePanel('localScan');
}

const scanClosed = () => new DOMException('The scan was closed.', 'AbortError');

async function drawOnEarth(scan: ScanFiles, chosenEpsgCode: number | null): Promise<void> {
  const placement = { on: 'earth' as const, epsgCode: chosenEpsgCode };
  const { placed, contentByName } = await scan.reader.ask({ kind: 'place', placement });
  const drawn = drawnTileset(placed.tileset, contentByName);
  const layerId = randomUuid();
  const colorMode = scan.summary.hasColor ? 'own' : 'height';
  useLocalScanStore.setState(({ scans }) => ({
    scans: [...scans, { ...scan, layerId, chosenEpsgCode, placed, drawn, colorMode, point: null }],
  }));
  selectLocalScan(layerId);
  addModelToGlobe({ id: layerId, name: scan.name, url: drawn.url, visible: true, isLocalScan: true }).catch(
    (failure: unknown) =>
      notifications.show({ title: `${scan.name} is not drawn`, message: failureText(failure), color: 'red' }),
  );
}

async function drawOrAskForPlace(scan: ScanFiles): Promise<string> {
  const { name, summary } = scan;
  const count = `${name}: ${summary.pointCount.toLocaleString()} points`;
  const note = thinningNote(summary);
  if (summary.coordinateSystem) {
    await drawOnEarth(scan, null);
    return note ? `${count}. ${note}` : count;
  }
  useLocalScanStore.setState({
    scanToPlace: { ...scan, clickedPlace: null, choices: null, chosen: null, isPlacing: false, failure: null },
  });
  return [`${count}, click the map to place it.`, note ?? 'The file does not say where it was scanned.'].join(' ');
}

async function read(files: File[], reading: AbortController): Promise<string> {
  const name = scanName(files);
  const cancel = () => reading.abort(scanClosed());
  const showProgress = (fractionRead: number | null) =>
    useLocalScanStore.setState({ reading: { name, fractionRead, cancel } });
  showProgress(0);
  try {
    await showCesiumGlobe();
    reading.signal.throwIfAborted();
    const watcher = {
      signal: reading.signal,
      onProgress: showProgress,
      onPreview: () => {},
      onRestart: () => showProgress(0),
    };
    return await readScan(files, watcher, (scan) => {
      showProgress(null);
      scan.reader.releasePreviews();
      return drawOrAskForPlace({ ...scan, files });
    });
  } finally {
    useLocalScanStore.setState({ reading: null });
  }
}

export async function openLocalScan(files: File[]): Promise<ImportStatus> {
  const name = scanName(files);
  const { reading: otherReading, scanToPlace } = useLocalScanStore.getState();
  const unfinished = otherReading ?? scanToPlace;
  if (unfinished) {
    const text = `Finish or cancel ${unfinished.name} first, then open ${name}.`;
    notifications.show({ title: 'Import failed', message: text, color: 'red' });
    return { text, failed: true };
  }
  const reading = new AbortController();
  try {
    return { text: await read(files, reading), failed: false };
  } catch (failure) {
    if (reading.signal.aborted) return { text: `${name}: reading cancelled`, failed: true };
    const text = `${name}: ${failureText(failure)}`;
    notifications.show({ title: 'Import failed', message: text, color: 'red' });
    return { text, failed: true };
  }
}

export async function findProjections(place: MapPlace): Promise<void> {
  const { scanToPlace } = useLocalScanStore.getState();
  if (!scanToPlace || scanToPlace.isPlacing) return;
  changeScanToPlace({ clickedPlace: place, failure: null });
  try {
    const choices = (await scanToPlace.reader.ask({ kind: 'projections', ...place })).slice(0, MOST_CHOICES);
    if (useLocalScanStore.getState().scanToPlace?.clickedPlace !== place) return;
    changeScanToPlace({ choices, chosen: choices.at(0) ?? null });
  } catch (failure) {
    changeScanToPlace({ failure: failureText(failure) });
  }
}

export async function placeLocalScan(epsgCode: number): Promise<void> {
  const { scanToPlace } = useLocalScanStore.getState();
  if (!scanToPlace) return;
  const { name, files, reader, summary } = scanToPlace;
  changeScanToPlace({ isPlacing: true, failure: null });
  try {
    await drawOnEarth({ name, files, reader, summary }, epsgCode);
    useLocalScanStore.setState({ scanToPlace: null });
  } catch (failure) {
    changeScanToPlace({ isPlacing: false, failure: `EPSG:${epsgCode} cannot place this scan: ${failureText(failure)}` });
  }
}

export function cancelPlacing(): void {
  useLocalScanStore.getState().scanToPlace?.reader.stop(scanClosed());
  useLocalScanStore.setState({ scanToPlace: null });
}

function closeLocalScan({ layerId, reader, drawn }: LocalScan): void {
  reader.stop(scanClosed());
  drawn.release();
  useLocalScanStore.setState(({ scans, selectedLayerId }) => {
    const others = scans.filter((scan) => scan.layerId !== layerId);
    return { scans: others, selectedLayerId: selectedLayerId === layerId ? (others.at(-1)?.layerId ?? null) : selectedLayerId };
  });
  const { activePanel, setActivePanel } = useAppStore.getState();
  if (activePanel === 'localScan' && useLocalScanStore.getState().scans.length === 0) setActivePanel(null);
}

useTiles3dLayerStore.subscribe(({ layers }, { layers: layersBefore }) => {
  if (layers === layersBefore) return;
  for (const { id } of layersBefore) {
    const scan = findLocalScan(id);
    if (scan && !layers.some((layer) => layer.id === id)) closeLocalScan(scan);
  }
});
