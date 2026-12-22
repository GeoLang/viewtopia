import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import {
  type Viewer,
  type Cartesian2,
  Color,
  ConstantPositionProperty,
  PolylineDashMaterialProperty,
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
} from 'cesium';
import {
  drawToolClicks,
  useDrawStore,
  geometryVertices,
  geometryWithMovedVertex,
  type DrawMode,
} from '../store/draw';
import { useAppStore } from '../store/app';
import { Cartesian3 } from 'cesium';
import { cameraZoom } from './cameraSync';
import { depthTestOffUntilHorizon } from '../viewer/horizonDepthTest';
import {
  draggedVertexSnapLines,
  followSnapCandidates,
  pendingSnapLines,
  snapScreenPoint,
  type LngLat,
  type SnappedPosition,
} from './drawSnap';
import { cartToLngLat, useToolClicksCesium } from './useToolClicksCesium';

/** the entity id carries the vertex path, so a pick says which vertex it hit */
const VERTEX_ENTITY_PREFIX = 'draw-vertex-';
const SNAP_ENTITY_ID = 'draw-snap-point';

function cssToColor(hex: string, alpha = 0.8): Color {
  try {
    return Color.fromCssColorString(hex).withAlpha(alpha);
  } catch {
    return Color.fromCssColorString('#a78bfa').withAlpha(alpha);
  }
}

function snapPointer(
  viewer: Viewer,
  point: { x: number; y: number },
  extraLines: GeoJSON.Position[][],
): SnappedPosition | null {
  return snapScreenPoint((x, y) => cartToLngLat(viewer, x, y), point, extraLines);
}

function locateSnapped(viewer: Viewer, x: number, y: number): LngLat | null {
  const snapped = snapPointer(viewer, { x, y }, pendingSnapLines());
  return snapped?.position ?? cartToLngLat(viewer, x, y);
}

function showSnapPoint(viewer: Viewer, snapped: SnappedPosition | null): void {
  const shown = viewer.entities.getById(SNAP_ENTITY_ID);
  if (!snapped) {
    if (shown) viewer.entities.remove(shown);
    return;
  }
  const position = Cartesian3.fromDegrees(snapped.position[0], snapped.position[1]);
  if (shown) {
    shown.position = new ConstantPositionProperty(position);
    return;
  }
  viewer.entities.add({
    id: SNAP_ENTITY_ID,
    position,
    point: {
      pixelSize: 14,
      color: Color.TRANSPARENT,
      outlineColor: Color.CYAN,
      outlineWidth: 3,
      disableDepthTestDistance: depthTestOffUntilHorizon(viewer),
    },
  });
}

