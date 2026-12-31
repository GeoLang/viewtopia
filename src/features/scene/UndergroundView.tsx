import { useEffect, useState } from 'react';
import type { Viewer } from 'cesium';
import { NavigationBadge } from '../../components/NavigationBadge';
import { useBimModeStore } from '../bim/store';
import { useGlobeWalkStore } from '../walk/globeWalk';
import {
  closeGround,
  drawSeeThroughGround,
  metresBelowGround,
  openGround,
  returnToSurface,
  useUndergroundStore,
} from './underground';

export function UndergroundView({ viewer }: { viewer: Viewer | null }) {
  const settings = useUndergroundStore();
  const { on } = settings;
  const walking = useGlobeWalkStore((state) => state.walk !== null);
  const inBimMode = useBimModeStore((state) => state.session !== null);
  const [depth, setDepth] = useState<number | null>(null);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    openGround(viewer);
    const readDepth = () => {
      const metres = metresBelowGround(viewer);
      setDepth(metres === null ? null : Math.round(metres));
    };
    viewer.scene.postRender.addEventListener(readDepth);
    return () => {
      setDepth(null);
      if (viewer.isDestroyed()) return;
      viewer.scene.postRender.removeEventListener(readDepth);
      closeGround(viewer);
    };
  }, [viewer, on]);

  useEffect(() => {
    if (viewer && !viewer.isDestroyed() && settings.on) drawSeeThroughGround(viewer, settings);
  }, [viewer, settings]);

  if (!viewer || depth === null || walking || inBimMode) return null;
  return (
    <NavigationBadge
      testIds={{ badge: 'underground-badge', hint: 'underground-depth', notice: 'underground-notice' }}
      title="Below the ground"
      hint={`The camera is ${depth} m below the surface.`}
      notice={null}
      leaveLabel="Return to the surface"
      onLeave={() => returnToSurface(viewer)}
    />
  );
}
