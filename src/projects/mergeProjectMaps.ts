import type { Deal } from '../features/deals/deal';
import type { ViewtopiaProject } from '../features/project/projectFile';
import type { ImageOverlayEntry } from '../store/agentLayers';

function withSortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
}

export function canonicalJson(value: unknown): string {
  // postgres jsonb stores an object's keys in its own order
  return JSON.stringify(value ?? null, withSortedKeys);
}

function isSame(left: unknown, right: unknown): boolean {
  return canonicalJson(left) === canonicalJson(right);
}

interface Versions<Value> {
  base: Value;
  ours: Value;
  theirs: Value;
}

function mergeEntries<Entry>({
  base,
  ours,
  theirs,
}: Versions<Map<string, Entry>>): Map<string, Entry> {
  const merged = new Map<string, Entry>();
  for (const [key, entry] of ours) {
    const changedHere = !isSame(base.get(key), entry);
    const kept = changedHere ? entry : theirs.get(key);
    if (kept !== undefined) merged.set(key, kept);
  }
  for (const [key, entry] of theirs) {
    const changedThere = !isSame(base.get(key), entry);
    if (!ours.has(key) && changedThere) merged.set(key, entry);
  }
  return merged;
}

function mergeLists<Entry>(
  versions: Versions<Entry[] | undefined>,
  keyOf: (entry: Entry) => string,
): Entry[] {
  const byKey = (entries: Entry[] | undefined) =>
    new Map((entries ?? []).map((entry) => [keyOf(entry), entry]));
  const merged = mergeEntries({
    base: byKey(versions.base),
    ours: byKey(versions.ours),
    theirs: byKey(versions.theirs),
  });
  return [...merged.values()];
}

function mergeDeals({ base, ours, theirs }: Versions<Deal | undefined>): Deal | undefined {
  if (!ours) return isSame(base, theirs) ? undefined : theirs;
  if (!theirs) return isSame(base, ours) ? undefined : ours;
  return {
    name: isSame(base?.name, ours.name) ? theirs.name : ours.name,
    status: isSame(base?.status, ours.status) ? theirs.status : ours.status,
    shortlist: mergeLists(
      { base: base?.shortlist, ours: ours.shortlist, theirs: theirs.shortlist },
      (site) => site.featureId,
    ),
    commentIds: mergeLists(
      { base: base?.commentIds, ours: ours.commentIds, theirs: theirs.commentIds },
      (commentId) => commentId,
    ),
  };
}

function mergeOverlays(versions: Versions<ImageOverlayEntry[] | undefined>): ImageOverlayEntry[] {
  const idsThere = new Set((versions.theirs ?? []).map((overlay) => overlay.id));
  const idsBefore = new Set((versions.base ?? []).map((overlay) => overlay.id));
  return mergeLists(versions, (overlay) => overlay.id).map((overlay) => {
    const removedThere = idsBefore.has(overlay.id) && !idsThere.has(overlay.id);
    if (!removedThere) return overlay;
    // saving a map without an overlay deletes its attachment, so this one has to be uploaded again
    const { attachmentId: _deleted, ...withoutAttachment } = overlay;
    return withoutAttachment;
  });
}

function mergeLayerOrders({ base, ours, theirs }: Versions<string[]>, layerIds: Set<string>): string[] {
  const oursIsMoved = !isSame(
    base.filter((id) => ours.includes(id)),
    ours.filter((id) => base.includes(id)),
  );
  const [kept, other] = oursIsMoved ? [ours, theirs] : [theirs, ours];
  const merged = [...kept];
  other.forEach((id, place) => {
    if (merged.includes(id)) return;
    const beneath = other.slice(0, place).reverse().find((candidate) => merged.includes(candidate));
    const above = other.slice(place + 1).find((candidate) => merged.includes(candidate));
    if (beneath !== undefined) merged.splice(merged.indexOf(beneath) + 1, 0, id);
    else if (above !== undefined) merged.splice(merged.indexOf(above), 0, id);
  });
  return merged.filter((id) => layerIds.has(id));
}

function basemapOf(map: ViewtopiaProject | undefined) {
  if (!map) return undefined;
  const { basemap, customBasemap, localBasemap } = map;
  return { basemap, customBasemap, localBasemap };
}

export function mergeProjectMaps({
  base,
  ours,
  theirs,
}: {
  base: ViewtopiaProject | undefined;
  ours: ViewtopiaProject;
  theirs: ViewtopiaProject;
}): ViewtopiaProject {
  const { customBasemap: _custom, localBasemap: _local, deal: _deal, ...rest } = ours;
  const basemap = isSame(basemapOf(base), basemapOf(ours)) ? theirs : ours;
  const deal = mergeDeals({ base: base?.deal, ours: ours.deal, theirs: theirs.deal });
  const modelStates = mergeEntries({
    base: new Map(Object.entries(base?.modelStatesByAsset ?? {})),
    ours: new Map(Object.entries(ours.modelStatesByAsset ?? {})),
    theirs: new Map(Object.entries(theirs.modelStatesByAsset ?? {})),
  });
  const idOf = (entry: { id: string }) => entry.id;
  const agentLayers = mergeLists(
    { base: base?.agentLayers, ours: ours.agentLayers, theirs: theirs.agentLayers },
    idOf,
  );
  const ogcLayers = mergeLists(
    { base: base?.ogcLayers, ours: ours.ogcLayers, theirs: theirs.ogcLayers },
    idOf,
  );
  const imageOverlays = mergeOverlays({
    base: base?.imageOverlays,
    ours: ours.imageOverlays,
    theirs: theirs.imageOverlays,
  });
  const layerOrder = mergeLayerOrders(
    { base: base?.layerOrder ?? [], ours: ours.layerOrder ?? [], theirs: theirs.layerOrder ?? [] },
    new Set([...agentLayers, ...ogcLayers, ...imageOverlays].map(idOf)),
  );
  return {
    ...rest,
    renderer: isSame(base?.renderer, ours.renderer) ? theirs.renderer : ours.renderer,
    basemap: basemap.basemap,
    ...(basemap.customBasemap ? { customBasemap: basemap.customBasemap } : {}),
    ...(basemap.localBasemap ? { localBasemap: basemap.localBasemap } : {}),
    splitView: isSame(base?.splitView, ours.splitView) ? theirs.splitView : ours.splitView,
    agentLayers,
    markers: mergeLists({ base: base?.markers, ours: ours.markers, theirs: theirs.markers }, idOf),
    ogcLayers,
    layerOrder,
    tiles3dLayers: mergeLists(
      { base: base?.tiles3dLayers, ours: ours.tiles3dLayers, theirs: theirs.tiles3dLayers },
      idOf,
    ),
    modelStatesByAsset: Object.fromEntries(modelStates),
    imageOverlays,
    ...(deal ? { deal } : {}),
  };
}

export function addToProjectMap(added: ViewtopiaProject, map: ViewtopiaProject): ViewtopiaProject {
  const base: ViewtopiaProject = {
    ...added,
    agentLayers: [],
    markers: [],
    ogcLayers: [],
    tiles3dLayers: [],
    imageOverlays: [],
    layerOrder: [],
    modelStatesByAsset: {},
    deal: added.deal && map.deal ? { ...added.deal, shortlist: [], commentIds: [] } : undefined,
  };
  return mergeProjectMaps({ base, ours: added, theirs: map });
}
