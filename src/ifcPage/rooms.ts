import type { BcfVisibility } from '../features/coordination/api';
import { componentsOf } from '../features/coordination/viewpoint';
import { withMesh } from '../features/elements/elementService';
import { useElementStore } from '../features/elements/store';
import { elementIsShown, type ElementStyle } from '../viewer/tilesetStyle';
import { SEE_THROUGH } from '../features/elements/changeColors';
import { isRoom, type IfcElements } from './ifcElements';

function hiddenRooms(
  roomIds: ReadonlySet<string>,
  { selected, colorById, isolated }: Pick<ElementStyle, 'selected' | 'colorById' | 'isolated'>,
): string[] {
  const onlyRoomsAreIsolated = isolated !== null && [...isolated].every((id) => roomIds.has(id));
  if (onlyRoomsAreIsolated) return [];
  return [...roomIds].filter((id) => {
    const color = colorById?.get(id);
    return !selected.has(id) && (color === undefined || color === SEE_THROUGH);
  });
}

export function roomsAmongOtherElements(elements: IfcElements): ReadonlySet<string> {
  const drawn = withMesh([...elements.byId.values()]);
  const rooms = drawn.filter(isRoom);
  return new Set(rooms.length === drawn.length ? [] : rooms.map(({ id }) => id));
}

export function keepRoomsHidden(elements: IfcElements): () => void {
  const roomIds = roomsAmongOtherElements(elements);
  if (roomIds.size === 0) return () => {};
  const hideRooms = () => {
    const state = useElementStore.getState();
    state.setSuppressed(hiddenRooms(roomIds, state));
  };
  hideRooms();
  return useElementStore.subscribe((state, before) => {
    const changed =
      state.selected !== before.selected || state.colorById !== before.colorById || state.isolated !== before.isolated;
    if (changed) hideRooms();
  });
}

export function visibilityWithRooms(elements: IfcElements): BcfVisibility {
  const state = useElementStore.getState();
  const { hidden, isolated } = state;
  const rooms = withMesh([...elements.byId.values()]).filter(isRoom);
  const roomIds = new Set(rooms.map(({ id }) => id));
  const roomsNotShown = [...roomIds].filter((id) => !elementIsShown(id, state));
  const defaultVisibility = isolated === null;
  const spacesVisible = defaultVisibility && roomsNotShown.length < roomIds.size;
  // bcf exceptions invert SpacesVisible for a room, so a hidden room is listed only while SpacesVisible is true
  const hiddenExceptions = [...[...hidden].filter((id) => !roomIds.has(id)), ...(spacesVisible ? roomsNotShown : [])];
  return {
    defaultVisibility,
    spacesVisible,
    spaceBoundariesVisible: false,
    openingsVisible: false,
    exceptions: componentsOf(isolated ? [...isolated].filter((id) => elementIsShown(id, state)) : hiddenExceptions),
  };
}
