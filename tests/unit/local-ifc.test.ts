import { EllipsoidTerrainProvider, type Viewer } from 'cesium';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const globe = { terrainProvider: new EllipsoidTerrainProvider() } as Viewer;

vi.mock('idb', async () => {
  const database = (await import('./local-ifc-setup')).databaseInMemory();
  return { openDB: async () => database };
});
vi.mock('../../src/ifcPage/readIfc', async (original) => ({
  ...(await original<object>()),
  readIfc: vi.fn((await import('./local-ifc-setup')).readInThisThread),
}));
vi.mock('../../src/viewer/showCesiumGlobe', () => ({ showCesiumGlobe: async () => globe }));

import { useElementStore } from '../../src/features/elements/store';
import {
  cancelPlacing,
  moveLocalIfc,
  openLocalIfc,
  openSavedIfc,
  placeAtClick,
  putOnGround,
  useLocalIfcStore,
} from '../../src/features/localIfc/localIfc';
import { serializeProject } from '../../src/features/project/projectFile';
import { describedLayers } from '../../src/features/twinPage/layerSources';
import { useOpenIfcStore } from '../../src/ifcPage/openIfcModels';
import { readIfc } from '../../src/ifcPage/readIfc';
import { deleteSavedModel, loadSavedModel, savedKeyOf } from '../../src/ifcPage/savedModels';
import { startDocumentBridge } from '../../src/live/documentBridge';
import { useLiveStore } from '../../src/live/liveStore';
import { changeLayers, useLayerHistoryStore } from '../../src/store/layerHistory';
import { useTiles3dLayerStore, type ModelPlacement } from '../../src/store/tiles3dLayers';
import { ifcFixture } from './local-ifc-setup';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';

const ROOMS = 'rooms-lshape-2020.ifc';
const BOXES = 'twin_boxes.ifc';

const models = () => useTiles3dLayerStore.getState();
const onlyModel = () => useOpenIfcStore.getState().models[0];
const removeAll = () => {
  for (const { id } of models().layers) models().removeLayer(id);
};
const revoked: string[] = [];

beforeEach(() => {
  let urls = 0;
  URL.createObjectURL = () => `blob:${++urls}`;
  URL.revokeObjectURL = (url) => void revoked.push(url);
  useLayerHistoryStore.getState().clear();
});

afterEach(async () => {
  removeAll();
  for (const { layerId } of useLocalIfcStore.getState().modelsToPlace) cancelPlacing(layerId);
  for (const name of [ROOMS, BOXES]) await deleteSavedModel(savedKeyOf(ifcFixture(name)));
  revoked.length = 0;
});

async function placedBoxes(): Promise<ModelPlacement> {
  await openLocalIfc(ifcFixture(BOXES));
  await placeAtClick(globe, 11.5, 48.1);
  return models().layers[0].placement!;
}