export function useDrawCesium(
  viewerRef: MutableRefObject<Viewer | null>,
) {
  useToolClicksCesium(viewerRef, useDrawStore, drawToolClicks, locateSnapped);
  const entityIdsRef = useRef<string[]>([]);
  // renderer switches destroy and rebuild the viewer, which drops entities on the old canvas
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);

  // Render drawn features as Cesium entities
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    const render = () => {
      const v = viewerRef.current;
      if (!v || v.isDestroyed()) return;

      // Clear old
      for (const eid of entityIdsRef.current) {
        const e = v.entities.getById(eid);
        if (e) v.entities.remove(e);
      }
      entityIdsRef.current = [];

      const { features, pending } = useDrawStore.getState();

      // Render completed features
      for (const f of features) {
        const color = cssToColor(f.color);
        if (f.type === 'Point') {
          const eid = `draw-${f.id}`;
          v.entities.add({
            id: eid,
            position: Cartesian3.fromDegrees(f.coords[0][0], f.coords[0][1]),
            point: { pixelSize: 8, color, outlineColor: Color.WHITE, outlineWidth: 2 },
          });
          entityIdsRef.current.push(eid);
        } else if (f.type === 'LineString') {
          const eid = `draw-${f.id}`;
          v.entities.add({
            id: eid,
            polyline: {
              positions: Cartesian3.fromDegreesArray(f.coords.flat()),
              width: f.lineWidth,
              material: color,
              clampToGround: true,
            },
          });
          entityIdsRef.current.push(eid);
        } else if (f.type === 'Polygon') {
          const eid = `draw-${f.id}`;
          v.entities.add({
            id: eid,
            polygon: {
              hierarchy: Cartesian3.fromDegreesArray(f.coords.flat()),
              material: cssToColor(f.color, 0.25),
              outline: true,
              outlineColor: color,
              outlineWidth: f.lineWidth,
            },
          });
          entityIdsRef.current.push(eid);
        } else if (f.type === 'Circle' && f.radius) {
          const eid = `draw-${f.id}`;
          v.entities.add({
            id: eid,
            position: Cartesian3.fromDegrees(f.coords[0][0], f.coords[0][1]),
            ellipse: {
              semiMajorAxis: f.radius,
              semiMinorAxis: f.radius,
              material: cssToColor(f.color, 0.25),
              outline: true,
              outlineColor: color,
              outlineWidth: f.lineWidth,
            },
          });
          entityIdsRef.current.push(eid);
        }
      }

      // Render pending preview
      if (pending.length >= 2) {
        const eid = 'draw-pending-line';
        const existing = v.entities.getById(eid);
        if (existing) v.entities.remove(existing);
        v.entities.add({
          id: eid,
          polyline: {
            positions: Cartesian3.fromDegreesArray(pending.flat()),
            width: 2,
            material: new PolylineDashMaterialProperty({
              color: Color.WHITE,
              dashLength: 8,
            }),
            clampToGround: true,
          },
        });
        entityIdsRef.current.push(eid);
      }
      for (let i = 0; i < pending.length; i++) {
        const eid = `draw-pending-pt-${i}`;
        const existing = v.entities.getById(eid);
        if (existing) v.entities.remove(existing);
        v.entities.add({
          id: eid,
          position: Cartesian3.fromDegrees(pending[i][0], pending[i][1]),
          point: { pixelSize: 6, color: Color.WHITE, outlineColor: Color.VIOLET, outlineWidth: 1 },
        });
        entityIdsRef.current.push(eid);
      }
    };

    const unsub = useDrawStore.subscribe(render);
    // Re-render onto the rebuilt viewer; the old entities went with it.
    entityIdsRef.current = [];
    render();

    return () => {
      unsub();
    };
  }, [viewerRef, renderer, activeTab]);

  // One draggable point per vertex while the Dataset Editor holds a geometry open
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    let draggingPath: number[] | null = null;
    let pointer: Cartesian2 | null = null;
    let pointerFrame: number | null = null;
    let rendered: GeoJSON.Geometry | null = null;
    const entityIds: string[] = [];

    const erase = () => {
      for (const id of entityIds) {
        const entity = viewer.entities.getById(id);
        if (entity) viewer.entities.remove(entity);
      }
      entityIds.length = 0;
    };

    const draw = (geometry: GeoJSON.Geometry) => {
      erase();
      for (const vertex of geometryVertices(geometry)) {
        const id = VERTEX_ENTITY_PREFIX + JSON.stringify(vertex.path);
        viewer.entities.add({
          id,
          position: Cartesian3.fromDegrees(vertex.position[0], vertex.position[1]),
          point: {
            pixelSize: 10,
            color: Color.WHITE,
            outlineColor: Color.fromCssColorString('#20c997'),
            outlineWidth: 2,
          },
        });
        entityIds.push(id);
      }
    };

    const sync = (state: { mode: DrawMode; vertexEdit: { geometry: GeoJSON.Geometry } | null }) => {
      if (pointer && !state.mode && !state.vertexEdit) forgetPointer();
      const geometry = state.vertexEdit?.geometry ?? null;
      if (geometry === rendered) return;
      rendered = geometry;
      if (geometry) draw(geometry);
      else erase();
    };

    const handler = new ScreenSpaceEventHandler(viewer.scene.canvas);

    handler.setInputAction((event: { position: Cartesian2 }) => {
      if (!useDrawStore.getState().vertexEdit) return;
      const picked = viewer.scene.pick(event.position) as { id?: { id?: unknown } } | undefined;
      const id = picked?.id?.id;
      if (typeof id !== 'string' || !id.startsWith(VERTEX_ENTITY_PREFIX)) return;
      draggingPath = JSON.parse(id.slice(VERTEX_ENTITY_PREFIX.length));
      viewer.scene.screenSpaceCameraController.enableInputs = false;
    }, ScreenSpaceEventType.LEFT_DOWN);

    const snapDraggedVertex = (point: Cartesian2, geometry: GeoJSON.Geometry, path: number[]) => {
      const snapped = snapPointer(viewer, point, draggedVertexSnapLines(geometry, path));
      return { snapped, position: snapped?.position ?? cartToLngLat(viewer, point.x, point.y) };
    };

    const followPointer = () => {
      pointerFrame = null;
      if (!pointer) return;
      const { mode, vertexEdit } = useDrawStore.getState();
      if (!draggingPath || !vertexEdit) {
        showSnapPoint(viewer, mode && snapPointer(viewer, pointer, pendingSnapLines()));
        return;
      }
      const { snapped, position } = snapDraggedVertex(pointer, vertexEdit.geometry, draggingPath);
      showSnapPoint(viewer, snapped);
      // the drag preview moves the points only, the store hears one move on release
      if (position) draw(geometryWithMovedVertex(vertexEdit.geometry, draggingPath, position));
    };

    const forgetPointer = () => {
      if (pointerFrame !== null) cancelAnimationFrame(pointerFrame);
      pointerFrame = null;
      pointer = null;
      showSnapPoint(viewer, null);
    };

    handler.setInputAction((movement: { endPosition: Cartesian2 }) => {
      const { mode, vertexEdit } = useDrawStore.getState();
      if (!mode && !vertexEdit) return;
      // cesium passes the same endPosition object to every mouse move
      pointer = movement.endPosition.clone();
      pointerFrame ??= requestAnimationFrame(followPointer);
    }, ScreenSpaceEventType.MOUSE_MOVE);

    handler.setInputAction((event: { position: Cartesian2 }) => {
      if (!draggingPath) return;
      const path = draggingPath;
      draggingPath = null;
      viewer.scene.screenSpaceCameraController.enableInputs = true;
      forgetPointer();
      const { vertexEdit, moveVertex } = useDrawStore.getState();
      if (!vertexEdit) return;
      const { position } = snapDraggedVertex(event.position, vertexEdit.geometry, path);
      if (position) moveVertex(path, position);
    }, ScreenSpaceEventType.LEFT_UP);

    sync(useDrawStore.getState());
    const unsub = useDrawStore.subscribe(sync);

    const snapCandidates = followSnapCandidates(() =>
      cameraZoom(viewer.camera.positionCartographic.height),
    );
    const refreshSnapCandidates = () => void snapCandidates.refresh();
    viewer.camera.moveEnd.addEventListener(refreshSnapCandidates);

    return () => {
      unsub();
      snapCandidates.stop();
      if (pointerFrame !== null) cancelAnimationFrame(pointerFrame);
      handler.destroy();
      if (viewer.isDestroyed()) return;
      viewer.camera.moveEnd.removeEventListener(refreshSnapCandidates);
      viewer.scene.screenSpaceCameraController.enableInputs = true;
      showSnapPoint(viewer, null);
      erase();
    };
  }, [viewerRef, renderer, activeTab]);
}
