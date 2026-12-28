import {
  type Cartesian3,
  Cesium3DTileFeature,
  IonSnapGeometryType,
  IonSnapHeat,
  IonSnapMode,
  type IonSnapService,
  type Viewer,
} from 'cesium';
import { snapToElement } from '../features/elements/elementService';
import { elementIdOf, tiletopiaAssetId } from '../features/elements/store';
import {
  measureToolClicks,
  useMeasureStore,
  type MeasurePoint,
  type SnapTarget,
} from '../store/measure';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';
import { hitUnderPointer, locateMeasurePoint, pointAt } from './modelSnap';

type ExactTarget = Exclude<SnapTarget, 'drawn'>;

const APERTURE_PIXELS = 25;
const NO_ELEMENT = 'There is no element of a building model at that place.';

const TARGETS: Record<
  ExactTarget,
  { mode: IonSnapMode; accepts: (snap: IonSnapService.Result) => boolean; refusal: string }
> = {
  edge: {
    mode: IonSnapMode.NEAREST,
    accepts: (snap) => snap.geometryType !== IonSnapGeometryType.SURFACE,
    refusal: `No edge is within ${APERTURE_PIXELS} pixels of that place.`,
  },
  corner: {
    mode: IonSnapMode.NEAREST_KEYPOINT,
    // tiletopia answers the nearest corner of the element at any distance
    accepts: (snap) => snap.heat === IonSnapHeat.IN_RANGE,
    refusal: `No corner or middle of an edge is within ${APERTURE_PIXELS} pixels of that place.`,
  },
  centre: {
    mode: IonSnapMode.CENTER,
    accepts: () => true,
    refusal: 'That place has no circle or flat face with a centre.',
  },
};

interface ClickedElement {
  assetId: string;
  elementId: string;
  position: Cartesian3;
}

function elementUnderPointer(viewer: Viewer, x: number, y: number): ClickedElement | null {
  const hit = hitUnderPointer(viewer, x, y);
  if (!(hit?.object instanceof Cesium3DTileFeature)) return null;
  const { tileset } = hit.object;
  const { layers, loaded } = useTiles3dLayerStore.getState();
  const layer = layers.find(({ id }) => loaded[id] === tileset);
  const assetId = layer ? tiletopiaAssetId(layer.url) : null;
  const elementId = elementIdOf(hit.object);
  return assetId && elementId ? { assetId, elementId, position: hit.position } : null;
}

async function addExactPoint(viewer: Viewer, clicked: ClickedElement, target: ExactTarget) {
  const { mode, accepts, refusal } = TARGETS[target];
  const { canvas, camera } = viewer.scene;
  const snap = await snapToElement(clicked.assetId, {
    // a GlobalId can have a $ in it
    elementId: encodeURIComponent(clicked.elementId),
    testPoint: clicked.position,
    camera,
    canvasWidth: canvas.clientWidth,
    canvasHeight: canvas.clientHeight,
    snapAperture: APERTURE_PIXELS,
    snapMode: mode,
  });
  if (!snap?.snapPoint || !accepts(snap)) throw new Error(refusal);
  const [longitude, latitude, height] = pointAt(snap.snapPoint);
  measureToolClicks.onClick(longitude, latitude, height);
}

// clicks are answered in the order they were made, so a slow answer does not swap two points
let answered: Promise<void> | null = null;

export function locateExactly(viewer: Viewer, x: number, y: number): MeasurePoint | null {
  const { snapTarget, refuseSnap } = useMeasureStore.getState();
  if (snapTarget === 'drawn') return locateMeasurePoint(viewer, x, y);
  const clicked = elementUnderPointer(viewer, x, y);
  if (!clicked) {
    refuseSnap(NO_ELEMENT);
    return null;
  }
  answered = (answered ?? Promise.resolve())
    .then(() => addExactPoint(viewer, clicked, snapTarget))
    .catch((failure: unknown) =>
      refuseSnap(failure instanceof Error ? failure.message : String(failure)),
    );
  return null;
}

export const exactMeasureClicks = {
  onClick: measureToolClicks.onClick,
  onDoubleClick: () => {
    if (answered) void answered.then(measureToolClicks.onDoubleClick);
    else measureToolClicks.onDoubleClick();
  },
};
