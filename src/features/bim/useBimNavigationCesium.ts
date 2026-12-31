import { useEffect } from 'react';
import { ScreenSpaceEventHandler, ScreenSpaceEventType } from 'cesium';
import { useAppStore } from '../../store/app';
import { useMeasureStore } from '../../store/measure';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { bindWalkInput } from '../../viewer/walkControls';
import { useElementStore } from '../elements/store';
import { leaveBimMode, orbitAroundPick, standOnPick, stepWalk } from './bimMode';
import { useBimModeStore } from './store';

export function useBimNavigationCesium() {
  const session = useBimModeStore((state) => state.session);
  const navigation = useBimModeStore((state) => state.navigation);
  const openLayerId = useElementStore((state) => state.model?.layerId);
  const loaded = useTiles3dLayerStore((state) => state.loaded);
  // renderer and tab switches destroy the viewer without changing any other store this hook reads
  const renderer = useAppStore((state) => state.renderer);
  const activeTab = useAppStore((state) => state.activeTab);

  useEffect(() => {
    if (!session) return;
    const layerId = session.model.layerId;
    const modelGone = loaded[layerId] !== session.tileset || openLayerId !== layerId;
    if (session.viewer.isDestroyed() || modelGone) leaveBimMode();
  }, [session, openLayerId, loaded, renderer, activeTab]);

  useEffect(() => {
    if (!session || session.viewer.isDestroyed()) return;
    const { viewer } = session;
    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    if (navigation === 'orbit') {
      handler.setInputAction(({ position }: ScreenSpaceEventHandler.PositionedEvent) => {
        if (!useMeasureStore.getState().mode) orbitAroundPick(position);
      }, ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
      return () => {
        handler.destroy();
      };
    }
    const unbindWalkInput = bindWalkInput({
      viewer,
      handler,
      onWalkTick: ({ pressedKeys, seconds }) => {
        const { floorHeight } = useBimModeStore.getState();
        if (floorHeight === null) return;
        const movedFloorHeight = stepWalk(session, pressedKeys, seconds, floorHeight);
        if (movedFloorHeight !== floorHeight) useBimModeStore.setState({ floorHeight: movedFloorHeight });
      },
      onClick: (position) => {
        if (!useMeasureStore.getState().mode) standOnPick(position);
      },
    });
    return () => {
      unbindWalkInput();
      handler.destroy();
    };
  }, [session, navigation]);
}
