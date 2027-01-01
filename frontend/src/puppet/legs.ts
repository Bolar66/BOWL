import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { ball, join } from '../cards/sculpt';
import type { Figure } from './figure';
import { onSheet, SOCK } from './knitting';
import type { Bag, P3 } from './sewing';
import { mix } from './sewing';
import { cut, cutout, FLAT, lathe, ring, tube } from './shapes';

// Trousers and skirts of corduroy, and the shoes. The heights are those of the middle-sized body.

const CREAM = '#F6F2E4';
const RIBS: [number, number] = [0, 13];

// Somebody who sits behind a table has only the top of the trousers. It is seen when they jump.
export function addLap(body: Bag, { trouserColor: color }: Look, { y: Y, wide }: Figure) {
  const hip = wide(0.66);
  body.add('ply', lathe([[0.26 * hip, Y(0.1)], [0.29 * hip, Y(0.3)], [0.285 * hip, Y(0.62)], [0.2, Y(0.7)]], body.n(44)), { color, ply: [32, 0] });
}

export function addLegs(body: Bag, look: Look, figure: Figure) {
  const { trousers: kind, trouserColor: color } = look;
  const { y: Y, wide, limb } = figure;
  const n = (many: number) => body.n(many);
  const light = mix(color, '#ffffff', 0.12);
  const hip = wide(0.66);

  body.add('ply', new THREE.SphereGeometry(0.285, n(44), n(24)), { color, ply: [32, 0], at: [0, Y(0.635), 0], size: [hip, 0.48, 0.92 * hip] });
  if (kind === 'skirt') {
    const profile = [[0.3, 0.5], [0.415, 0.35], [0.435, 0.35], [0.36, 0.52], [0.3, 0.68], [0.2, 0.7]] as const;
    body.add('ply', lathe(profile.map(([r, y]) => [r * hip, Y(y)]), n(72)), { color, ply: [18, 0] });
  }
  if (kind === 'tutu') addTutu(body, color, Y, hip);

  for (const side of [-1, 1]) {
    const x = side * 0.148 * (1 + (limb - 1) * 0.9);
    const leg = (from: number, to: number, radius: number) =>
      tube([[x, Y(from), 0], [x * 1.02, Y((from + to) / 2), 0.012], [x * 1.02, Y(to), 0.005]], radius * limb, n(30), n(24));
    const turned = (profile: [number, number][]) => body.add('ply', lathe(profile.map(([r, y]) => [r * limb, Y(y)]), n(30)), {
      color, ply: [13, 0], at: [x * 1.01, 0, 0.004],
    });
    const hem = (y: number, radius: number) => body.add('ply', ring(radius * limb, 0.021, 8, n(32)), {
      color: light, ply: [1, 16], at: [x * 1.02, Y(y), 0.006], turn: FLAT,
    });
    const bare = () => {
      body.add('felt', leg(0.5, 0.2, 0.06), { color: look.skin, fur: 0.01 });
      body.add('knit', onSheet(leg(0.25, 0.09, 0.07), SOCK, true));
    };

    const draw: Record<Look['trousers'], () => void> = {
      long: () => { body.add('ply', leg(0.64, 0.13, 0.1), { color, ply: RIBS }); hem(0.125, 0.094); },
      striped: () => {
        body.add('ply', leg(0.64, 0.13, 0.098), { color: CREAM, ply: RIBS });
        for (let i = 0; i < 5; i++) {
          const top = Y(0.625 - i * 0.107);
          const low = Y(Math.max(0.13, 0.572 - i * 0.107));
          body.add('ply', new THREE.CylinderGeometry(0.1015 * limb, 0.1015 * limb, top - low, n(28), 1, true), {
            color, ply: [13, 0], at: [x * 1.015, (top + low) / 2, 0.007],
          });
        }
        hem(0.125, 0.094);
      },
      patches: () => {
        draw.long();
        body.within([x * 1.02 + side * 0.012, Y(side > 0 ? 0.36 : 0.45), 0.1 * limb + 0.012], [0, 0, side * 0.14], 1, () => addPatch(body, side > 0 ? look.shirtColor : look.shirtColor2));
      },
      shorts: () => { body.add('ply', leg(0.64, 0.36, 0.118), { color, ply: RIBS }); hem(0.36, 0.112); bare(); },
      flares: () => {
        turned([[0.09, 0.09], [0.172, 0.085], [0.17, 0.1], [0.115, 0.32], [0.1, 0.46], [0.108, 0.66]]);
        body.add('ply', ring(0.166 * limb, 0.014, 8, n(40)), { color: light, ply: [1, 24], at: [x * 1.01, Y(0.092), 0.004], turn: FLAT });
      },
      baggy: () => {
        turned([[0.07, 0.13], [0.105, 0.17], [0.142, 0.24], [0.146, 0.36], [0.13, 0.5], [0.12, 0.66]]);
        for (const y of [0.115, 0.145]) hem(y, 0.08);
      },
      skirt: bare,
      tutu: bare,
    };
    draw[kind]();
    body.within([x * 1.07, 0, 0], [0, side * 0.25, 0], 1 + (limb - 1) * 0.35, () => addShoe(body, look));
  }
}

