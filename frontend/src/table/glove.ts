import * as THREE from 'three';

// The glove of the other player: one smooth shape with bones in its fingers. The shape is a formula (how far a point is
// from the surface), and the net of triangles is made from it when the game opens, so no model file is needed.
// It is a right hand with its palm down. The wrist is at the origin, the fingers point to -z and the thumb to -x.

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// The fingers are made wide apart, so that the skin between them is whole when they move. Each has a knuckle, a direction
// (fan), the lengths of its three parts and the radius at each joint.
const FINGERS = [
  { at: v(-0.178, 0.018, -0.4), fan: -0.5, parts: [0.17, 0.112, 0.085], radii: [0.067, 0.065, 0.061, 0.055] },
  { at: v(-0.054, 0.034, -0.43), fan: -0.16, parts: [0.187, 0.122, 0.088], radii: [0.068, 0.067, 0.063, 0.057] },
  { at: v(0.07, 0.026, -0.41), fan: 0.18, parts: [0.171, 0.112, 0.085], radii: [0.066, 0.064, 0.06, 0.054] },
  { at: v(0.182, 0.002, -0.355), fan: 0.54, parts: [0.134, 0.086, 0.07], radii: [0.06, 0.058, 0.053, 0.048] },
];
const THUMB = {
  joints: [v(-0.1, -0.03, -0.1), v(-0.238, -0.05, -0.225), v(-0.325, -0.056, -0.34), v(-0.372, -0.056, -0.44)],
  radii: [0.1, 0.08, 0.067, 0.058],
};
const DROOP = 0.1;

interface Cone { from: THREE.Vector3; to: THREE.Vector3; r1: number; r2: number }
// A bone bends around its axis. finger 4 is the thumb, and part 0 is the one next to the palm.
export interface FingerBone extends Cone { finger: number; part: number; axis: THREE.Vector3 }

function fingerBones(): FingerBone[] {
  const list: FingerBone[] = [];
  FINGERS.forEach(({ at, fan, parts, radii }, finger) => {
    let from = at.clone();
    parts.forEach((length, part) => {
      const down = DROOP * (part + 1);
      const way = v(Math.sin(fan) * Math.cos(down), -Math.sin(down), -Math.cos(fan) * Math.cos(down));
      const to = from.clone().addScaledVector(way, length);
      list.push({ finger, part, from, to, r1: radii[part]!, r2: radii[part + 1]!, axis: way.clone().cross(v(0, -1, 0)).normalize() });
      from = to;
    });
  });
  // The thumb bends towards the palm and down
  for (let part = 0; part < 3; part++) {
    const [from, to] = [THUMB.joints[part]!, THUMB.joints[part + 1]!];
    const way = to.clone().sub(from).normalize();
    list.push({ finger: 4, part, from, to, r1: THUMB.radii[part]!, r2: THUMB.radii[part + 1]!, axis: way.clone().cross(v(0.8, -0.6, 0)).normalize() });
  }
  return list;
}
export const BONES = fingerBones();

const PALM: Cone[] = [
  { from: v(-0.06, 0, -0.05), to: FINGERS[0]!.at, r1: 0.118, r2: 0.088 },
  { from: v(-0.02, 0.012, -0.05), to: FINGERS[1]!.at, r1: 0.124, r2: 0.092 },
  { from: v(0.035, 0.008, -0.05), to: FINGERS[2]!.at, r1: 0.122, r2: 0.087 },
  { from: v(0.075, -0.008, -0.05), to: FINGERS[3]!.at, r1: 0.11, r2: 0.077 },
  { from: v(0, 0, 0.16), to: v(0, 0, -0.03), r1: 0.122, r2: 0.13 },
  { from: v(-0.06, -0.035, -0.09), to: v(-0.17, -0.045, -0.2), r1: 0.1, r2: 0.082 },
];

// ---------- The formula ----------
function toCone(p: THREE.Vector3, { from, to, r1, r2 }: Cone) {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const z = to.z - from.z;
  const px = p.x - from.x;
  const py = p.y - from.y;
  const pz = p.z - from.z;
  const t = Math.min(1, Math.max(0, (px * x + py * y + pz * z) / (x * x + y * y + z * z)));
  return Math.hypot(px - x * t, py - y * t, pz - z * t) - (r1 + (r2 - r1) * t);
}
// Joins two shapes softly
const melt = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const FAR = 9;
const toPalm = (p: THREE.Vector3) => PALM.reduce((d, part) => melt(d, toCone(p, part), 0.055), FAR);
export function toGlove(p: THREE.Vector3) {
  let fingers = FAR;
  for (let f = 0; f < 5; f++) {
    let one = FAR;
    for (let part = 0; part < 3; part++) one = melt(one, toCone(p, BONES[f * 3 + part]!), 0.02);
    fingers = melt(fingers, one, f === 4 ? 0.03 : 0.012);
  }
  return melt(toPalm(p), fingers, 0.05);
}
const probe = v(0, 0, 0);
// The direction away from the surface
function outwards(p: THREE.Vector3, out: THREE.Vector3) {
  const e = 0.0025;
  const d = (x: number, y: number, z: number) => toGlove(probe.set(p.x + x, p.y + y, p.z + z));
  return out.set(d(e, 0, 0) - d(-e, 0, 0), d(0, e, 0) - d(0, -e, 0), d(0, 0, e) - d(0, 0, -e)).normalize();
}

