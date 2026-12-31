import { describe, expect, it } from 'vitest';
import type { ViewtopiaProject } from '../../src/features/project/projectFile';
import { addToProjectMap, mergeProjectMaps } from '../../src/projects/mergeProjectMaps';
import type { AgentMarker, ImageOverlayEntry } from '../../src/store/agentLayers';

function map(changes: Partial<ViewtopiaProject>): ViewtopiaProject {
  return {
    app: 'viewtopia',
    schemaVersion: 2,
    name: 'Venice',
    savedAt: '2026-08-23T10:00:00Z',
    renderer: 'maplibre',
    basemap: 'liberty',
    camera: { lng: 12.33, lat: 45.44, height: 1e5, heading: 0, pitch: -30, roll: 0 },
    agentLayers: [],
    markers: [],
    ogcLayers: [],
    imageOverlays: [],
    ...changes,
  };
}

function marker(id: string, label = id): AgentMarker {
  return { id, label, lon: 12.33, lat: 45.44, color: '#38bdf8' };
}

const sitePlan: ImageOverlayEntry = {
  id: 'site-plan',
  name: 'Site plan',
  attachmentId: 'attachment-1',
  corners: {
    topLeft: [12.3, 45.5],
    topRight: [12.4, 45.5],
    bottomRight: [12.4, 45.4],
    bottomLeft: [12.3, 45.4],
  },
  opacity: 1,
  visible: true,
};

describe('a map made outside a project', () => {
  it('adds its entries to the project, whose basemap and deal name stay', () => {
    const site = (featureId: string) => ({ featureId, label: featureId });
    const merged = addToProjectMap(
      map({
        basemap: 'dark',
        markers: [marker('sketch')],
        deal: { name: 'Draft', status: 'prospecting', shortlist: [site('lot-1')], commentIds: [] },
      }),
      map({
        markers: [marker('dock')],
        deal: { name: 'Quay sale', status: 'shortlisted', shortlist: [site('lot-2')], commentIds: [] },
      }),
    );

    expect(merged.basemap).toBe('liberty');
    expect(merged.markers.map((entry) => entry.id).sort()).toEqual(['dock', 'sketch']);
    expect(merged.deal).toMatchObject({ name: 'Quay sale', status: 'shortlisted' });
    expect(merged.deal?.shortlist.map((entry) => entry.featureId).sort()).toEqual(['lot-1', 'lot-2']);
  });
});

describe('two members changing one project map', () => {
  const services = (...ids: string[]) => ({
    ogcLayers: ids.map((id) => ({ id, name: id, type: 'wms' as const, url: 'https://maps.example/wms' })),
    layerOrder: ids,
  });

  it('keeps the layers one member moved in place when the other added one', () => {
    const base = map(services('a', 'b', 'c'));
    const added = map(services('a', 'new', 'b', 'c'));
    const moved = map(services('c', 'a', 'b'));
    expect(mergeProjectMaps({ base, ours: added, theirs: moved }).layerOrder).toEqual(['c', 'a', 'new', 'b']);
    expect(mergeProjectMaps({ base, ours: moved, theirs: added }).layerOrder).toEqual(['c', 'a', 'new', 'b']);
  });

  it('forgets the place of a layer the other member removed', () => {
    const merged = mergeProjectMaps({
      base: map(services('a', 'b', 'c')),
      ours: map(services('c', 'b', 'a')),
      theirs: map(services('a', 'c')),
    });
    expect(merged.layerOrder).toEqual(['c', 'a']);
  });

  it('keeps what each added and drops what each removed', () => {
    const merged = mergeProjectMaps({
      base: map({ markers: [marker('a'), marker('b'), marker('c')] }),
      ours: map({ markers: [marker('b'), marker('c'), marker('ours')] }),
      theirs: map({ markers: [marker('a'), marker('b'), marker('theirs')] }),
    });

    expect(merged.markers.map((entry) => entry.id).sort()).toEqual(['b', 'ours', 'theirs']);
  });

  it('takes their change to an entry this browser left alone, and ours when both changed it', () => {
    const merged = mergeProjectMaps({
      base: map({ markers: [marker('a'), marker('b')] }),
      ours: map({ markers: [marker('a'), marker('b', 'ours')] }),
      theirs: map({ markers: [marker('a', 'theirs'), marker('b', 'theirs')] }),
    });

    expect(merged.markers.map((entry) => entry.label)).toEqual(['theirs', 'ours']);
  });

  it('takes their basemap when only they changed it, and never their camera', () => {
    const theirCamera = { lng: 2.35, lat: 48.85, height: 1e5, heading: 0, pitch: -30, roll: 0 };
    const merged = mergeProjectMaps({
      base: map({}),
      ours: map({}),
      theirs: map({ basemap: 'dark', camera: theirCamera }),
    });

    expect(merged.basemap).toBe('dark');
    expect(merged.camera.lng).toBe(12.33);
  });

  it('uploads an overlay again when they removed it and this browser changed it', () => {
    const { attachmentId: _deleted, ...withoutAttachment } = sitePlan;
    const merged = mergeProjectMaps({
      base: map({ imageOverlays: [sitePlan] }),
      ours: map({ imageOverlays: [{ ...sitePlan, opacity: 0.5 }] }),
      theirs: map({}),
    });

    expect(merged.imageOverlays).toEqual([{ ...withoutAttachment, opacity: 0.5 }]);
  });

  it('counts the same entry with its keys in another order as unchanged', () => {
    const reordered = { color: '#38bdf8', lat: 45.44, lon: 12.33, label: 'a', id: 'a' };
    const merged = mergeProjectMaps({
      base: map({ markers: [reordered] }),
      ours: map({ markers: [marker('a')] }),
      theirs: map({}),
    });

    expect(merged.markers).toEqual([]);
  });
});
