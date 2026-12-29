import * as THREE from 'three';
import { CARD_RATIO } from './faces';
import type { Oval } from './places';

// Keeps the cards above what they move over

// How much the sides of a card are bent down, as a part of its width, and half of its thickness
export const BEND = 0.035;
export const THICK = 0.004;
// How high the table is at a place
export type Ground = (x: number, z: number) => number;

const GAP = 0.003;
const POINTS = [-0.5, 0, 0.5].flatMap(x => [1, -1].flatMap(y => [-THICK, THICK].map(z => new THREE.Vector3(x, (y * CARD_RATIO) / 2, z - BEND * (2 * x) ** 2))));
const point = new THREE.Vector3();

// How much a card has to be raised so that no corner or edge of it is inside the table
export function clearance(at: THREE.Vector3, turn: THREE.Quaternion, size: number, ground: Ground): number {
  let up = 0;
  for (const corner of POINTS) {
    point.copy(corner).multiplyScalar(size).applyQuaternion(turn).add(at);
    up = Math.max(up, ground(point.x, point.z) + GAP - point.y);
  }
  return up;
}

// The painted rim of the arena table, around the velvet
export const BAND = 0.34;

// How high the table is at a place: the velvet is at 0, and the rim and the rail are higher
export const groundOf = ({ x: cx, z: cz, rx, rz }: Oval): Ground => (x, z) => {
  const [dx, dz] = [x - cx, z - cz];
  const f = Math.hypot(dx / rx, dz / rz);
  if (f < 0.5) return 0;
  // How far outside the edge
  const out = ((f - 1) * f) / Math.hypot(dx / rx ** 2, dz / rz ** 2);
  if (out < -BAND - 0.03) return 0;
  if (out < 0) return 0.027 + Math.max(0, 1 + out / BAND) * 0.016;
  return out < 0.05 ? 0.067 : 0.126;
};