describe('an IFC opened in the viewer', () => {
  it('stands at the coordinates of its site', async () => {
    const status = await openLocalIfc(ifcFixture(ROOMS));

    expect(status).toEqual({ text: `${ROOMS}: 12 elements, at the coordinates of the file`, failed: false });
    const [{ placement }] = models().layers;
    // the site is at -71.258072, 42.414864, and the middle of the model 7 m east and 5 m north of it
    expect(placement?.longitude).toBeCloseTo(-71.257987, 6);
    expect(placement?.latitude).toBeCloseTo(42.414909, 6);
    expect(useElementStore.getState().model?.browserModel).not.toBeNull();
  });

  it('without coordinates waits for a click and stands on the ground there', async () => {
    const { text } = await openLocalIfc(ifcFixture(BOXES));
    expect(text).toContain('click the map to place it. The file has no coordinates.');
    expect(models().layers).toEqual([]);

    await placeAtClick(globe, 11.5, 48.1);

    expect(models().layers[0].placement).toEqual({ longitude: 11.5, latitude: 48.1, height: 0, rotationDegrees: 0 });
    expect(useLocalIfcStore.getState().modelsToPlace).toEqual([]);
  });

  it('is released when its place is not chosen', async () => {
    await openLocalIfc(ifcFixture(BOXES));
    cancelPlacing(onlyModel().layerId);
    expect(useOpenIfcStore.getState().models).toEqual([]);
    expect(revoked.length).toBeGreaterThan(1);
  });

  it('is moved, and undo puts it back, with the place saved both times', async () => {
    const placed = await placedBoxes();
    const { layerId, savedKey } = onlyModel();
    const savedPlacement = async () => (await loadSavedModel(savedKey))?.placement;
    expect(await savedPlacement()).toEqual(placed);

    const turned = { ...placed, height: 520, rotationDegrees: 30 };
    moveLocalIfc(layerId, turned);
    await vi.waitFor(async () => expect(await savedPlacement()).toEqual(turned));

    useLayerHistoryStore.getState().undo();
    expect(models().layers[0].placement).toEqual(placed);
    await vi.waitFor(async () => expect(await savedPlacement()).toEqual(placed));

    moveLocalIfc(layerId, turned);
    await putOnGround(onlyModel(), turned);
    expect(models().layers[0].placement).toEqual({ ...turned, height: 0 });
  });

  it('releases its model when removed, and removing it cannot be undone', async () => {
    const placed = await placedBoxes();
    moveLocalIfc(onlyModel().layerId, { ...placed, height: 5 });
    const { url } = models().layers[0];

    changeLayers(removeAll);

    expect(useOpenIfcStore.getState().models).toEqual([]);
    expect(revoked).toContain(url);
    const { model, browserModels } = useElementStore.getState();
    expect({ model, size: browserModels.size }).toEqual({ model: null, size: 0 });
    useLayerHistoryStore.getState().undo();
    expect(models().layers).toEqual([]);
  });

  it('opens again from the browser at the chosen place without a second reading', async () => {
    const placed = await placedBoxes();
    const { savedKey, name } = onlyModel();
    removeAll();
    vi.mocked(readIfc).mockClear();

    await openSavedIfc({ key: savedKey, name, bytes: 0, savedAt: 0, edits: [] });

    expect(models().layers[0].placement).toEqual(placed);
    expect(readIfc).not.toHaveBeenCalled();
  });

  it('is open beside another one, each with its elements', async () => {
    await openLocalIfc(ifcFixture(ROOMS));
    await placedBoxes();
    await openLocalIfc(ifcFixture(ROOMS));
    expect(models().layers.map(({ name }) => name)).toEqual([ROOMS, BOXES]);

    const elements = useElementStore.getState();
    const labelsOf = async (index: number) => {
      const { browserModel } = elements.openModel(models().layers[index]);
      return (await browserModel!.elements.listElements({})).total;
    };
    expect(await labelsOf(0)).toBe(12);
    expect(await labelsOf(1)).toBe(13);
    expect(elements.openModel(models().layers[0]).browserModel?.hiddenRooms?.size).toBe(2);
  });

  it('is left out of projects, live maps and the twin page', async () => {
    const server = new FakeAgoraServer();
    server.install();
    const stopBridge = startDocumentBridge();
    useLiveStore.getState().connect({ documentId: 'doc-1', token: 'jwt-token', role: 'edit' });
    server.accept();
    models().putLayer({ id: 'shared', name: 'shared', url: '/tiles/v1/assets/a/tileset.json', visible: true });
    await placedBoxes();

    expect(serializeProject('site').tiles3dLayers?.map(({ id }) => id)).toEqual(['shared']);
    expect(Object.keys(useLiveStore.getState().document.layers)).toEqual(['shared']);
    expect(useLiveStore.getState().unsharedLayerIds.size).toBe(0);
    expect(describedLayers()).toContainEqual(expect.objectContaining({ name: BOXES, problem: 'It is a file in this browser.' }));

    stopBridge();
    useLiveStore.getState().disconnect();
    server.restore();
  });
});
