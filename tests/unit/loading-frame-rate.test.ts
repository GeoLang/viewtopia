import { Cesium3DTileset, Event, PrimitiveCollection, type Viewer } from 'cesium';
import { expect, it } from 'vitest';
import { drawSlowerWhileLoading } from '../../src/viewer/loadingFrameRate';

function viewerWith({ globeLoaded, tilesetLoaded }: { globeLoaded: boolean; tilesetLoaded: boolean }) {
  const primitives = new PrimitiveCollection();
  const tileset = new Cesium3DTileset({});
  Object.defineProperty(tileset, 'tilesLoaded', { value: tilesetLoaded, writable: true });
  primitives.add(tileset);
  const viewer = {
    camera: { moveStart: new Event(), moveEnd: new Event() },
    scene: { globe: { tilesLoaded: globeLoaded }, primitives, postRender: new Event() },
    targetFrameRate: 0,
  };
  drawSlowerWhileLoading(viewer as unknown as Viewer);
  return { viewer, tileset: tileset as { tilesLoaded: boolean } };
}

it.each([
  { globeLoaded: false, tilesetLoaded: true },
  { globeLoaded: true, tilesetLoaded: false },
])('a still view is drawn 30 times a second while tiles load: %o', (loaded) => {
  const { viewer, tileset } = viewerWith(loaded);
  viewer.scene.postRender.raiseEvent();
  expect(viewer.targetFrameRate).toBe(30);

  viewer.scene.globe.tilesLoaded = true;
  tileset.tilesLoaded = true;
  viewer.scene.postRender.raiseEvent();
  expect(viewer.targetFrameRate).toBeGreaterThan(240);
});

it('a view that moves is drawn at full speed while tiles load', () => {
  const { viewer } = viewerWith({ globeLoaded: false, tilesetLoaded: false });
  viewer.scene.postRender.raiseEvent();
  viewer.camera.moveStart.raiseEvent();
  expect(viewer.targetFrameRate).toBeGreaterThan(240);
  viewer.scene.postRender.raiseEvent();
  expect(viewer.targetFrameRate).toBeGreaterThan(240);

  viewer.camera.moveEnd.raiseEvent();
  expect(viewer.targetFrameRate).toBe(30);
});
