import type { Viewer } from 'cesium';
import { redrawGlobes } from './redrawGlobes';

interface GroundSettings {
  depthTestAgainstTerrain: boolean;
  enableCollisionDetection: boolean;
}

// where two features set the same setting, the later one of this list applies
const FEATURES = ['buildings', 'underground', 'walk', 'bim'] as const;
type Feature = (typeof FEATURES)[number];

interface ViewerOverrides {
  settingsBefore: GroundSettings;
  byFeature: Map<Feature, Partial<GroundSettings>>;
}

const overridesByViewer = new WeakMap<Viewer, ViewerOverrides>();

function applyOverrides(viewer: Viewer, { settingsBefore, byFeature }: ViewerOverrides): void {
  const { globe, screenSpaceCameraController: controller } = viewer.scene;
  const settings = Object.assign({}, settingsBefore, ...FEATURES.map((feature) => byFeature.get(feature)));
  globe.depthTestAgainstTerrain = settings.depthTestAgainstTerrain;
  controller.enableCollisionDetection = settings.enableCollisionDetection;
  redrawGlobes();
}

export function overrideGroundSettings(viewer: Viewer, feature: Feature, settings: Partial<GroundSettings>): void {
  const { globe, screenSpaceCameraController: controller } = viewer.scene;
  const overrides = overridesByViewer.get(viewer) ?? {
    settingsBefore: {
      depthTestAgainstTerrain: globe.depthTestAgainstTerrain,
      enableCollisionDetection: controller.enableCollisionDetection,
    },
    byFeature: new Map(),
  };
  overridesByViewer.set(viewer, overrides);
  overrides.byFeature.set(feature, settings);
  applyOverrides(viewer, overrides);
}

export function restoreGroundSettings(viewer: Viewer, feature: Feature): void {
  const overrides = overridesByViewer.get(viewer);
  if (!overrides?.byFeature.delete(feature)) return;
  applyOverrides(viewer, overrides);
  if (overrides.byFeature.size === 0) overridesByViewer.delete(viewer);
}
