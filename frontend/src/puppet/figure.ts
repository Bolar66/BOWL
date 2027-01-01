import type * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { TOP } from './shapes';
import type { Bend } from './sewing';

// The figure: how the head is shaped, and how tall and wide the body is

// From about -1.4 at the chin to 1.4 at the top of a high hat
const rise = (y: number) => 1.4 * Math.tanh(y / TOP / 1.4);

function square(p: THREE.Vector3) {
  const [x, y, z] = [Math.abs(p.x / 0.547), Math.abs(p.y / TOP), Math.abs(p.z / 0.48)];
  const long = Math.hypot(x, y, z);
  if (long > 0.001) p.multiplyScalar((0.93 * long) / (x ** 4 + y ** 4 + z ** 4) ** 0.25);
}

// The head is made as an oval and then bent with all that is on it, so that every hat and every hair fits every head
export const HEADS: Record<Look['head'], Bend | null> = {
  oval: null,
  round: p => { p.x *= 0.9; p.y *= 1.1; },
  tall: p => { p.x *= 0.82; p.y *= 1.3; p.z *= 0.94; },
  wide: p => { p.x *= 1.2; p.y *= 0.87; },
  square,
  pear: p => { const t = rise(p.y); p.x *= 1 - 0.25 * t; p.z *= 1 - 0.12 * t; p.y *= 1.12; },
  acorn: p => { const t = rise(p.y); p.x *= 0.98 + 0.2 * t; p.z *= 1 + 0.08 * t; p.y *= 1.1; },
  bendy: p => { const t = rise(p.y); p.x = p.x * 0.88 + 0.17 * t * Math.abs(t); p.y *= 1.2; },
};

export interface Figure {
  // Where a height of the middle-sized body is on this one, and how much wider the body is there
  y: (y: number) => number;
  wide: (y: number) => number;
  // How thick the arms and legs are
  limb: number;
}

export function figureOf({ height, width }: Look, seated: boolean): Figure {
  const h = height / 5;
  const w = width / 5;
  const legs = seated ? 0 : h * (h > 0 ? 0.38 : 0.21);
  const chest = h * (h > 0 ? 0.2 : 0.13);
  const between = (y: number, from: number, long: number) => Math.min(1, Math.max(0, (y - from) / long));
  return {
    y: y => y + legs * between(y, 0.2, 0.44) + chest * between(y, 0.64, 0.66),
    wide: y => {
      const belly = Math.exp(-(((y - 0.8) / 0.27) ** 2));
      return 1 + w * (w > 0 ? 0.1 + 0.62 * belly : 0.08 + 0.2 * belly);
    },
    limb: 1 + w * (w > 0 ? 0.32 : 0.24),
  };
}
