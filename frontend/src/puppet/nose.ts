import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { ball, join, roll } from '../cards/sculpt';
import type { Bag } from './sewing';
import { mix } from './sewing';
import { cutout, front, heart, tube } from './shapes';

const Y = -0.015;
const Z = front(0, Y);

// A triangle with round corners
const TRIANGLE = [0, 1, 2].flatMap(i => [-0.13, 0.13].map(d => {
  const angle = Math.PI + (i * Math.PI * 2) / 3 + d;
  return new THREE.Vector2(Math.sin(angle), Math.cos(angle));
}));

export function addNose(head: Bag, { nose, skin }: Look) {
  const rosy = mix(skin, '#F0445C', 0.55);
  const draw: Record<Look['nose'], () => void> = {
    none: () => {},
    pom: () => head.ball(0.076, { color: rosy, at: [0, Y, Z + 0.05], size: [1.05, 1, 1], fur: 0.026 }),
    clown: () => head.ball(0.118, { color: '#E2342B', at: [0, -0.02, Z + 0.075], fur: 0.02 }),
    small: () => head.ball(0.046, { color: mix(skin, '#F0445C', 0.3), at: [0, -0.01, Z + 0.02], size: [1.1, 0.9, 1], fur: 0.01 }),
    wide: () => head.ball(0.085, { color: rosy, at: [0, -0.022, Z + 0.03], size: [1.7, 0.85, 0.85], fur: 0.02 }),
    bead: () => head.add('hard', new THREE.SphereGeometry(0.052, head.n(28), head.n(20)), { color: '#E2402F', at: [0, -0.01, Z + 0.035] }),
    long: () => head.clay(
      (x, y, z) => join(roll(x, y, z, [0, 0.03, -0.05], [0, -0.05, 0.2], 0.052, 0.066), ball(x, y, z, [0, -0.052, 0.205], 0.072), 0.04),
      [-0.12, -0.17, -0.13], [0.12, 0.13, 0.32], { color: rosy, at: [0, 0, Z], fur: 0.014 },
    ),
    carrot: () => {
      head.add('felt', new THREE.ConeGeometry(0.066, 0.4, head.n(28), 10), {
        color: '#F08A24', at: [0, -0.02, Z + 0.17], turn: [Math.PI / 2 + 0.06, 0, 0], fur: 0.004,
      });
      for (const [z, radius] of [[0.05, 0.058], [0.13, 0.044], [0.22, 0.028]] as const) {
        head.add('felt', new THREE.TorusGeometry(radius, 0.005, 6, head.n(24)), { color: '#B85A12', at: [0, -0.012 - z * 0.06, Z + z], turn: [0.06, 0, 0] });
      }
    },
    snout: () => {
      head.clay(
        (x, y, z) => Math.hypot(Math.max(0, Math.hypot(x / 1.28, y) - 0.052), Math.max(0, Math.abs(z) - 0.05)) - 0.028,
        [-0.15, -0.1, -0.1], [0.15, 0.1, 0.1], { color: mix(rosy, '#F7A7B4', 0.4), at: [0, -0.02, Z + 0.05], fur: 0.008, step: 0.013 },
      );
      for (const side of [-1, 1]) head.ball(0.018, { color: '#8C2A44', at: [side * 0.036, -0.02, Z + 0.125], size: [0.75, 1.3, 0.5] });
    },
    triangle: () => head.add('felt', cutout(TRIANGLE, 0.082, 0.04), { color: rosy, at: [0, -0.012, Z + 0.008], fur: 0.004 }),
    whiskers: () => head.add('felt', cutout(TRIANGLE, 0.056, 0.04), { color: '#E8788C', at: [0, -0.012, Z + 0.008], fur: 0.004 }),
    heart: () => head.add('felt', cutout(heart, 0.074, 0.045), { color: '#E2342B', at: [0, Y, Z + 0.008], fur: 0.004 }),
  };
  head.pinned([0, Y, Z], draw[nose]);

  if (nose === 'whiskers') for (const side of [-1, 1]) for (const k of [-1, 0, 1]) {
    const y = -0.06 + k * 0.03;
    head.add('ply', tube([
      [side * 0.2, y, front(0.2, y) + 0.004],
      [side * 0.36, y + k * 0.035, front(0.33, y) + 0.08],
      [side * 0.56, y + k * 0.075 - 0.012, 0.34],
    ], 0.0065, 14, 5), { color: '#2A2024', ply: [14, 1] });
  }
}
