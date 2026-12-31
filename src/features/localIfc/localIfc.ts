import { Cartographic, type Viewer } from 'cesium';
import { notifications } from '@mantine/notifications';
import { create } from 'zustand';
import {
  changeOpenIfc,
  closeOpenIfc,
  failureText,
  findOpenIfc,
  ifcLayerOf,
  openElementsOf,
  openIfcFile,
  useOpenIfcStore,
  type OpenIfcModel,
} from '../../ifcPage/openIfcModels';
import type { ReadingProgress } from '../../ifcPage/readIfc';
import { loadSavedFile, savedKeyOf, savePlacement, type SavedModel } from '../../ifcPage/savedModels';
import type { ImportStatus } from '../../lib/importFiles';
import { useAppStore } from '../../store/app';
import { changeLayers } from '../../store/layerHistory';
import { useTiles3dLayerStore, type ModelPlacement } from '../../store/tiles3dLayers';
import { addModelToGlobe } from '../../viewer/addModelToGlobe';
import { flyToTileset } from '../../viewer/flyToTileset';
import { showCesiumGlobe } from '../../viewer/showCesiumGlobe';
import { leaveBimMode } from '../bim/bimMode';
import { groundHeights } from '../lineHeights/lineHeights';
import { placementFromFile } from './placementFromFile';

interface Reading {
  savedKey: string;
  name: string;
  progress: ReadingProgress | null;
  stop: () => void;
}

interface ModelToPlace {
  layerId: string;
  name: string;
  notice: string | null;
}

interface LocalIfcState {
  readings: Reading[];
  modelsToPlace: ModelToPlace[];
}

export const useLocalIfcStore = create<LocalIfcState>(() => ({ readings: [], modelsToPlace: [] }));

export const isPlacingLocalIfc = () => useLocalIfcStore.getState().modelsToPlace.length > 0;

const layerOf = (layerId: string) => useTiles3dLayerStore.getState().layers.find(({ id }) => id === layerId);

function askForPlace(modelToPlace: ModelToPlace): void {
  leaveBimMode();
  useLocalIfcStore.setState(({ modelsToPlace }) => ({
    modelsToPlace: [...modelsToPlace.filter(({ layerId }) => layerId !== modelToPlace.layerId), modelToPlace],
  }));
}

function stopAskingForPlace(layerId: string): void {
  useLocalIfcStore.setState(({ modelsToPlace }) => ({
    modelsToPlace: modelsToPlace.filter((known) => known.layerId !== layerId),
  }));
}

function showFailure(title: string): (failure: unknown) => void {
  return (failure) => notifications.show({ title, message: failureText(failure), color: 'red' });
}

function drawAt(open: OpenIfcModel, placement: ModelPlacement): void {
  const layer = ifcLayerOf(open, placement);
  openElementsOf(open, layer);
  useAppStore.getState().setActivePanel('modelElements');
  addModelToGlobe(layer).catch(showFailure(`${open.name} is not drawn`));
}

async function readWithProgress(file: File, savedKey: string): Promise<OpenIfcModel> {
  const reading = new AbortController();
  const { name } = file;
  const stop = () => reading.abort(new Error('reading stopped'));
  useLocalIfcStore.setState(({ readings }) => ({ readings: [...readings, { savedKey, name, progress: null, stop }] }));
  const onProgress = (progress: ReadingProgress) =>
    useLocalIfcStore.setState(({ readings }) => ({
      readings: readings.map((known) => (known.savedKey === savedKey ? { ...known, progress } : known)),
    }));
  try {
    return await openIfcFile(file, { signal: reading.signal, onProgress });
  } finally {
    useLocalIfcStore.setState(({ readings }) => ({ readings: readings.filter((known) => known.savedKey !== savedKey) }));
  }
}

async function drawOrAskForPlace(open: OpenIfcModel): Promise<string> {
  const { name, layerId, savedPlacement, model } = open;
  const count = `${model.elements.byId.size} elements`;
  if (savedPlacement) {
    drawAt(open, savedPlacement);
    return `${name}: ${count}, at the place you chose`;
  }
  const ask = (notice: string) => {
    askForPlace({ layerId, name, notice });
    return `${name}: ${count}, click the map to place it. ${notice}`;
  };
  if (!model.place) return ask('The file has no coordinates.');
  let placement: ModelPlacement;
  try {
    placement = await placementFromFile(model.place, model.center);
  } catch (failure) {
    return ask(`The coordinates of the file cannot be used: ${failureText(failure)}`);
  }
  drawAt(open, placement);
  return `${name}: ${count}, at the coordinates of the file`;
}

