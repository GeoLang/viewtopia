import { parseARGBColor, type BCFViewpoint } from '@ifc-lite/bcf';
import { BoundingSphere, Cartesian3, Math as CesiumMath, PerspectiveFrustum, Transforms } from 'cesium';
import { showOrthographically } from '../features/bim/planView';
import { requireBimSession, type BimSession } from '../features/bim/store';
import type { BcfComponent, BcfViewpoint } from '../features/coordination/api';
import { captureViewpoint, restoreViewpoint } from '../features/coordination/viewpoint';
import { withMesh } from '../features/elements/elementService';
import { boundingSphereOf } from '../features/elements/flyToElements';
import { useElementStore } from '../features/elements/store';
import { SEE_THROUGH } from '../features/elements/changeColors';
import { isRoom, type IfcElements } from './ifcElements';
import { horizontalDegrees, sceneViewpointOf, storedViewpointOf } from './issues';
import { visibilityWithRooms } from './rooms';
import { orbitAroundSphere, resetModelView } from './useModelViewer';

export interface IssueScene {
  elements: IfcElements;
  center: number[];
}

const SNAPSHOT_LONGEST_SIDE_PIXELS = 1500;

function pngOf(canvas: HTMLCanvasElement): string {
  const scale = Math.min(1, SNAPSHOT_LONGEST_SIDE_PIXELS / Math.max(canvas.width, canvas.height));
  const copy = document.createElement('canvas');
  copy.width = Math.round(canvas.width * scale);
  copy.height = Math.round(canvas.height * scale);
  const context = copy.getContext('2d');
  if (!context) throw new Error('This browser cannot draw the picture of the view.');
  context.drawImage(canvas, 0, 0, copy.width, copy.height);
  return copy.toDataURL('image/png');
}

// cesium starts loading the tiles of a moved camera in the first frame after the move
const FRAMES_BEFORE_PICTURE = 2;

function pictureOnceLoaded({ viewer: { scene }, tileset }: BimSession): Promise<string> {
  return new Promise((resolve, reject) => {
    let frames = 0;
    const stop = scene.postRender.addEventListener(() => {
      frames += 1;
      if (frames < FRAMES_BEFORE_PICTURE || !tileset.tilesLoaded) {
        scene.requestRender();
        return;
      }
      stop();
      try {
        // browsers clear a webgl canvas once the frame it was drawn in ends
        resolve(pngOf(scene.canvas));
      } catch (failure) {
        reject(failure);
      }
    });
    scene.requestRender();
  });
}

export function sceneAspectRatio(): number {
  const { clientWidth, clientHeight } = requireBimSession().viewer.scene.canvas;
  return clientWidth / clientHeight;
}

export async function captureIssueView({ elements, center }: IssueScene): Promise<BCFViewpoint> {
  const session = requireBimSession();
  const captured = { ...captureViewpoint(session), visibility: visibilityWithRooms(elements) };
  const viewpoint = storedViewpointOf(captured, center);
  return { ...viewpoint, snapshot: await pictureOnceLoaded(session) };
}

function showColoring(coloring: BcfViewpoint['coloring'], elements: IfcElements): void {
  if (coloring.length === 0) return;
  const colorById = new Map([...elements.byId.keys()].map((id): [string, string] => [id, SEE_THROUGH]));
  for (const { color, components } of coloring) {
    const { r, g, b, a } = parseARGBColor(color);
    for (const { ifcGuid } of components) {
      if (ifcGuid !== null) colorById.set(ifcGuid, `rgba(${r}, ${g}, ${b}, ${a / 255})`);
    }
  }
  useElementStore.getState().setColorById(colorById);
}

const FAILED_ELEMENT_ARGB = 'FFE03131';
// cameras around a smaller radius are inside the building, behind its walls
const SMALLEST_SHOWN_RADIUS_METRES = 15;

