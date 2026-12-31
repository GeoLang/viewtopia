import type { BCFTopic } from '@ifc-lite/bcf';
import { create } from 'zustand';
import { useElementStore } from '../features/elements/store';
import { randomUuid } from '../lib/randomUuid';
import { useTiles3dLayerStore, type ModelPlacement, type Tiles3dLayer } from '../store/tiles3dLayers';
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
  listed: IfcElement[];
  notice: string | null;
}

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

export function closeOpenIfc(layerId: string): void {
  requireOpenIfc(layerId).model.release();
  useOpenIfcStore.setState(({ models }) => ({ models: models.filter((open) => open.layerId !== layerId) }));
  useElementStore.getState().closeModel(layerId);
}

useTiles3dLayerStore.subscribe(({ layers }, { layers: layersBefore }) => {
  if (layers === layersBefore) return;
  const removed = layersBefore.filter(({ id }) => !layers.some((layer) => layer.id === id));
  for (const { id } of removed) if (findOpenIfc(id)) closeOpenIfc(id);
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

export const applyEdit = (layerId: string, edit: PropertyEdit) => changeEdits(layerId, (edited) => edited.apply(edit));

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
