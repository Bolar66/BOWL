import * as THREE from 'three';
import { atEdge, type Oval } from './places';

// Shapes that follow the edge of an oval table

const PARTS = 192;

// How far along the edge each angle is, from 0 to 1, starting from the far end and going clockwise
function alongOf(oval: Oval) {
  const far = [0];
  let before = atEdge(oval, 0);
  for (let i = 1; i <= PARTS; i++) {
    const now = atEdge(oval, (i / PARTS) * 360);
    far.push(far[i - 1]! + Math.hypot(now.x - before.x, now.z - before.z));
    before = now;
  }
  const long = far[PARTS]!;
  return { long, along: far.map(f => f / long) };
}

export function edgeOf(oval: Oval) {
  const { long, along } = alongOf(oval);
  return {
    long,
    at(degrees: number) {
      const k = (((degrees % 360) + 360) % 360) / 360 * PARTS;
      const i = Math.min(PARTS - 1, Math.floor(k));
      return along[i]! + (along[i + 1]! - along[i]!) * (k - i);
    },
  };
}

// Draws a profile around the table. A point of the profile tells how far outside the edge it is, and how high.
export function sweep(oval: Oval, profile: readonly (readonly [number, number])[]) {
  const { along } = alongOf(oval);
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const last = profile.length - 1;
  for (let i = 0; i <= PARTS; i++) {
    profile.forEach(([out, y], j) => {
      const { x, z } = atEdge(oval, (i / PARTS) * 360, out);
      positions.push(x, y, z);
      uvs.push(along[i]!, j / last);
      if (i === PARTS || j === last) return;
      const a = i * (last + 1) + j;
      index.push(a, a + 1, a + last + 1, a + 1, a + last + 2, a + last + 1);
    });
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

// The top of the table. The picture on it is laid from above: its top edge is the far end.
export function plate(oval: Oval, y: number, out = 0) {
  const outline = new THREE.Shape();
  for (let i = 0; i < PARTS; i++) {
    const { x, z } = atEdge(oval, (i / PARTS) * 360, out);
    if (i) outline.lineTo(x, -z);
    else outline.moveTo(x, -z);
  }
  const shape = new THREE.ShapeGeometry(outline);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < position!.count; i++) {
    uv!.setXY(i, (position!.getX(i) - oval.x) / (2 * (oval.rx + out)) + 0.5, (position!.getY(i) + oval.z) / (2 * (oval.rz + out)) + 0.5);
  }
  shape.rotateX(-Math.PI / 2).translate(0, y, 0);
  return shape;
}
