import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useElementStore } from '../../src/features/elements/store';
import { SEE_THROUGH } from '../../src/features/elements/changeColors';
import { IfcElements, type WasmElement } from '../../src/ifcPage/ifcElements';
import { keepRoomsHidden, visibilityWithRooms } from '../../src/ifcPage/rooms';

function drawn(id: string, ifcClass: string, expressId: number): WasmElement {
  return {
    id,
    expressId,
    parentExpressId: null,
    treeKind: 'element',
    class: ifcClass,
    name: null,
    storey: null,
    baseHeight: null,
    location: { longitude: 0, latitude: 0, height: 0, radius: 1 },
    shape: null,
    properties: [],
  };
}

const house = new IfcElements([
  drawn('wall', 'IfcWall', 1),
  drawn('slab', 'IfcSlab', 2),
  drawn('kitchen', 'IfcSpace', 3),
  drawn('hall', 'IfcSpace', 4),
]);

const store = () => useElementStore.getState();
const hiddenRoomIds = () => [...store().suppressed].sort();

function closeModel() {
  store().showHidden();
  store().endIsolation();
  store().clearSelection();
  store().setColorById(null);
  store().setSuppressed([]);
}

let stop = () => {};
beforeEach(() => {
  closeModel();
  stop = keepRoomsHidden(house);
});
afterEach(() => stop());

describe('the rooms of a model', () => {
  it('are hidden until one is selected, and hidden again after', () => {
    expect(hiddenRoomIds()).toEqual(['hall', 'kitchen']);

    store().selectElements(['kitchen']);
    expect(hiddenRoomIds()).toEqual(['hall']);

    store().clearSelection();
    expect(hiddenRoomIds()).toEqual(['hall', 'kitchen']);
  });

  it('are drawn in the colour of a failed check, and not in the see-through one', () => {
    store().setColorById(new Map([['kitchen', '#e03131'], ['hall', SEE_THROUGH]]));

    expect(hiddenRoomIds()).toEqual(['hall']);
  });

  it('are drawn when only rooms are isolated, and not with the rest of a storey', () => {
    store().isolateElements(['kitchen', 'hall']);
    expect(hiddenRoomIds()).toEqual([]);

    store().isolateElements(['kitchen', 'hall', 'wall']);
    expect(hiddenRoomIds()).toEqual(['hall', 'kitchen']);
  });

  it('are drawn in a model that has nothing else', () => {
    stop();
    closeModel();

    stop = keepRoomsHidden(new IfcElements([drawn('kitchen', 'IfcSpace', 3)]));

    expect(hiddenRoomIds()).toEqual([]);
  });
});

describe('the BCF visibility of a view', () => {
  const exceptionsOf = () => visibilityWithRooms(house).exceptions.map(({ ifcGuid }) => ifcGuid);

  it('lists no room while every room is hidden', () => {
    store().hideElements(['slab', 'kitchen']);

    expect(visibilityWithRooms(house)).toMatchObject({ defaultVisibility: true, spacesVisible: false });
    expect(exceptionsOf()).toEqual(['slab']);
  });

  it('lists the other rooms as hidden when one is shown', () => {
    store().hideElements(['slab']);
    store().selectElements(['kitchen']);

    expect(visibilityWithRooms(house)).toMatchObject({ defaultVisibility: true, spacesVisible: true });
    expect(exceptionsOf()).toEqual(['slab', 'hall']);
  });

  it('lists what is shown of an isolated storey', () => {
    store().isolateElements(['wall', 'kitchen', 'hall']);
    store().selectElements(['kitchen']);

    expect(visibilityWithRooms(house)).toMatchObject({ defaultVisibility: false, spacesVisible: false });
    expect(exceptionsOf()).toEqual(['wall', 'kitchen']);
  });
});
