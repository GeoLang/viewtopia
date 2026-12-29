import { create } from 'zustand';
import { ASSET_ID_PROPERTY } from '../../live/types';
import type { Tiles3dLayer } from '../../store/tiles3dLayers';
import type { CutPlane, SectionCut } from '../scene/sectionCut';
import type { ElementQueries } from './elementService';

// listing this many ids takes one hundred requests at the API's page size of 1000
export const ELEMENT_ID_LIMIT = 100_000;

const TILETOPIA_TILESET_PATH = /^(?:\/tiles)?\/v1\/assets\/([^/]+)\/tileset\.json$/;
const IFC_FILE_NAME = /\.ifc(zip)?$/i;
const LAND_XML_FILE_NAME = /\.(land)?xml$/i;

export function isIfcFileName(name: string): boolean {
  return IFC_FILE_NAME.test(name);
}

export function isLandXmlFileName(name: string): boolean {
  return LAND_XML_FILE_NAME.test(name);
}

export function tiletopiaAssetId(tilesetUrl: string): string | null {
  const url = new URL(tilesetUrl, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  return TILETOPIA_TILESET_PATH.exec(url.pathname)?.[1] ?? null;
}

export function elementIdOf(feature: { getProperty: (name: string) => unknown }): string | undefined {
  const id = feature.getProperty(ASSET_ID_PROPERTY);
  // tiletopia writes an empty string for a mesh that belongs to no element
  return typeof id === 'string' && id !== '' ? id : undefined;
}

export interface BrowserModel {
  elements: ElementQueries;
  readSectionCut: (cut: CutPlane, signal: AbortSignal) => Promise<SectionCut>;
}

export interface ElementModel {
  layerId: string;
  name: string;
  assetId: string | null;
  browserModel: BrowserModel | null;
}

export interface OlderVersion {
  layerId: string;
  browserModel: BrowserModel;
  shownColorById: ReadonlyMap<string, string>;
}

export interface FocusedElement {
  id: string;
  fromScene: boolean;
}

export interface ModelElementSets {
  selected: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  isolated: ReadonlySet<string> | null;
}

interface ElementState {
  model: ElementModel | null;
  showsAllModels: boolean;
  setsOfOtherModels: ReadonlyMap<string, ModelElementSets>;
  olderVersion: OlderVersion | null;
  selected: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  isolated: ReadonlySet<string> | null;
  failed: ReadonlySet<string>;
  colorById: ReadonlyMap<string, string> | null;
  suppressed: ReadonlySet<string>;
  notBuilt: ReadonlySet<string>;
  focused: FocusedElement | null;
  openModel: (layer: Tiles3dLayer, browserModel?: BrowserModel) => ElementModel;
  setShowsAllModels: (showsAllModels: boolean) => void;
  setElementSets: (layerId: string, sets: ModelElementSets) => void;
  hideSelected: () => void;
  isolateSelected: (layerIds: Iterable<string>) => void;
  selectElement: (
    id: string,
    options: { additive: boolean; fromScene: boolean; contents?: Iterable<string> },
  ) => void;
  focusElement: (id: string) => void;
  selectElements: (ids: Iterable<string>) => void;
  clearSelection: () => void;
  hideElements: (ids: Iterable<string>) => void;
  showHidden: () => void;
  isolateElements: (ids: Iterable<string>) => void;
  endIsolation: () => void;
  setFailed: (ids: Iterable<string>) => void;
  setColorById: (colorById: ReadonlyMap<string, string> | null) => void;
  setSuppressed: (ids: Iterable<string>) => void;
  setNotBuilt: (ids: ReadonlySet<string>) => void;
  setOlderVersion: (olderVersion: OlderVersion | null) => void;
}

export function requireWithinElementLimit(count: number): void {
  if (count > ELEMENT_ID_LIMIT) {
    throw new Error(
      `${count} elements is over the limit of ${ELEMENT_ID_LIMIT}. Narrow the choice by class or storey.`,
    );
  }
}

function idSetWithinLimit(ids: Iterable<string>): ReadonlySet<string> {
  const set = new Set(ids);
  requireWithinElementLimit(set.size);
  return set;
}

export const NO_ELEMENT_SETS: ModelElementSets = { selected: new Set(), hidden: new Set(), isolated: null };

export function elementSetsOf(
  { model, selected, hidden, isolated, setsOfOtherModels }: ElementState,
  layerId: string,
): ModelElementSets {
  if (model?.layerId === layerId) return { selected, hidden, isolated };
  return setsOfOtherModels.get(layerId) ?? NO_ELEMENT_SETS;
}

function withSetsChanged(
  setsByLayer: ReadonlyMap<string, ModelElementSets>,
  change: (sets: ModelElementSets) => Partial<ModelElementSets>,
): ReadonlyMap<string, ModelElementSets> {
  return new Map([...setsByLayer].map(([layerId, sets]) => [layerId, { ...sets, ...change(sets) }]));
}

export const useElementStore = create<ElementState>((set, get) => ({
  model: null,
  showsAllModels: false,
  setsOfOtherModels: new Map(),
  olderVersion: null,
  selected: new Set(),
  hidden: new Set(),
  isolated: null,
  failed: new Set(),
  colorById: null,
  suppressed: new Set(),
  notBuilt: new Set(),
  focused: null,

  openModel: (layer, browserModel) => {
    const state = get();
    const open = state.model;
    if (open?.layerId === layer.id) return open;
    const { selected, hidden, isolated } = state.showsAllModels ? elementSetsOf(state, layer.id) : NO_ELEMENT_SETS;
    const setsOfOtherModels = new Map(state.setsOfOtherModels);
    setsOfOtherModels.delete(layer.id);
    if (state.showsAllModels && open) setsOfOtherModels.set(open.layerId, elementSetsOf(state, open.layerId));
    const model = {
      layerId: layer.id,
      name: layer.name,
      assetId: tiletopiaAssetId(layer.url),
      browserModel: browserModel ?? null,
    };
    set({ model, setsOfOtherModels, selected, hidden, isolated, failed: new Set(), colorById: null, suppressed: new Set(), notBuilt: new Set(), focused: null });
    return model;
  },

  setShowsAllModels: (showsAllModels) => set({ showsAllModels, setsOfOtherModels: new Map() }),

  setElementSets: (layerId, { selected, hidden, isolated }) => {
    const sets = {
      selected: idSetWithinLimit(selected),
      hidden: idSetWithinLimit(hidden),
      isolated: isolated && idSetWithinLimit(isolated),
    };
    if (get().model?.layerId === layerId) set({ ...sets, focused: null });
    else set({ setsOfOtherModels: new Map(get().setsOfOtherModels).set(layerId, sets) });
  },

  hideSelected: () => {
    const { selected, hidden, setsOfOtherModels } = get();
    set({
      hidden: idSetWithinLimit([...hidden, ...selected]),
      selected: new Set(),
      focused: null,
      setsOfOtherModels: withSetsChanged(setsOfOtherModels, (sets) => ({
        hidden: idSetWithinLimit([...sets.hidden, ...sets.selected]),
        selected: new Set(),
      })),
    });
  },

  isolateSelected: (layerIds) => {
    const state = get();
    const others = [...layerIds].filter((layerId) => layerId !== state.model?.layerId);
    set({
      isolated: state.selected,
      setsOfOtherModels: new Map(
        others.map((layerId) => {
          const sets = elementSetsOf(state, layerId);
          return [layerId, { ...sets, isolated: sets.selected }];
        }),
      ),
    });
  },

  selectElement: (id, { additive, fromScene, contents = [id] }) => {
    const chosen = [...contents];
    if (!additive) {
      const setsOfOtherModels = withSetsChanged(get().setsOfOtherModels, () => ({ selected: new Set() }));
      set({ selected: idSetWithinLimit(chosen), focused: { id, fromScene }, setsOfOtherModels });
      return;
    }
    const selected = new Set(get().selected);
    const removing = chosen.every((element) => selected.has(element));
    for (const element of chosen) {
      if (removing) selected.delete(element);
      else selected.add(element);
    }
    set({ selected: idSetWithinLimit(selected), focused: { id, fromScene } });
  },

  focusElement: (id) => set({ focused: { id, fromScene: false } }),

  selectElements: (ids) => set({ selected: idSetWithinLimit(ids), focused: null }),

  clearSelection: () =>
    set(({ setsOfOtherModels }) => ({
      selected: new Set(),
      focused: null,
      setsOfOtherModels: withSetsChanged(setsOfOtherModels, () => ({ selected: new Set() })),
    })),

  hideElements: (ids) => set({ hidden: idSetWithinLimit([...get().hidden, ...ids]) }),

  showHidden: () =>
    set(({ setsOfOtherModels }) => ({
      hidden: new Set(),
      setsOfOtherModels: withSetsChanged(setsOfOtherModels, () => ({ hidden: new Set() })),
    })),

  isolateElements: (ids) => set({ isolated: idSetWithinLimit(ids) }),

  endIsolation: () =>
    set(({ setsOfOtherModels }) => ({
      isolated: null,
      setsOfOtherModels: withSetsChanged(setsOfOtherModels, () => ({ isolated: null })),
    })),

  setFailed: (ids) => set({ failed: idSetWithinLimit(ids) }),

  setColorById: (colorById) => set({ colorById }),

  setSuppressed: (ids) => set({ suppressed: idSetWithinLimit(ids) }),

  setNotBuilt: (ids) => set({ notBuilt: ids }),

  setOlderVersion: (olderVersion) => set({ olderVersion }),
}));
