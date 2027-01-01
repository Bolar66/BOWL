import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { EYE } from './eyes';
import type { Bag, P3 } from './sewing';
import { mix } from './sewing';
import { cutout, loop, onHead, tube } from './shapes';

type Kind = Look['glasses'];

const SIZE = 0.158;
// The frames are in front of the eyes
const Z = EYE.z + 0.095;
const Y = EYE.y;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// A square with round corners. The higher the power, the sharper they are.
const squared = (c: number, s: number, power: number) => 1 / (Math.abs(c) ** power + Math.abs(s) ** power) ** (1 / power);

// The point of the frame in this direction. side: -1 is the left lens, and 1 the right.
function outline(kind: Kind, t: number, side: number): [number, number] {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  switch (kind) {
    case 'square': { const k = squared(c, s, 5) * SIZE; return [c * k * 0.98, s * k * 0.84]; }
    case 'cinema': { const k = squared(c, s, 5) * SIZE; return [c * k * 1.06, s * k * 0.74]; }
    case 'shades': return [c * SIZE * 1.12, s * SIZE * (s > 0 ? 0.72 : 0.98)];
    case 'aviator': return [c * SIZE * (1.08 - 0.16 * Math.max(0, -s)) - side * 0.012 * s, s * SIZE * (s > 0 ? 0.74 : 1.12)];
    case 'cat': {
      const out = Math.max(0, c * side);
      return [c * SIZE * 1.04 + side * out ** 3 * Math.max(0, s + 0.35) * 0.05, s * SIZE * 0.76 + out ** 2 * 0.075 * (s > -0.3 ? 1 : 0.6)];
    }
    case 'hearts': {
      const up = 13 * c - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [(16 * s ** 3 * SIZE) / 14, (up * SIZE) / 14 + 0.018];
    }
    case 'stars': {
      const k = Math.abs((((t / (Math.PI * 2)) * 5 + 10.25) % 1) - 0.5) * 2;
      const far = SIZE * (0.74 + 0.5 * k ** 1.3);
      return [c * far, s * far];
    }
    default: return [c * SIZE, s * SIZE];
  }
}

// The other glasses have clear lenses
const DARK: Partial<Record<Kind, string>> = { shades: '#17151d', hearts: '#D8305A', stars: '#7A4BB0', aviator: '#3B4A3E' };
const RIM: Partial<Record<Kind, number>> = { aviator: 0.012, cinema: 0.025 };

export function addGlasses(head: Bag, look: Look) {
  const { glasses: kind, glassesColor: color } = look;
  if (kind === 'none') return;
  if (kind === 'patch') { addPatch(head, color, look.hair === 'none' ? 0.012 : 0.05); return; }
  if (kind === 'goggles') { addGoggles(head, color); return; }

  for (const side of kind === 'monocle' ? [1] : [-1, 1]) {
    const points = Array.from({ length: 60 }, (_, i) => v(...outline(kind, (i / 60) * Math.PI * 2, side), 0));
    const place: { at: P3; turn: P3 } = { at: [side * 0.184, Y - 0.005, Z], turn: [0, side * 0.17, 0] };
    const lens = kind === 'cinema' ? (side < 0 ? '#D8202F' : '#1F63D8') : DARK[kind];
    head.add('hard', loop(points, RIM[kind] ?? 0.018, head.n(90), 10), { color, ...place });
    head.add(lens ? 'hard' : 'lens', new THREE.ShapeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(p.x, p.y)))), { color: lens ?? '#ffffff', ...place });
    if (kind !== 'monocle') {
      head.add('hard', tube([[side * 0.35, Y + 0.03, Z - 0.035], [side * 0.5, Y + 0.045, Z - 0.16], [side * 0.59, Y + 0.03, 0.08]], 0.014, head.n(24), 8), { color });
    }
  }
  if (kind === 'monocle') {
    // Its cord
    head.add('hard', tube([[0.335, Y - 0.03, Z - 0.03], [0.41, -0.1, Z - 0.06], [0.42, -0.3, Z - 0.1], [0.36, -0.5, Z - 0.12]], 0.008, head.n(30), 6), { color });
    return;
  }
  head.add('hard', tube([[-0.04, Y + 0.02, Z + 0.012], [0, Y + 0.042, Z + 0.026], [0.04, Y + 0.02, Z + 0.012]], 0.015, 12, 8), { color });
  if (kind === 'aviator') head.add('hard', tube([[-0.09, Y + 0.095, Z + 0.01], [0, Y + 0.1, Z + 0.026], [0.09, Y + 0.095, Z + 0.01]], 0.011, 12, 8), { color });
}

function addPatch(head: Bag, color: string, lift: number) {
  const shape = Array.from({ length: 30 }, (_, i) => {
    const t = (i / 30) * Math.PI * 2;
    return new THREE.Vector2(Math.cos(t) * (Math.sin(t) < 0 ? 0.86 : 1), Math.sin(t));
  });
  head.add('felt', cutout(shape, 0.15, 0.02), { color, at: [EYE.x, Y - 0.01, EYE.z + 0.062], turn: [-0.2, 0.3, 0], fur: 0.004 });
  const band = Array.from({ length: 40 }, (_, i) => {
    const t = (i / 40) * Math.PI * 2;
    return onHead(v(Math.sin(t), 0.37 * Math.cos(t - 0.36) + 0.12, Math.cos(t)), lift);
  });
  head.add('felt', loop(band, 0.013, head.n(110)), { color });
}

function addGoggles(head: Bag, color: string) {
  // The glass bends around the face
  const at = (x: number, y: number) => v(x, y + Y, EYE.z + 0.125 - 0.86 * x * x);
  const frame = Array.from({ length: 64 }, (_, i) => {
    const t = (i / 64) * Math.PI * 2;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const k = squared(c, s, 4);
    const x = c * k * 0.39;
    // Room for the nose
    return at(x, s * k * 0.155 + (s < 0 ? 0.045 * Math.exp(-(x ** 2) / 0.006) : 0));
  });
  head.add('hard', loop(frame, 0.034, head.n(130), 10), { color });
  const glass = new THREE.PlaneGeometry(0.78, 0.31, 24, 8);
  const position = glass.attributes.position!;
  for (let i = 0; i < position.count; i++) {
    const p = at(position.getX(i), position.getY(i));
    position.setXYZ(i, p.x, p.y, p.z + 0.012);
  }
  glass.computeVertexNormals();
  head.add('hard', glass, { color: mix(color, '#1a1024', 0.55) });
  for (const side of [-1, 1]) {
    head.add('felt', tube([[side * 0.385, Y, EYE.z - 0.05], [side * 0.53, Y + 0.02, 0.2], [side * 0.6, Y + 0.03, 0], [side * 0.5, Y + 0.03, -0.34], [0, Y + 0.03, -0.55]], 0.042, head.n(40), 8), {
      color: mix(color, '#1a1024', 0.3),
    });
  }
}
