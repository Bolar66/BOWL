import * as THREE from 'three';
import { join, type Clay } from '../cards/sculpt';
import type { P3 } from './sewing';

// The shapes that the parts of a puppet share. The middle of the head is at 0, and it looks towards +z.

// How high the top of the head is
export const TOP = 0.451;
export const skull: Clay = (x, y, z) => (Math.hypot(x / 1.14, y / 0.94, z) - 0.48) * 0.93;
// Clay that is left where both shapes are
export const cut = (a: number, b: number, soft: number) => -join(-a, -b, soft);
export const ease = (v: number, from: number, to: number) => { const k = Math.min(1, Math.max(0, (v - from) / (to - from))); return k * k * (3 - 2 * k); };
// How far around the head a point is: 0 is the face and pi is the back
export const around = (x: number, z: number) => Math.abs(Math.atan2(x, z));

// How far in front the surface of the face is at this point
export function front(x: number, y: number) {
  let z = 0.7;
  for (let i = 0; i < 60 && z > 0; i++) {
    const far = skull(x, y, z);
    if (far < 0.0008) break;
    z -= Math.max(0.001, far);
  }
  return z;
}

// The point of the head in this direction, lifted a little
export function onHead(direction: THREE.Vector3, lift: number) {
  const u = direction.clone().normalize();
  return u.multiplyScalar(0.48 / Math.hypot(u.x / 1.14, u.y / 0.94, u.z) + lift);
}

// A roll along the points
export function tube(points: (P3 | THREE.Vector3)[], radius: number, along = 24, round = 10) {
  const line = points.map(p => (Array.isArray(p) ? new THREE.Vector3(...p) : p));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), along, radius, round);
}

// A closed ring along the points
export const loop = (points: THREE.Vector3[], radius: number, along: number, round = 8) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), along, radius, round, true);

// A shape as if it was turned on a lathe: how far from the middle it is at each height
export function lathe(profile: [radius: number, y: number][], round: number, smooth = 6) {
  const line = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const points = line.getPoints(profile.length * smooth).map(p => new THREE.Vector2(Math.max(0.0004, p.x), p.y));
  return new THREE.LatheGeometry(points, round, Math.PI);
}

// ---------- Flat shapes that are cut out of felt. The size is about 1 from the middle to the edge. ----------
export const star = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2;
  const far = i % 2 ? 0.48 : 1;
  return new THREE.Vector2(Math.sin(angle) * far, Math.cos(angle) * far);
});
export const heart = Array.from({ length: 40 }, (_, i) => {
  const t = (i / 40) * Math.PI * 2;
  return new THREE.Vector2(Math.sin(t) ** 3, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 + 0.1);
});
export function cutout(points: THREE.Vector2[], size: number, thick = 0.02) {
  const shape = new THREE.Shape(points.map(p => p.clone().multiplyScalar(size)));
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelSize: thick * 0.4, bevelThickness: thick * 0.4, bevelSegments: 2, curveSegments: 8 });
}

// A flat ring around the head or the body
export const ring = (radius: number, thick: number, round: number, along: number) => new THREE.TorusGeometry(radius, thick, round, along);
export const FLAT: P3 = [Math.PI / 2, 0, 0];
