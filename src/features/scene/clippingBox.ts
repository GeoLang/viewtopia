import { Cartesian3, Math as CesiumMath } from 'cesium';
import type { FacePlane } from './tilesetSection';

export interface ClippingBox {
  enabled: boolean;
  centre: [number, number, number];
  size: [number, number, number];
  turnDegrees: number;
}

export type BoxDirections = [Cartesian3, Cartesian3, Cartesian3];

export interface BoxFace {
  id: string;
  axis: 0 | 1 | 2;
  side: 1 | -1;
}

export const BOX_FACES: readonly BoxFace[] = [
  { id: 'box-x-high', axis: 0, side: 1 },
  { id: 'box-x-low', axis: 0, side: -1 },
  { id: 'box-y-high', axis: 1, side: 1 },
  { id: 'box-y-low', axis: 1, side: -1 },
  { id: 'box-top', axis: 2, side: 1 },
  { id: 'box-bottom', axis: 2, side: -1 },
];

const SMALLEST_BOX_SIDE_METRES = 0.1;

function movedAlong(point: Cartesian3, direction: Cartesian3, metres: number): Cartesian3 {
  return Cartesian3.add(point, Cartesian3.multiplyByScalar(direction, metres, new Cartesian3()), new Cartesian3());
}

export function turnedDirections([first, second, up]: BoxDirections, turnDegrees: number): BoxDirections {
  const turn = CesiumMath.toRadians(turnDegrees);
  const cosine = Math.cos(turn);
  const sine = Math.sin(turn);
  return [
    movedAlong(Cartesian3.multiplyByScalar(first, cosine, new Cartesian3()), second, sine),
    movedAlong(Cartesian3.multiplyByScalar(second, cosine, new Cartesian3()), first, -sine),
    up,
  ];
}

export function outwardNormal(directions: BoxDirections, { axis, side }: BoxFace): Cartesian3 {
  return Cartesian3.multiplyByScalar(directions[axis], side, new Cartesian3());
}

export function boxFaceCentre(box: ClippingBox, directions: BoxDirections, face: BoxFace): Cartesian3 {
  return movedAlong(Cartesian3.fromArray(box.centre), outwardNormal(directions, face), box.size[face.axis] / 2);
}

export function boxFacePlanes(box: ClippingBox, directions: BoxDirections): FacePlane[] {
  return BOX_FACES.map((face) => {
    const normal = outwardNormal(directions, face);
    return {
      id: face.id,
      normal: [normal.x, normal.y, normal.z],
      offset: Cartesian3.dot(normal, boxFaceCentre(box, directions, face)),
    };
  });
}

const EDGE_SIDES = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

export function boxEdges(box: ClippingBox, directions: BoxDirections): [Cartesian3, Cartesian3][] {
  const halfwayAlong = (point: Cartesian3, axis: number, side: number) =>
    movedAlong(point, directions[axis], (side * box.size[axis]) / 2);
  return [0, 1, 2].flatMap((axis) =>
    EDGE_SIDES.map(([side, otherSide]): [Cartesian3, Cartesian3] => {
      const middle = halfwayAlong(
        halfwayAlong(Cartesian3.fromArray(box.centre), (axis + 1) % 3, side),
        (axis + 2) % 3,
        otherSide,
      );
      return [halfwayAlong(middle, axis, -1), halfwayAlong(middle, axis, 1)];
    }),
  );
}

export function boxMovedBy(box: ClippingBox, shift: Cartesian3): ClippingBox {
  const [x, y, z] = box.centre;
  return { ...box, centre: [x + shift.x, y + shift.y, z + shift.z] };
}

export function boxWithMovedFace(
  box: ClippingBox,
  directions: BoxDirections,
  { face, metres }: { face: BoxFace; metres: number },
): ClippingBox {
  const outward = Math.max(metres, SMALLEST_BOX_SIDE_METRES - box.size[face.axis]);
  const size: ClippingBox['size'] = [...box.size];
  size[face.axis] += outward;
  const shift = Cartesian3.multiplyByScalar(outwardNormal(directions, face), outward / 2, new Cartesian3());
  return { ...boxMovedBy(box, shift), size };
}
