import {
  ArcType,
  Cartesian2,
  type Cartesian3,
  Color,
  type Cesium3DTileset,
  type Entity,
  type EntityCollection,
  type Scene,
} from 'cesium';

const PICK_REACH_PIXELS = 5;
const MARK_COLOR = Color.YELLOW;

function offsetsByDistance(reach: number): [number, number][] {
  const offsets: [number, number][] = [];
  for (let x = -reach; x <= reach; x++) {
    for (let y = -reach; y <= reach; y++) offsets.push([x, y]);
  }
  return offsets.sort(([ax, ay], [bx, by]) => Math.hypot(ax, ay) - Math.hypot(bx, by));
}

const PICK_OFFSETS = offsetsByDistance(PICK_REACH_PIXELS);

export function scanPositionAt(scene: Scene, scan: Cesium3DTileset, position: Cartesian2): Cartesian3 | null {
  const isScanAt = (at: Cartesian2, width: number) => scene.pick(at, width, width)?.primitive === scan;
  if (!isScanAt(position, 2 * PICK_REACH_PIXELS + 1)) return null;
  for (const [x, y] of PICK_OFFSETS) {
    const at = new Cartesian2(position.x + x, position.y + y);
    if (!isScanAt(at, 1)) continue;
    const picked = scene.pickPosition(at);
    if (picked) return picked;
  }
  return null;
}

export function drawMarks(entities: EntityCollection, positions: Cartesian3[], arcType: ArcType): Entity[] {
  const marks = positions.map((position) =>
    entities.add({
      position,
      point: {
        pixelSize: 9,
        color: MARK_COLOR,
        outlineColor: Color.BLACK,
        outlineWidth: 2,
        disableDepthTestDistance: arcType === ArcType.NONE ? Number.POSITIVE_INFINITY : 0,
      },
    }),
  );
  if (positions.length < 2) return marks;
  const line = entities.add({
    polyline: {
      positions,
      width: 3,
      arcType,
      material: MARK_COLOR,
      depthFailMaterial: MARK_COLOR.withAlpha(0.6),
    },
  });
  return [...marks, line];
}
