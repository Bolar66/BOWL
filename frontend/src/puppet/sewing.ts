import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sculpt, type Clay } from '../cards/sculpt';
import type { Cloth } from './cloth';

// A bag of cloth pieces. All pieces of one material are joined into one shape, so a whole puppet is a few pictures for the
// graphics card, also when six of them sit around a table.

export type Kind = 'felt' | 'ply' | 'knit' | 'hard' | 'lens';
export type P3 = [number, number, number];
export type Bend = (p: THREE.Vector3) => void;
// A place inside the puppet that can be moved, and the cloth around it follows (acting.ts). rest and turn are where it is when
// nothing has been moved.
export interface Joint { bone: THREE.Bone; rest: THREE.Vector3; turn: THREE.Quaternion; index: number }
// Which joints a point follows and how much, from 0 to 1. What is left of it follows the puppet itself.
export type Tie = (x: number, y: number, z: number) => readonly (readonly [Joint, number])[];

// step: how small the bits of a sculpted shape are. shells: how many layers the fur has. fine: how round the round shapes are.
// fill: how strong the light of its own is (cloth.ts).
export interface Quality { step: number; shells: number; fine: number; fill: number }
export const NEAR: Quality = { step: 0.019, shells: 12, fine: 1, fill: 0 };
// From the other side of a table the fur would be thinner than a pixel, so there is none
export const TABLE: Quality = { step: 0.026, shells: 0, fine: 0.7, fill: 0.52 };
// It is smaller on a phone
export const POCKET: Quality = { step: 0.032, shells: 0, fine: 0.55, fill: 0.52 };
export const inGame = () => (Math.min(window.innerWidth, window.innerHeight) < 600 ? POCKET : TABLE);
// The small pictures of the editor
export const SMALL: Quality = { step: 0.028, shells: 6, fine: 0.5, fill: 0 };

// How far a joint may be moved
const REACH = 0.7;

const hex = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
export const mix = (a: string, b: string, k: number) =>
  '#' + [1, 3, 5].map(i => Math.round(hex(a, i) * (1 - k) + hex(b, i) * k).toString(16).padStart(2, '0')).join('');

interface Place { at?: P3; turn?: P3; size?: P3 | number }
interface Piece extends Place {
  color?: string;
  // How long the fur is
  fur?: number;
  // How many threads there are along the shape and around it
  ply?: [number, number];
}

function matrix(at: P3, turn: P3, size: P3 | number) {
  const [x, y, z] = typeof size === 'number' ? [size, size, size] : size;
  return new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(x, y, z));
}

// The same values for every corner of a shape
function fill(shape: THREE.BufferGeometry, name: string, values: number[]) {
  const many = shape.attributes.position!.count;
  const all = new Float32Array(many * values.length);
  for (let i = 0; i < many; i++) all.set(values, i * values.length);
  shape.setAttribute(name, new THREE.BufferAttribute(all, values.length));
}

export class Bag {
  // Bends every piece that is added after this
  bend: Bend | null = null;
  // What the pieces that are added after this follow
  tie: Tie | null = null;
  // The first one is the puppet itself
  private bones = [new THREE.Bone()];
  private pin: THREE.Vector3 | null = null;
  private frame = new THREE.Matrix4();
  private pieces: Record<Kind, THREE.BufferGeometry[]> = { felt: [], ply: [], knit: [], hard: [], lens: [] };
  private furry: THREE.BufferGeometry[] = [];

  readonly quality: Quality;
  constructor(quality: Quality) { this.quality = quality; }

  get coarse() { return this.quality.fine < 1; }
  // How many parts a round shape is made of
  n(many: number) { return Math.max(5, Math.round(many * this.quality.fine)); }

  // Everything that is added inside goes through this place
  within(at: P3, turn: P3, size: P3 | number, add: () => void) {
    const before = this.frame.clone();
    this.frame.multiply(matrix(at, turn, size));
    add();
    this.frame = before;
  }

  // What is pinned to a point moves with it when the bag is bent, and keeps its own shape
  pinned(at: P3, add: () => void) {
    this.pin = new THREE.Vector3(...at);
    add();
    this.pin = null;
  }

  // A joint at this point of the present place
  joint(at: P3): Joint {
    const place = this.frame.clone().multiply(matrix(at, [0, 0, 0], 1));
    const bone = new THREE.Bone();
    const size = new THREE.Vector3();
    place.decompose(bone.position, bone.quaternion, size);
    if (this.pin && this.bend) {
      const moved = this.pin.clone();
      this.bend(moved);
      bone.position.add(moved.sub(this.pin));
    } else this.bend?.(bone.position);
    this.bones.push(bone);
    return { bone, rest: bone.position.clone(), turn: bone.quaternion.clone(), index: this.bones.length - 1 };
  }

  // Everything that is added inside follows this joint
  following(joint: Joint, add: () => void) {
    const before = this.tie;
    const all = [[joint, 1]] as const;
    this.tie = () => all;
    add();
    this.tie = before;
  }

