import type { MutableRefObject } from 'react';
import { Cartesian2, type Viewer } from 'cesium';
import { NavigationBadge } from '../../components/NavigationBadge';
import { groundAt } from '../../hooks/useFeaturePickerCesium';
import { useToolClicksCesium } from '../../hooks/useToolClicksCesium';
import type { ToolClickHandlers, ToolModeStore } from '../../hooks/useToolClicksMapLibre';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { cancelPlacing, isPlacingLocalIfc, placeAtClick, useLocalIfcStore } from './localIfc';

const placingMode: ToolModeStore = {
  getState: () => ({ mode: isPlacingLocalIfc() }),
  subscribe: (listener) => useLocalIfcStore.subscribe(() => listener({ mode: isPlacingLocalIfc() })),
};

const placingClicks: ToolClickHandlers = {
  onClick: (longitude, latitude) => {
    const viewer = getActiveCesiumViewer();
    if (viewer) void placeAtClick(viewer, longitude, latitude);
  },
  onDoubleClick: () => {},
};

export const groundUnder = (viewer: Viewer, x: number, y: number) => groundAt(viewer, new Cartesian2(x, y));

export function usePlaceLocalIfcCesium(viewerRef: MutableRefObject<Viewer | null>): void {
  useToolClicksCesium(viewerRef, placingMode, placingClicks, groundUnder);
}

export function LocalIfcPlacePrompt() {
  const modelToPlace = useLocalIfcStore((state) => state.modelsToPlace.at(0));
  if (!modelToPlace) return null;
  return (
    <NavigationBadge
      testIds={{ badge: 'local-ifc-place-prompt', hint: 'local-ifc-place-hint', notice: 'local-ifc-place-notice' }}
      title={`Place ${modelToPlace.name}`}
      hint="Click the map where the middle of the model belongs. Its lowest point is put on the ground there."
      notice={modelToPlace.notice}
      leaveLabel="Cancel"
      onLeave={() => cancelPlacing(modelToPlace.layerId)}
    />
  );
}
