import type { BCFTopic } from '@ifc-lite/bcf';
import { create } from 'zustand';
import { saveDownloadedFile } from '../features/coordination/api';
import { useElementStore } from '../features/elements/store';
import { randomUuid } from '../lib/randomUuid';
import { useTiles3dLayerStore, type ModelPlacement, type Tiles3dLayer } from '../store/tiles3dLayers';
import type { OlderModelState } from './CompareTab';
import { EditedIfc } from './editedIfc';
import { modelElements } from './elementGroups';
import type { IfcElement } from './ifcElements';
import { readIfc, readIfcFrom, type ReadIfc, type ReadingProgress } from './readIfc';
import { roomsAmongOtherElements } from './rooms';
import {
  READ_ANSWER_VERSION,
  loadIssues,
  loadSavedModel,
  saveEdits,
  saveIssues,
  savedKeyOf,
  saveModel,
} from './savedModels';
import type { PropertyEdit } from './worker';

export interface OpenIfcModel {
  layerId: string;
  savedKey: string;
  name: string;
  model: ReadIfc;
  savedPlacement: ModelPlacement | undefined;
  edited: EditedIfc;
  editCount: number;
  latestIfc: Promise<File>;
  idsFile: File | null;
  issues: BCFTopic[];
  older: OlderModelState;
  listed: IfcElement[];
  notice: string | null;
}

const NO_OLDER_MODEL: OlderModelState = { kind: 'none', failure: null };

export const useOpenIfcStore = create<{ models: OpenIfcModel[] }>(() => ({ models: [] }));

export function failureText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

export const findOpenIfc = (layerId: string) =>
  useOpenIfcStore.getState().models.find((open) => open.layerId === layerId);

function requireOpenIfc(layerId: string): OpenIfcModel {
  const open = findOpenIfc(layerId);
  if (!open) throw new Error('This IFC is no longer open.');
  return open;
}

export function changeOpenIfc(layerId: string, changes: Partial<OpenIfcModel>): void {
  useOpenIfcStore.setState(({ models }) => ({
    models: models.map((open) => (open.layerId === layerId ? { ...open, ...changes } : open)),
  }));
}

export async function openIfcFile(
  file: File,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (progress: ReadingProgress) => void },
): Promise<OpenIfcModel> {
  const savedKey = savedKeyOf(file);
  let notice: string | null = null;
  const noteStorageFailure = (failure: unknown) => {
    notice = `This model is not saved in this browser: ${failureText(failure)}`;
    return null;
  };
  const saved = await loadSavedModel(savedKey).catch(noteStorageFailure);
  const edits = saved?.edits ?? [];
  const issues = (await loadIssues(savedKey).catch(noteStorageFailure)) ?? [];
  const savedAnswer = saved?.answerVersion === READ_ANSWER_VERSION ? saved.answer : null;
  const answer = savedAnswer ?? (await readIfc(file, { signal, onProgress }));
  if (!savedAnswer && notice === null) {
    await saveModel(file, answer, { edits, placement: saved?.placement }).catch(noteStorageFailure);
  }
  signal.throwIfAborted();
  const model = readIfcFrom(answer);
  const edited = new EditedIfc(file, model.elements, edits);
  const open: OpenIfcModel = {
    layerId: randomUuid(),
    savedKey,
    name: file.name,
    model,
    savedPlacement: saved?.placement,
    edited,
    editCount: edits.length,
    latestIfc: edited.file(),
    idsFile: null,
    issues,
    older: NO_OLDER_MODEL,
    listed: modelElements(model.elements.byId.values()),
    notice,
  };
  useOpenIfcStore.setState(({ models }) => ({ models: [...models, open] }));
  return open;
}

export function ifcLayerOf({ layerId, name, model }: OpenIfcModel, placement?: ModelPlacement): Tiles3dLayer {
  return { id: layerId, name, url: model.tilesetUrl, visible: true, placement };
}

export function openElementsOf({ model: { elements, solidCuts } }: OpenIfcModel, layer: Tiles3dLayer): void {
  useElementStore.getState().openModel(layer, {
    elements,
    readSectionCut: solidCuts.readSectionCut,
    hiddenRooms: roomsAmongOtherElements(elements),
  });
}

const olderReadings = new Map<string, AbortController>();

