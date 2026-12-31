import { useEffect } from 'react';
import { useOpenIfcStore } from '../../ifcPage/openIfcModels';
import { keepRoomsHidden } from '../../ifcPage/rooms';
import { useElementStore } from '../elements/store';

export function useLocalIfcRooms(): void {
  const openLayerId = useElementStore((state) => state.model?.layerId);
  const elements = useOpenIfcStore(({ models }) => models.find(({ layerId }) => layerId === openLayerId)?.model.elements);
  useEffect(() => (elements ? keepRoomsHidden(elements) : undefined), [elements]);
}