// Three layers of net, and each has two sides
function addTutu(body: Bag, color: string, Y: Figure['y'], hip: number) {
  for (const [i, [y, far]] of ([[0.6, 0.54], [0.55, 0.5], [0.5, 0.44]] as const).entries()) for (const below of [false, true]) {
    const net = new THREE.RingGeometry(0.2 * hip, far * (0.4 + 0.6 * hip), body.n(150), 6);
    const position = net.attributes.position!;
    for (let k = 0; k < position.count; k++) {
      const [x, z] = [position.getX(k), position.getY(k)];
      const out = Math.max(0, Math.hypot(x, z) - 0.26 * hip);
      const fold = 0.22 * Math.sin(Math.atan2(x, z) * 17 + i * 2);
      position.setXYZ(k, x, Y(y) + 0.02 - out * out * 1.1 + out * fold - (below ? 0.006 : 0), z);
    }
    if (!below) {
      const corners = net.index!;
      for (let k = 0; k < corners.count; k += 3) {
        const first = corners.getX(k);
        corners.setX(k, corners.getX(k + 1));
        corners.setX(k + 1, first);
      }
    }
    net.computeVertexNormals();
    body.add('felt', net, { color: mix(color, '#ffffff', i % 2 ? 0.45 : 0.15) });
  }
}

// A square of felt with three stitches on each side
function addPatch(body: Bag, color: string) {
  const half = 0.062;
  body.add('felt', cutout([[-1, -1], [1, -0.9], [0.95, 1], [-0.95, 0.95]].map(([x, y]) => new THREE.Vector2(x, y)), half, 0.008), { color });
  for (let i = 0; i < 12; i++) {
    const k = ((i % 4) - 1.5) * 0.034;
    // On the top, on the right side and below
    const [x, y, dx, dy]: [number, number, number, number] = i < 4 ? [k, half, 0, 0.014] : i < 8 ? [half, k, 0.014, 0] : [k, -half, 0, 0.014];
    const stitch: P3[] = [[x - dx, y - dy, 0.012], [x, y, 0.02], [x + dx, y + dy, 0.012]];
    body.add('ply', tube(stitch, 0.005, 6, 5), { color: CREAM, ply: [2, 1] });
  }
}

function addShoe(body: Bag, { shoeColor, shirtColor2 }: Look) {
  body.clay(
    (x, y, z) => cut(join(ball(x, y, z, [0, 0.075, 0.1], 0.135, 0.72), ball(x, y, z, [0, 0.085, -0.02], 0.108, 0.9), 0.06), 0.035 - y, 0.01),
    [-0.2, 0, -0.18], [0.2, 0.22, 0.28], { color: shoeColor, fur: 0.008 },
  );
  body.clay(
    (x, y, z) => Math.max(Math.min(Math.hypot(x, (z - 0.1) / 1.02) - 0.145, Math.hypot(x, z + 0.02) - 0.122), Math.abs(y - 0.02) - 0.02),
    [-0.2, -0.02, -0.2], [0.2, 0.06, 0.3], { color: mix(shoeColor, '#2b1a14', 0.55), step: 0.022 },
  );
  for (const z of [0.09, 0.135]) {
    const low = 0.155 - (z - 0.09) * 0.5;
    body.add('ply', tube([[-0.05, low, z], [0, low + 0.023, z + 0.006], [0.05, low, z]], 0.01, 8, 6), { color: shirtColor2, ply: [6, 1] });
  }
}