async function flyToLocalIfc(layerId: string): Promise<void> {
  const tileset = useTiles3dLayerStore.getState().loaded[layerId];
  if (tileset) await flyToTileset(await showCesiumGlobe(), tileset);
}

async function showOpenModel({ layerId, name }: OpenIfcModel): Promise<string> {
  await flyToLocalIfc(layerId);
  return `${name} is open already`;
}

async function openFile(file: File): Promise<string> {
  const savedKey = savedKeyOf(file);
  if (useLocalIfcStore.getState().readings.some((reading) => reading.savedKey === savedKey)) {
    return `${file.name} is being read already`;
  }
  const alreadyOpen = useOpenIfcStore.getState().models.find((open) => open.savedKey === savedKey);
  if (alreadyOpen) return showOpenModel(alreadyOpen);
  await showCesiumGlobe();
  return drawOrAskForPlace(await readWithProgress(file, savedKey));
}

export async function openLocalIfc(file: File): Promise<ImportStatus> {
  try {
    return { text: await openFile(file), failed: false };
  } catch (failure) {
    showFailure('Import failed')(`${file.name}: ${failureText(failure)}`);
    return { text: `${file.name}: ${failureText(failure)}`, failed: true };
  }
}

export async function openSavedIfc({ key, name }: SavedModel): Promise<ImportStatus> {
  try {
    return await openLocalIfc(await loadSavedFile(key));
  } catch (failure) {
    return { text: `${name}: ${failureText(failure)}`, failed: true };
  }
}

function lowestHeightOf({ model }: OpenIfcModel): number {
  const lowest = [...model.elements.byId.values()].reduce(
    (height, { shape }) => (shape ? Math.min(height, shape.minimum[2]) : height),
    Number.POSITIVE_INFINITY,
  );
  if (!Number.isFinite(lowest)) throw new Error('The model has no shapes.');
  return lowest;
}

async function placementOnGround(viewer: Viewer, open: OpenIfcModel, placement: ModelPlacement): Promise<ModelPlacement> {
  const place = Cartographic.fromDegrees(placement.longitude, placement.latitude);
  const [ground] = await groundHeights(viewer.terrainProvider, [place]);
  if (ground === undefined) throw new Error('The terrain has no height at this place.');
  return { ...placement, height: ground - lowestHeightOf(open) };
}

export function moveLocalIfc(layerId: string, placement: ModelPlacement): void {
  const layer = layerOf(layerId);
  if (!layer) throw new Error('This IFC is no longer on the map.');
  leaveBimMode();
  changeLayers(() => useTiles3dLayerStore.getState().putLayer({ ...layer, placement }));
  flyToLocalIfc(layerId).catch(showFailure('The globe is not shown'));
}

export function pickPlaceAgain({ layerId, name }: OpenIfcModel): void {
  askForPlace({ layerId, name, notice: null });
}

export function cancelPlacing(layerId: string): void {
  stopAskingForPlace(layerId);
  if (!layerOf(layerId)) closeOpenIfc(layerId);
}

export async function placeAtClick(viewer: Viewer, longitude: number, latitude: number): Promise<void> {
  const [modelToPlace] = useLocalIfcStore.getState().modelsToPlace;
  const { layerId } = modelToPlace;
  stopAskingForPlace(layerId);
  const open = findOpenIfc(layerId);
  if (!open) return;
  const rotationDegrees = layerOf(layerId)?.placement?.rotationDegrees ?? 0;
  try {
    const placement = await placementOnGround(viewer, open, { longitude, latitude, height: 0, rotationDegrees });
    if (layerOf(layerId)) {
      moveLocalIfc(layerId, placement);
      return;
    }
    drawAt(open, placement);
    await keepPlacement(open, placement);
  } catch (failure) {
    askForPlace({ ...modelToPlace, notice: failureText(failure) });
  }
}

export async function putOnGround(open: OpenIfcModel, placement: ModelPlacement): Promise<void> {
  moveLocalIfc(open.layerId, await placementOnGround(await showCesiumGlobe(), open, placement));
}

function keepPlacement({ savedKey, layerId }: OpenIfcModel, placement: ModelPlacement): Promise<void> {
  return savePlacement(savedKey, placement).catch((failure: unknown) =>
    changeOpenIfc(layerId, { notice: `The place is not saved in this browser: ${failureText(failure)}` }),
  );
}

// undo changes the place too
useTiles3dLayerStore.subscribe(({ layers }, { layers: layersBefore }) => {
  for (const { id, placement } of layers) {
    const placementBefore = layersBefore.find((layer) => layer.id === id)?.placement;
    if (!placement || !placementBefore || placement === placementBefore) continue;
    const open = findOpenIfc(id);
    if (open) void keepPlacement(open, placement);
  }
});