  private tieUp(shape: THREE.BufferGeometry) {
    const position = shape.attributes.position!;
    const which = new Uint8Array(position.count * 4);
    const share = new Float32Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      let left = 1;
      this.tie?.(position.getX(i), position.getY(i), position.getZ(i)).forEach(([joint, much], k) => {
        which[i * 4 + k + 1] = joint.index;
        share[i * 4 + k + 1] = much;
        left -= much;
      });
      share[i * 4] = left;
    }
    shape.setAttribute('skinIndex', new THREE.BufferAttribute(which, 4));
    shape.setAttribute('skinWeight', new THREE.BufferAttribute(share, 4));
  }

  add(kind: Kind, shape: THREE.BufferGeometry, { color, fur = 0, ply = [0, 0], at = [0, 0, 0], turn = [0, 0, 0], size = 1 }: Piece = {}) {
    const many = shape.attributes.position!.count;
    if (!shape.index) shape.setIndex(Array.from({ length: many }, (_, i) => i));
    if (!shape.attributes.uv) fill(shape, 'uv', [0, 0]);
    if (color || !shape.attributes.color) fill(shape, 'color', new THREE.Color(color ?? '#ffffff').toArray());
    if (!shape.attributes.sewn) fill(shape, 'sewn', kind === 'ply' ? ply : [fur, 0]);
    shape.applyMatrix4(matrix(at, turn, size)).applyMatrix4(this.frame);
    this.tieUp(shape);
    if (this.bend) this.reshape(shape, this.bend);
    this.pieces[kind].push(shape);
    if (kind === 'felt' && (fur || shape.userData.furry)) this.furry.push(shape);
  }

  // A soft shape of felt between two corners
  clay(shape: Clay, from: P3, to: P3, { step = this.quality.step, color = '#ffffff', ...piece }: Omit<Piece, 'ply'> & { step?: number }) {
    const dye = new THREE.Color(color);
    this.add('felt', sculpt(shape, from, to, step, (_x, _y, _z, out) => { out.copy(dye); }), piece);
  }

  // A ball of felt
  ball(radius: number, piece: Omit<Piece, 'ply'>) {
    this.add('felt', new THREE.SphereGeometry(radius, this.n(32), this.n(22)), piece);
  }

  private reshape(shape: THREE.BufferGeometry, bend: Bend) {
    if (this.pin) {
      const moved = this.pin.clone();
      bend(moved);
      shape.translate(...moved.sub(this.pin).toArray());
      return;
    }
    const position = shape.attributes.position!;
    const normal = shape.attributes.normal!;
    const e = 0.004;
    const [p, m, xy, yz, zx] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const sides = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
    const [a, b, c] = sides;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      a.copy(p).x += e;
      b.copy(p).y += e;
      c.copy(p).z += e;
      bend(p);
      for (const side of sides) { bend(side); side.sub(p); }
      // How the bend turns the surface here
      m.fromBufferAttribute(normal, i);
      yz.crossVectors(b, c).multiplyScalar(m.x);
      zx.crossVectors(c, a).multiplyScalar(m.y);
      xy.crossVectors(a, b).multiplyScalar(m.z);
      m.copy(yz).add(zx).add(xy).normalize();
      position.setXYZ(i, p.x, p.y, p.z);
      normal.setXYZ(i, m.x, m.y, m.z);
    }
  }

  // The pieces as pictures. The layers of the fur are one shape that is drawn many times.
  sew(cloth: Omit<Cloth, 'pattern'>) {
    const group = new THREE.Group().add(...this.bones);
    const skeleton = new THREE.Skeleton(this.bones, this.bones.map(bone => { bone.updateMatrix(); return bone.matrix.clone().invert(); }));
    const place = (shape: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(shape, material);
      mesh.bind(skeleton, new THREE.Matrix4());
      // Three.js would count these from every point of the cloth. An arm that is held up reaches further than at rest.
      shape.computeBoundingBox();
      shape.computeBoundingSphere();
      mesh.boundingBox = shape.boundingBox;
      mesh.boundingSphere = shape.boundingSphere!.clone();
      mesh.boundingSphere.radius += REACH;
      group.add(mesh);
      return mesh;
    };
    for (const kind of ['felt', 'ply', 'knit', 'hard', 'lens'] as const) {
      if (!this.pieces[kind].length) continue;
      const mesh = place(mergeGeometries(this.pieces[kind])!, cloth[kind]);
      mesh.castShadow = mesh.receiveShadow = kind !== 'lens';
    }
    if (this.furry.length && this.quality.shells) {
      const { index, attributes } = mergeGeometries(this.furry)!;
      const layers = Object.assign(new THREE.InstancedBufferGeometry(), { index, attributes });
      layers.instanceCount = this.quality.shells;
      place(layers, cloth.fur).receiveShadow = true;
    }
    return group;
  }
}
