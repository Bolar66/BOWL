import * as THREE from 'three';

// Soft shapes, such as a sleeping cat, are made like clay: balls and rolls that melt into each other. A shape is a function
// that tells how far a point is from the surface (negative inside), and here a surface is made of it.

export type Clay = (x: number, y: number, z: number) => number;

// Two pieces joined. The softer, the wider the seam between them.
export function join(a: number, b: number, soft: number) {
  const h = Math.max(0, soft - Math.abs(a - b)) / soft;
  return Math.min(a, b) - h * h * soft * 0.25;
}
export const ball = (x: number, y: number, z: number, [cx, cy, cz]: Point, r: number, flat = 1) =>
  (Math.hypot(x - cx, (y - cy) / flat, z - cz) - r) * Math.min(1, flat);
// A roll between two points, thicker at one end
export function roll(x: number, y: number, z: number, [ax, ay, az]: Point, [bx, by, bz]: Point, ra: number, rb: number) {
  const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
  const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(x - ax - dx * k, y - ay - dy * k, z - az - dz * k) - ra - (rb - ra) * k;
}
type Point = readonly [number, number, number];

// The surface as a net: one corner in every small box that the surface goes through
export function sculpt(clay: Clay, [x0, y0, z0]: Point, [x1, y1, z1]: Point, step: number, paint: (x: number, y: number, z: number, out: THREE.Color) => void) {
  const [nx, ny, nz] = [Math.ceil((x1 - x0) / step) + 1, Math.ceil((y1 - y0) / step) + 1, Math.ceil((z1 - z0) / step) + 1];
  const field = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // First roughly, block by block: only near the surface is every point looked at
  const block = 5;
  const near = step * block * 0.95;
  for (let k = 0; k < nz; k += block) for (let j = 0; j < ny; j += block) for (let i = 0; i < nx; i += block) {
    const middle = clay(x0 + (i + 2) * step, y0 + (j + 2) * step, z0 + (k + 2) * step);
    for (let c = k; c < Math.min(nz, k + block); c++) for (let b = j; b < Math.min(ny, j + block); b++) for (let a = i; a < Math.min(nx, i + block); a++) {
      field[at(a, b, c)] = Math.abs(middle) > near ? middle : clay(x0 + a * step, y0 + b * step, z0 + c * step);
    }
  }

  const corner = new Int32Array(nx * ny * nz).fill(-1);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  const small = step * 0.5;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) if (field[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]! < 0) inside += 1;
    if (inside === 0 || inside === 8) continue;
    let [sx, sy, sz, cuts] = [0, 0, 0, 0];
    // The twelve edges of the box, and where the surface cuts them
    for (let axis = 0; axis < 3; axis++) for (let e = 0; e < 4; e++) {
      const [u, v] = [e & 1, e >> 1];
      const a: [number, number, number] = axis === 0 ? [0, u, v] : axis === 1 ? [u, 0, v] : [u, v, 0];
      const b: [number, number, number] = [...a];
      b[axis] = 1;
      const fa = field[at(i + a[0], j + a[1], k + a[2])]!;
      const fb = field[at(i + b[0], j + b[1], k + b[2])]!;
      if (fa < 0 === fb < 0) continue;
      const t = fa / (fa - fb);
      sx += a[0] + (b[0] - a[0]) * t;
      sy += a[1] + (b[1] - a[1]) * t;
      sz += a[2] + (b[2] - a[2]) * t;
      cuts += 1;
    }
    corner[at(i, j, k)] = positions.length / 3;
    const [x, y, z] = [x0 + (i + sx / cuts) * step, y0 + (j + sy / cuts) * step, z0 + (k + sz / cuts) * step];
    positions.push(x, y, z);
    const normal = [clay(x + small, y, z) - clay(x - small, y, z), clay(x, y + small, z) - clay(x, y - small, z), clay(x, y, z + small) - clay(x, y, z - small)];
    const long = Math.hypot(...normal) || 1;
    normals.push(...normal.map(n => n / long));
    paint(x, y, z, color);
    colors.push(color.r, color.g, color.b);
  }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, turned: boolean) => index.push(...(turned ? [a, b, c, a, c, d] : [a, c, b, a, d, c]));
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = field[at(i, j, k)]! < 0;
    const c = (a: number, b: number, d: number) => corner[at(i - a, j - b, k - d)]!;
    if (inside !== field[at(i + 1, j, k)]! < 0) quad(c(0, 0, 0), c(0, 1, 0), c(0, 1, 1), c(0, 0, 1), inside);
    if (inside !== field[at(i, j + 1, k)]! < 0) quad(c(0, 0, 0), c(0, 0, 1), c(1, 0, 1), c(1, 0, 0), inside);
    if (inside !== field[at(i, j, k + 1)]! < 0) quad(c(0, 0, 0), c(1, 0, 0), c(1, 1, 0), c(0, 1, 0), inside);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  shape.setIndex(index);
  return shape;
}