// ---------- The net ----------
const LOW = v(-0.5, -0.21, -0.94);
const CELL = 0.0145;
const [NX, NY, NZ] = [Math.ceil(1 / CELL), Math.ceil(0.41 / CELL), Math.ceil(1.18 / CELL)];
const WIDE = 4;
const cell = (i: number, j: number, k: number) => i + NX * (j + NY * k);
// The edges of a small cube: two corners and the axis between them
const CUBE_EDGES = [
  [0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0], [0, 2, 1], [1, 3, 1], [4, 6, 1], [5, 7, 1], [0, 4, 2], [1, 5, 2], [2, 6, 2], [3, 7, 2],
] as const;

// The distance in every corner of the grid. Far from the surface nothing has to be counted exactly.
function measure() {
  const values = new Float32Array(NX * NY * NZ).fill(FAR);
  const p = v(0, 0, 0);
  for (let k = 0; k < NZ; k += WIDE) for (let j = 0; j < NY; j += WIDE) for (let i = 0; i < NX; i += WIDE) {
    const middle = toGlove(p.set(LOW.x + (i + WIDE / 2) * CELL, LOW.y + (j + WIDE / 2) * CELL, LOW.z + (k + WIDE / 2) * CELL));
    const far = Math.abs(middle) > CELL * WIDE * 1.05;
    for (let c = k; c < Math.min(NZ, k + WIDE); c++) for (let b = j; b < Math.min(NY, j + WIDE); b++) for (let a = i; a < Math.min(NX, i + WIDE); a++) {
      values[cell(a, b, c)] = far ? middle : toGlove(p.set(LOW.x + a * CELL, LOW.y + b * CELL, LOW.z + c * CELL));
    }
  }
  return values;
}

// Surface nets: one point in every small cube that the surface goes through, joined to its neighbours
function net() {
  const values = measure();
  const numbers = new Int32Array(values.length).fill(-1);
  const points: THREE.Vector3[] = [];
  const index: number[] = [];
  for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    let [count, x, y, z] = [0, 0, 0, 0];
    for (const [a, b, axis] of CUBE_EDGES) {
      const g = values[cell(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))]!;
      const h = values[cell(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))]!;
      if (g < 0 === h < 0) continue;
      const t = g / (g - h);
      x += (a & 1) + (axis === 0 ? t : 0);
      y += ((a >> 1) & 1) + (axis === 1 ? t : 0);
      z += (a >> 2) + (axis === 2 ? t : 0);
      count++;
    }
    if (!count) continue;
    numbers[cell(i, j, k)] = points.length;
    points.push(v(LOW.x + (i + x / count) * CELL, LOW.y + (j + y / count) * CELL, LOW.z + (k + z / count) * CELL));
  }
  const step = [1, NX, NX * NY];
  for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
    const here = cell(i, j, k);
    const inside = values[here]! < 0;
    for (let axis = 0; axis < 3; axis++) {
      if (values[here + step[axis]!]! < 0 === inside) continue;
      const b = step[(axis + 1) % 3]!;
      const c = step[(axis + 2) % 3]!;
      const [q0, q1, q2, q3] = [numbers[here]!, numbers[here - b]!, numbers[here - b - c]!, numbers[here - c]!];
      if (q0 < 0 || q1 < 0 || q2 < 0 || q3 < 0) continue;
      if (inside) index.push(q0, q1, q2, q0, q2, q3);
      else index.push(q0, q2, q1, q0, q3, q2);
    }
  }
  return { points, index };
}

// Every point follows the bones that are nearest to it. Bone 0 is the palm.
const FOLLOWS = 4;
function nearestBones(p: THREE.Vector3) {
  const near = [{ d: toPalm(p), bone: 0 }, ...BONES.map((b, i) => ({ d: toCone(p, b), bone: i + 1 }))].sort((a, b) => a.d - b.d).slice(0, FOLLOWS);
  const weights = near.map(({ d }) => Math.max(0, 1 - (d - near[0]!.d) / 0.06) ** 2);
  const sum = weights.reduce((a, b) => a + b, 0);
  return near.map(({ bone }, i) => ({ bone, weight: weights[i]! / sum }));
}

export function gloveShape(): THREE.BufferGeometry {
  const { points, index } = net();
  const position = new Float32Array(points.length * 3);
  const normals = new Float32Array(points.length * 3);
  const colors = new Float32Array(points.length * 3);
  const skinIndex = new Uint16Array(points.length * FOLLOWS);
  const skinWeight = new Float32Array(points.length * FOLLOWS);
  const normal = v(0, 0, 0);
  points.forEach((p, i) => {
    // Exactly on the surface
    for (let k = 0; k < 2; k++) {
      outwards(p, normal);
      p.addScaledVector(normal, -toGlove(p));
    }
    outwards(p, normal);
    p.toArray(position, i * 3);
    normal.toArray(normals, i * 3);
    // The shade in the folds is counted from the same formula
    let dark = 0;
    [0.018, 0.04, 0.075, 0.12].forEach((s, k) => { dark += Math.max(0, s - toGlove(probe.copy(p).addScaledVector(normal, s))) * 0.62 ** k; });
    const light = Math.max(0, 1 - dark * 7.5);
    colors.set([0.5 + 0.5 * light, 0.53 + 0.47 * light, 0.64 + 0.36 * light], i * 3);
    nearestBones(p).forEach(({ bone, weight }, k) => { skinIndex[i * FOLLOWS + k] = bone; skinWeight[i * FOLLOWS + k] = weight; });
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
  shape.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, FOLLOWS));
  shape.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, FOLLOWS));
  shape.setIndex(index);
  return shape;
}