export async function captureFailingElements(failing: BcfComponent[], { elements, center }: IssueScene): Promise<BCFViewpoint> {
  resetModelView();
  const session = requireBimSession();
  const drawn = withMesh(failing.flatMap(({ ifcGuid }) => (ifcGuid === null ? [] : (elements.byId.get(ifcGuid) ?? []))));
  if (drawn.length > 0) {
    const { center: middle, radius } = boundingSphereOf(drawn);
    const shownRadius = Math.max(radius, Math.min(session.tileset.boundingSphere.radius, SMALLEST_SHOWN_RADIUS_METRES));
    orbitAroundSphere(session.viewer, new BoundingSphere(middle, shownRadius));
  }
  const coloring = [{ color: FAILED_ELEMENT_ARGB, components: failing }];
  showColoring(coloring, elements);
  const viewpoint = { ...captureViewpoint(session), visibility: visibilityWithRooms(elements), selection: failing, coloring };
  return { ...storedViewpointOf(viewpoint, center), snapshot: await pictureOnceLoaded(session) };
}

const NEAREST_ORBIT_POINT_METRES = 2;

function orbitAroundWhatIsAhead({ viewer, tileset }: BimSession): void {
  const { camera } = viewer;
  const toModel = Cartesian3.subtract(tileset.boundingSphere.center, camera.positionWC, new Cartesian3());
  const metresAhead = Math.max(Cartesian3.dot(toModel, camera.directionWC), NEAREST_ORBIT_POINT_METRES);
  const ahead = Cartesian3.multiplyByScalar(camera.directionWC, metresAhead, new Cartesian3());
  camera.constrainedAxis = Cartesian3.UNIT_Z;
  camera.lookAtTransform(Transforms.eastNorthUpToFixedFrame(Cartesian3.add(camera.positionWC, ahead, ahead)));
}

function withoutHiddenRooms(visibility: BcfViewpoint['visibility'], elements: IfcElements): BcfViewpoint['visibility'] {
  if (!visibility?.defaultVisibility) return visibility;
  const exceptions = visibility.exceptions.filter(({ ifcGuid }) => {
    const element = ifcGuid === null ? undefined : elements.byId.get(ifcGuid);
    return !element || !isRoom(element);
  });
  return { ...visibility, exceptions };
}

export async function showIssueView(stored: BCFViewpoint, { elements, center }: IssueScene): Promise<{ notInModel: string[] }> {
  const viewpoint = sceneViewpointOf(stored, center);
  const { camera, selection, coloring } = viewpoint;
  if (!camera) throw new Error('This view is only a picture, with no camera to move to.');
  resetModelView();
  const session = requireBimSession();
  const { viewer, tileset } = session;
  const colored = new Set(coloring.flatMap(({ components }) => components.map(({ ifcGuid }) => ifcGuid)));
  const { notInModel } = await restoreViewpoint({
    viewer,
    tileset,
    service: elements,
    viewpoint: {
      ...viewpoint,
      selection: selection.filter(({ ifcGuid }) => !colored.has(ifcGuid)),
      visibility: withoutHiddenRooms(viewpoint.visibility, elements),
    },
  });
  showColoring(coloring, elements);
  orbitAroundWhatIsAhead(session);
  const aspectRatio = sceneAspectRatio();
  if (camera.kind === 'orthogonal') {
    showOrthographically(viewer, camera.viewToWorldScale * aspectRatio);
  } else if (viewer.camera.frustum instanceof PerspectiveFrustum) {
    // cesium's fov is the angle along the longer side of the canvas
    viewer.camera.frustum.fov = CesiumMath.toRadians(
      aspectRatio > 1 ? horizontalDegrees(camera.fieldOfView, aspectRatio) : camera.fieldOfView,
    );
  }
  const missingColored = [...colored].filter((id): id is string => id !== null && !elements.byId.has(id));
  return { notInModel: [...new Set([...notInModel, ...missingColored])] };
}
