import { useEffect, useState } from 'react';
import { notifications } from '@mantine/notifications';
import { ScreenSpaceEventHandler, type Viewer } from 'cesium';
import { NavigationBadge } from '../../components/NavigationBadge';
import { editingText } from '../../components/UndoRedo';
import { useAppStore } from '../../store/app';
import { useDrawStore } from '../../store/draw';
import { useMeasureStore } from '../../store/measure';
import { showCesiumGlobe } from '../../viewer/showCesiumGlobe';
import { bindWalkInput } from '../../viewer/walkControls';
import { leaveBimMode } from '../bim/bimMode';
import { endWalk, standOnGround, stopWalking, useGlobeWalkStore, walkOnGround } from './globeWalk';

export function WalkOnGlobe() {
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const globeShown = useAppStore((state) => state.renderer === 'cesium' && state.activeTab === 'globe');
  const walking = useGlobeWalkStore((state) => state.walk !== null);
  const notice = useGlobeWalkStore((state) => state.notice);

  useEffect(() => {
    let open = true;
    useDrawStore.getState().setMode(null);
    useMeasureStore.getState().setMode(null);
    leaveBimMode();
    showCesiumGlobe().then(
      (globe) => {
        if (open) setViewer(globe);
      },
      (failure: Error) => {
        if (!open) return;
        notifications.show({ title: 'Walking is unavailable', message: failure.message, color: 'red' });
        stopWalking();
      },
    );
    return () => {
      open = false;
    };
  }, []);

  useEffect(() => {
    if (viewer && !globeShown) stopWalking();
  }, [viewer, globeShown]);

  useEffect(() => {
    if (!viewer) return;
    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);
    const unbindWalkInput = bindWalkInput({
      viewer,
      handler,
      onWalkTick: walkOnGround,
      onClick: (position) => standOnGround(viewer, position),
    });
    return () => {
      unbindWalkInput();
      handler.destroy();
      endWalk();
    };
  }, [viewer]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !editingText(event.target)) stopWalking();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <NavigationBadge
      testIds={{ badge: 'walk-badge', hint: 'walk-hint', notice: 'walk-notice' }}
      title="Walk"
      hint={
        walking
          ? 'W A S D or the arrow keys walk, Shift runs. Drag to look. Click the ground to stand there. Escape leaves.'
          : 'Click where you want to stand. Escape leaves.'
      }
      notice={notice}
      onLeave={stopWalking}
    />
  );
}
