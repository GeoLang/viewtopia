import { Cesium3DTileset, I3SDataProvider, type Scene, type Viewer } from 'cesium';

const FRAMES_A_SECOND_WHILE_LOADING = 30;
// cesium draws as often as the screen does when this is above the rate of the screen
const FRAMES_A_SECOND_AT_FULL_SPEED = 1000;

function isLoadingTiles({ globe, primitives }: Scene): boolean {
  if (!globe.tilesLoaded) return true;
  return Array.from({ length: primitives.length }, (_, index) => primitives.get(index)).some((primitive) => {
    if (primitive instanceof Cesium3DTileset) return !primitive.tilesLoaded;
    return primitive instanceof I3SDataProvider && primitive.layers.some(({ tileset }) => tileset?.tilesLoaded === false);
  });
}

export function drawSlowerWhileLoading(viewer: Viewer): void {
  const { camera, scene } = viewer;
  let isMoving = false;
  const setFrameRate = () => {
    const isSlower = !isMoving && isLoadingTiles(scene);
    viewer.targetFrameRate = isSlower ? FRAMES_A_SECOND_WHILE_LOADING : FRAMES_A_SECOND_AT_FULL_SPEED;
  };
  camera.moveStart.addEventListener(() => {
    isMoving = true;
    setFrameRate();
  });
  camera.moveEnd.addEventListener(() => {
    isMoving = false;
    setFrameRate();
  });
  scene.postRender.addEventListener(setFrameRate);
}
