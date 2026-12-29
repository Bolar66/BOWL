import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hazeTexture } from '../studio/parts';
import { TAU } from './sponsors/pen';

// The things of a room are made here of many small painted shapes, and joined into a few big ones. A room full of cups and
// cushions then costs the device as little as a couple of boxes.

// One colour, or a colour for every place of the shape
export type Paint = string | ((x: number, y: number, z: number) => string);
export type At = readonly [number, number, number];

const SKINS = {
  // Glazed crockery and enamel
  glazed: () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1, side: THREE.DoubleSide }),
  // Wool, leaves, clay and bread
  soft: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.35, side: THREE.DoubleSide }),
  // Painted or oiled wood
  wood: () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4, envMapIntensity: 0.6 }),
  metal: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 1, envMapIntensity: 1.5, side: THREE.DoubleSide }),
  // Lights: brighter than white, so they shine
  light: () => new THREE.MeshBasicMaterial({ vertexColors: true }),
};
export type Skin = keyof typeof SKINS;

export function createCrafts() {
  const parts: Partial<Record<Skin, THREE.BufferGeometry[]>> = {};
  let frame = new THREE.Matrix4();
  const [spot, color, middle] = [new THREE.Object3D(), new THREE.Color(), new THREE.Vector3()];
  return {
    add(skin: Skin, shape: THREE.BufferGeometry, paint: Paint, at: At = [0, 0, 0], turn: At = [0, 0, 0], size: number | At = 1, shine = 1) {
      // Every triangle has its own colour, so the edges of the painted stripes are sharp
      const made = shape.index ? shape.toNonIndexed() : shape.clone();
      for (const name of Object.keys(made.attributes)) if (name !== 'position' && name !== 'normal') made.deleteAttribute(name);
      const { position } = made.attributes;
      const colors = new Float32Array(position!.count * 3);
      for (let i = 0; i < position!.count; i += 3) {
        middle.set(0, 0, 0);
        for (let k = 0; k < 3; k++) middle.add(spot.position.fromBufferAttribute(position!, i + k));
        middle.divideScalar(3);
        color.set(typeof paint === 'string' ? paint : paint(middle.x, middle.y, middle.z)).multiplyScalar(shine);
        for (let k = 0; k < 3; k++) color.toArray(colors, (i + k) * 3);
      }
      made.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      spot.position.set(...at);
      spot.rotation.set(...turn);
      if (typeof size === 'number') spot.scale.setScalar(size); else spot.scale.set(...size);
      spot.updateMatrix();
      made.applyMatrix4(spot.matrix).applyMatrix4(frame);
      (parts[skin] ??= []).push(made);
      shape.dispose();
    },
    // The things that are added inside belong to a piece of furniture that stands there
    within(at: At, turn: number, make: () => void) {
      const before = frame;
      frame = before.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(...at));
      make();
      frame = before;
    },
    finish(root: THREE.Object3D) {
      for (const [skin, shapes] of Object.entries(parts) as [Skin, THREE.BufferGeometry[]][]) {
        root.add(new THREE.Mesh(mergeGeometries(shapes), SKINS[skin]()));
        for (const shape of shapes) shape.dispose();
      }
    },
  };
}
export type Crafts = ReturnType<typeof createCrafts>;

// Something turned on a wheel: the points tell how wide it is at each height
export const turned = (points: readonly (readonly [number, number])[], sides = 28, steps = 20) =>
  new THREE.LatheGeometry(new THREE.SplineCurve(points.map(p => new THREE.Vector2(...p))).getPoints(steps), sides);

// A cushion: full in the middle, thin at the seams, and with four corners
export function cushion(w: number, h: number, d: number) {
  const sides = [1, -1].map(side => {
    const cloth = new THREE.PlaneGeometry(2, 2, 34, 34);
    const { position } = cloth.attributes;
    for (let i = 0; i < position!.count; i++) {
      const [x, y] = [position!.getX(i), position!.getY(i)];
      // The sides are pulled in between the corners
      position!.setXYZ(i, side * x * w * 0.5 * (0.9 + 0.1 * y * y), y * h * 0.5 * (0.9 + 0.1 * x * x), side * ((1 - x ** 4) * (1 - y ** 4)) ** 0.6 * d * 0.5);
    }
    cloth.computeVertexNormals();
    return cloth;
  });
  return mergeGeometries(sides);
}

// A leaf with a point and a fold in the middle, lying along x
export function leaf(long: number, wide: number) {
  const [a, b, c, d, e] = [[0, 0, 0], [long * 0.4, long * 0.05, wide * 0.5], [long, -long * 0.12, 0], [long * 0.4, long * 0.05, -wide * 0.5], [long * 0.42, -long * 0.02, 0]] as const;
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([a, b, e, b, c, e, c, d, e, d, a, e].flat(), 3));
  shape.computeVertexNormals();
  return shape;
}

// The soft shadow of a thing on the wall behind it, or on the floor
export function shade(root: THREE.Object3D, [w, h]: readonly [number, number], at: At, strength: number, turn: At = [0, 0, 0]) {
  const skin = new THREE.MeshBasicMaterial({ map: hazeTexture(), color: '#1E0B02', transparent: true, opacity: strength, depthWrite: false });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), skin);
  plane.position.set(...at);
  plane.rotation.set(...turn);
  plane.renderOrder = -1;
  root.add(plane);
}

// A cord that hangs between its points, and the places of the small lights on it
export function garland(points: readonly At[], sag: number, gap: number) {
  const along: THREE.Vector3[] = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [new THREE.Vector3(...points[i - 1]!), new THREE.Vector3(...points[i]!)];
    for (let k = i === 1 ? 0 : 1; k <= 14; k++) {
      const p = a.clone().lerp(b, k / 14);
      p.y -= Math.sin((k / 14) * Math.PI) * sag * a.distanceTo(b);
      along.push(p);
    }
  }
  const curve = new THREE.CatmullRomCurve3(along);
  const count = Math.round(curve.getLength() / gap);
  return { cord: new THREE.TubeGeometry(curve, along.length * 3, 0.007, 5), lights: curve.getSpacedPoints(count) };
}

export const around = (n: number, make: (angle: number, i: number) => void) => { for (let i = 0; i < n; i++) make((i / n) * TAU, i); };