export async function openOlderIfc(
  layerId: string,
  name: string,
  fileOf: (signal: AbortSignal) => Promise<File>,
): Promise<void> {
  closeOlderIfc(layerId);
  const reading = new AbortController();
  olderReadings.set(layerId, reading);
  const { signal } = reading;
  const showOlder = (older: OlderModelState) => changeOpenIfc(layerId, { older });
  showOlder({ kind: 'reading', name, progress: null });
  try {
    const answer = await readIfc(await fileOf(signal), {
      signal,
      onProgress: (progress) => showOlder({ kind: 'reading', name, progress }),
      centerOfOtherModel: requireOpenIfc(layerId).model.center,
    });
    signal.throwIfAborted();
    const model = readIfcFrom(answer);
    const layer = { id: randomUuid(), name, url: model.tilesetUrl, visible: true, olderVersionOf: layerId };
    useTiles3dLayerStore.getState().putLayer(layer);
    showOlder({
      kind: 'open',
      older: { name, layerId: layer.id, model, listed: modelElements(model.elements.byId.values()) },
    });
  } catch (failure) {
    if (signal.aborted) return;
    showOlder({ kind: 'none', failure: `${name}: ${failureText(failure)}` });
  }
}

export function closeOlderIfc(layerId: string): void {
  olderReadings.get(layerId)?.abort();
  olderReadings.delete(layerId);
  const { older } = requireOpenIfc(layerId);
  changeOpenIfc(layerId, { older: NO_OLDER_MODEL });
  if (older.kind !== 'open') return;
  older.older.model.release();
  useTiles3dLayerStore.getState().removeLayer(older.older.layerId);
}

export function closeOpenIfc(layerId: string): void {
  closeOlderIfc(layerId);
  requireOpenIfc(layerId).model.release();
  useOpenIfcStore.setState(({ models }) => ({ models: models.filter((open) => open.layerId !== layerId) }));
  useElementStore.getState().closeModel(layerId);
}

useTiles3dLayerStore.subscribe(({ layers }, { layers: layersBefore }) => {
  if (layers === layersBefore) return;
  const removed = layersBefore.filter(({ id }) => !layers.some((layer) => layer.id === id));
  for (const { id, olderVersionOf } of removed) {
    if (findOpenIfc(id)) closeOpenIfc(id);
    const newer = olderVersionOf && findOpenIfc(olderVersionOf);
    if (newer && newer.older.kind === 'open' && newer.older.older.layerId === id) closeOlderIfc(newer.layerId);
  }
});

async function changeEdits(layerId: string, change: (edited: EditedIfc) => Promise<void>): Promise<void> {
  const { edited, model, savedKey } = requireOpenIfc(layerId);
  await change(edited);
  const { edits } = edited;
  changeOpenIfc(layerId, {
    editCount: edits.length,
    latestIfc: edited.file(),
    listed: modelElements(model.elements.byId.values()),
  });
  await saveEdits(savedKey, edits).catch((failure: unknown) =>
    changeOpenIfc(layerId, { notice: `This edit is not saved in this browser: ${failureText(failure)}` }),
  );
}

const applyEdit = (layerId: string, edit: PropertyEdit) => changeEdits(layerId, (edited) => edited.apply(edit));

export const addPropertyTo = (layerId: string, elements: IfcElement[], key: string, value: PropertyEdit['value']) =>
  applyEdit(layerId, { kind: 'add', expressIds: elements.map(({ expressId }) => expressId), key, value });

export const changePropertyOf = (layerId: string, element: IfcElement, key: string, value: PropertyEdit['value']) =>
  applyEdit(layerId, { kind: 'change', expressIds: [element.expressId], key, value });

export async function downloadChangedIfc({ name, edited }: OpenIfcModel): Promise<void> {
  saveDownloadedFile({ name, blob: await edited.file() });
}

export function undoEdit(layerId: string): void {
  changeEdits(layerId, (edited) => edited.undo()).catch((failure: unknown) =>
    changeOpenIfc(layerId, { notice: `The edit is not undone: ${failureText(failure)}` }),
  );
}

export function changeIssues(layerId: string, issues: BCFTopic[]): void {
  changeOpenIfc(layerId, { issues });
  saveIssues(requireOpenIfc(layerId).savedKey, issues).catch((failure: unknown) =>
    changeOpenIfc(layerId, { notice: `The issues are not saved in this browser: ${failureText(failure)}` }),
  );
}
