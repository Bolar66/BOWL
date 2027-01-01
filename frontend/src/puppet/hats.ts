import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { ball, join, roll, sculpt } from '../cards/sculpt';
import { covered } from './hair';
import { BRIM, HAT, onSheet } from './knitting';
import type { Bag, P3 } from './sewing';
import { mix } from './sewing';
import { cut, cutout, FLAT, lathe, loop, onHead, ring, skull, star, tube } from './shapes';

// The top of the head is at 0.45, and the brows end at 0.33

const CREAM = '#F6F2E4';
const GOLD = '#FFC94A';
const RED = '#D8432F';
const BLUE = '#2E63B8';
const PORCELAIN = '#FBF8EF';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function addHat(head: Bag, look: Look) {
  const { hat: kind, hair, hatColor: color } = look;
  if (kind === 'none') return;
  const n = (many: number) => head.n(many);
  const { step } = head.quality;
  // A thin brim needs small bits
  const thin = Math.min(0.024, step);
  const light = mix(color, '#ffffff', 0.42);
  const dark = mix(color, '#160c18', 0.35);
  const big = hair === 'afro';

  const beanie = () => head.within([0, 0, 0], [0, 0, 0], [1.1, 1, 0.98], () => {
    head.add('knit', onSheet(lathe([[0.5, 0.26], [0.51, 0.4], [0.46, 0.56], [0.33, 0.7], [0.16, 0.77], [0.001, 0.785]], n(72)), HAT));
    head.add('knit', onSheet(lathe([[0.49, 0.215], [0.535, 0.21], [0.56, 0.255], [0.56, 0.34], [0.535, 0.385], [0.49, 0.38]], n(72)), BRIM));
    head.ball(0.085, { color: CREAM, at: [0, 0.83, 0], fur: 0.075 });
  });

  const cap = () => {
    head.clay((x, y, z) => cut(skull(x, (y - 0.05) * 0.93, z) - 0.075, 0.225 - y, 0.03), [-0.68, 0.18, -0.62], [0.68, 0.62, 0.62], { color, fur: 0.008 });
    head.clay(
      (x, y, z) => Math.max((Math.hypot(x / 0.42, (z - 0.4) / 0.42) - 1) * 0.35, Math.abs(y - 0.265 + (z - 0.4) * 0.2 + x * x * 0.7) - 0.019),
      [-0.46, 0.03, 0.36], [0.46, 0.34, 0.86], { color: mix(color, '#1a1020', 0.18), fur: 0.006, step: thin },
    );
    head.ball(0.036, { color: light, at: [0, 0.605, 0], size: [1, 0.7, 1], fur: 0.006 });
    // The bowl of the logo in front
    const bowl = new THREE.Shape();
    bowl.absarc(0, 0, 0.1, Math.PI, Math.PI * 2, false);
    bowl.closePath();
    head.add('felt', new THREE.ExtrudeGeometry(bowl, { depth: 0.014, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), {
      color: CREAM, at: [0, 0.46, 0.475], turn: [-0.62, 0, 0],
    });
  };

  const beret = () => head.within([0.05, 0.36, -0.03], [-0.12, 0, -0.2], 1, () => {
    head.clay(
      (x, y, z) => join(Math.hypot(Math.max(0, Math.hypot(x, z) - 0.47), y - 0.07) - 0.095, Math.hypot(Math.hypot(x, z) - 0.42, y + 0.045) - 0.045, 0.05),
      [-0.62, -0.12, -0.62], [0.62, 0.2, 0.62], { color, fur: 0.013 },
    );
    head.add('felt', tube([[0, 0.15, 0], [0.01, 0.22, 0.01], [0.035, 0.265, 0.01]], 0.022, 10, 8), { color, fur: 0.008 });
  });

  // The bowl of the app, upside down
  const bowl = () => head.within([0, 0.19, 0], [0, 0, 0], [1.13, 1, 1.05], () => {
    head.add('hard', lathe([
      [0.001, 0.4], [0.3, 0.36], [0.5, 0.18], [0.545, 0], [0.572, -0.005], [0.57, 0.04], [0.5, 0.24], [0.36, 0.39], [0.2, 0.45], [0.19, 0.53],
      [0.165, 0.53], [0.15, 0.48], [0.001, 0.47],
    ], n(80)), { color: PORCELAIN });
    for (const [radius, y, thick] of [[0.565, 0.012, 0.02], [0.541, 0.13, 0.008], [0.193, 0.52, 0.012]] as const) {
      head.add('hard', ring(radius, thick, 10, n(80)), { color, at: [0, y, 0], turn: FLAT });
    }
  });

  const party = () => head.within([0.03, 0.4, 0.02], [0.03, 0, -0.16], 1, () => {
    head.add('felt', new THREE.ConeGeometry(0.215, 0.5, n(48), 6), { color, at: [0, 0.23, 0], fur: 0.006 });
    for (const [y, radius] of [[0.09, 0.166], [0.23, 0.107], [0.35, 0.056]] as const) {
      head.add('felt', ring(radius, 0.014, 8, n(48)), { color: CREAM, at: [0, y, 0], turn: FLAT, fur: 0.008 });
    }
    head.ball(0.05, { color: CREAM, at: [0, 0.49, 0], fur: 0.055 });
  });

  // The band of the headphones and of the ears of the rabbit
  const over = (reach: number, forward: number, lift: number) => Array.from({ length: 13 }, (_, i) => {
    const angle = -reach + (i / 12) * reach * 2;
    return onHead(v(Math.sin(angle), Math.cos(angle), forward), lift);
  });
  const headphones = () => {
    head.add('hard', tube(over(1.52, 0, big ? 0.12 : 0.055), 0.026, n(60), 10), { color: CREAM });
    for (const side of [-1, 1]) {
      head.ball(0.15, { color: '#2A2530', at: [side * 0.585, -0.01, 0], size: [0.42, 1, 1], fur: 0.014 });
      head.add('hard', lathe([[0.001, 0.06], [0.09, 0.055], [0.125, 0.03], [0.13, -0.02]], n(40)), {
        color, at: [side * 0.635, -0.01, 0], turn: [0, 0, -side * Math.PI / 2],
      });
    }
  };

  const topHat = () => head.within([0, 0.32, 0], [0, 0, 0], [1.08, 1, 0.98], () => {
    head.add('felt', lathe([
      [0.35, 0.02], [0.36, -0.02], [0.6, -0.02], [0.63, 0.005], [0.6, 0.025], [0.4, 0.03], [0.385, 0.32], [0.425, 0.6], [0.4, 0.62], [0.001, 0.62],
    ], n(72), 8), { color, fur: 0.006 });
    head.add('felt', lathe([[0.402, 0.035], [0.418, 0.05], [0.404, 0.17], [0.38, 0.18]], n(72)), { color: light });
  });

  const cowboy = () => {
    head.clay(
      (x, y, z) => Math.max(
        (Math.hypot(x / 0.78, z / 0.66) - 1) * 0.5,
        (Math.abs(y - 0.31 - 0.42 * Math.max(0, Math.abs(x) - 0.28) ** 1.6 + 0.12 * z * z) - 0.018) * 0.8,
      ),
      [-0.84, 0.18, -0.72], [0.84, 0.64, 0.72], { color, fur: 0.006, step: thin },
    );
    head.clay(
      (x, y, z) => cut(cut((Math.hypot(x / 0.46, (y - 0.3) / 0.44, z / 0.43) - 1) * 0.4, 0.3 - y, 0.02), 0.13 - Math.hypot(x, y - 0.8), 0.08),
      [-0.52, 0.27, -0.5], [0.52, 0.8, 0.5], { color, fur: 0.006 },
    );
    head.add('felt', ring(0.445, 0.026, 10, n(64)), { color: dark, at: [0, 0.35, 0], turn: FLAT, size: [1.02, 0.96, 1] });
    head.add('hard', cutout(star, 0.06, 0.012), { color: GOLD, at: [0, 0.36, 0.45] });
  };

  const crown = () => head.within([0, 0.42, 0], [0.02, 0, -0.03], [1.06, 1, 0.98], () => {
    const points = 8;
    const wall = new THREE.CylinderGeometry(0.37, 0.345, 0.17, points * 8, 1, true);
    for (let i = 0; i <= points * 8; i++) {
      const k = (i % 8) / 4;
      wall.attributes.position!.setY(i, 0.085 + 0.15 * (k < 1 ? 1 - k : k - 1));
    }
    wall.computeVertexNormals();
    head.add('hard', wall, { color });
    head.add('hard', ring(0.343, 0.024, 10, n(64)), { color: mix(color, '#ffffff', 0.25), at: [0, -0.075, 0], turn: FLAT });
    head.add('hard', ring(0.3532, 0.01, 10, n(64)), { color: dark, at: [0, 0.01, 0], turn: FLAT });
    for (let i = 0; i < points; i++) {
      const angle = (i / points) * Math.PI * 2;
      const at = (far: number, y: number): P3 => [Math.sin(angle) * far, y, Math.cos(angle) * far];
      head.add('hard', new THREE.SphereGeometry(0.03, n(18), n(12)), { color: CREAM, at: at(0.372, 0.245) });
      head.add('hard', new THREE.SphereGeometry(0.028, n(18), n(12)), { color: i % 2 ? BLUE : RED, at: at(0.36, -0.034) });
    }
  });

  const chef = () => {
    head.clay((x, y, z) => {
      let far = (Math.hypot(x / 0.4, (y - 0.62) / 0.24, z / 0.4) - 1) * 0.22;
      for (let i = 0; i < 7; i++) {
        const angle = (i / 7) * Math.PI * 2 + 0.2;
        far = join(far, ball(x, y, z, [Math.sin(angle) * 0.33, 0.68 + (i % 3) * 0.025, Math.cos(angle) * 0.33], 0.165), 0.05);
      }
      return far;
    }, [-0.62, 0.36, -0.62], [0.62, 0.95, 0.62], { color: PORCELAIN, fur: 0.006, step: step * 1.2 });
    head.add('ply', lathe([[0.42, 0.27], [0.445, 0.27], [0.45, 0.4], [0.44, 0.54], [0.38, 0.55]], n(72)), { color: '#F3EEDD', ply: [44, 0], size: [1.04, 1, 0.98] });
    head.add('felt', lathe([[0.44, 0.28], [0.462, 0.285], [0.463, 0.345], [0.44, 0.35]], n(72)), { color, size: [1.04, 1, 0.98] });
  };

  const wizard = () => {
    // The tip hangs to one side
    const lean = (p: THREE.Vector3) => { const k = Math.max(0, p.y - 0.35) ** 2; p.x += k * 0.42; p.z -= k * 0.12; return p; };
    const cone = new THREE.ConeGeometry(0.455, 0.95, n(56), 24, true);
    const position = cone.attributes.position!;
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      p.y += 0.775;
      const wave = p.y > 0.36 ? 1 + 0.05 * Math.sin((p.y - 0.3) * 22) : 1;
      p.x *= wave;
      p.z *= wave;
      lean(p);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    cone.computeVertexNormals();
    head.add('felt', cone, { color, fur: 0.008 });
    head.clay(
      (x, y, z) => Math.max((Math.hypot(x, z / 0.94) - 0.7) * 0.9, (Math.abs(y - 0.3 - 0.03 * Math.sin(Math.atan2(x, z) * 3)) - 0.017) * 0.85),
      [-0.76, 0.22, -0.72], [0.76, 0.38, 0.72], { color, fur: 0.008, step: thin },
    );
    head.add('felt', lathe([[0.45, 0.32], [0.47, 0.33], [0.445, 0.41], [0.42, 0.41]], n(64)), { color: dark });
    for (const [angle, y, size] of [[-0.35, 0.56, 0.062], [0.4, 0.7, 0.05], [-0.1, 0.88, 0.04], [1.3, 0.55, 0.05], [-1.3, 0.72, 0.05], [2.6, 0.6, 0.06]] as const) {
      const far = 0.455 * (1 - (y - 0.3) / 0.95) + 0.012;
      const at = lean(v(Math.sin(angle) * far, y, Math.cos(angle) * far));
      head.add('felt', cutout(star, size, 0.012), { color: '#FFD15C', at: [at.x, at.y, at.z], turn: [-0.42 * Math.cos(angle), angle, 0] });
    }
  };

  const propeller = () => {
    const sectors = [new THREE.Color(color), new THREE.Color(CREAM)] as const;
    head.add('felt', sculpt(
      (x, y, z) => cut(skull(x, (y - 0.03) * 0.94, z) - 0.06, 0.25 - y, 0.03), [-0.66, 0.2, -0.6], [0.66, 0.6, 0.6], step,
      (x, _y, z, out) => { out.copy(sectors[Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * 6 + 0.5) % 2 ? 1 : 0]); },
    ), { fur: 0.008 });
    head.clay(
      (x, y, z) => Math.max((Math.hypot(x / 0.4, (z - 0.4) / 0.36) - 1) * 0.35, Math.abs(y - 0.275 + (z - 0.4) * 0.15 + x * x * 0.7) - 0.018),
      [-0.44, 0.05, 0.36], [0.44, 0.34, 0.8], { color: dark, fur: 0.006, step: thin },
    );
    head.add('hard', new THREE.CylinderGeometry(0.014, 0.018, 0.14, 12), { color: '#F3EEDD', at: [0, 0.61, 0] });
    for (const side of [-1, 1]) {
      head.add('hard', new THREE.SphereGeometry(0.13, n(28), n(14)), {
        color: side > 0 ? RED : BLUE, at: [side * 0.13, 0.685, side * 0.03], size: [1, 0.12, 0.38], turn: [side * 0.45, -0.25, 0],
      });
    }
    head.add('hard', new THREE.SphereGeometry(0.034, 16, 12), { color: GOLD, at: [0, 0.69, 0] });
  };

  const bunny = () => {
    const lift = big ? 0.14 : 0.055;
    head.add('felt', tube(over(1.4, 0.05, lift), 0.024, n(60), 10), { color, fur: 0.012 });
    for (const side of [-1, 1]) head.within([side * 0.2, 0.365 + lift, 0.02], [0, 0, -side * 0.16], 1, () => {
      // One ear hangs
      const fold = side > 0 ? 0.13 : 0;
      head.clay((x, y, z) => join(
        roll(x, y, z * 1.7, [0, 0.02, 0], [0, 0.3, 0], 0.075, 0.1),
        roll(x, y, z * 1.7, [0, 0.3, 0], [fold, 0.52 - fold * 0.7, fold * 0.9], 0.1, 0.05), 0.03,
      ) * 0.75, [-0.2, -0.08, -0.12], [0.32, 0.62, 0.26], { color, fur: 0.016 });
      head.ball(0.06, { color: '#F7A7B4', at: [0, 0.2, 0.04], size: [0.85, 2.5, 0.42] });
    });
  };

  const bow = () => {
    const { x: atX, y: atY, z: atZ } = onHead(v(0.78, 0.62, 0.42), big ? 0.2 : 0.085);
    head.within([atX, atY, atZ], [-0.25, 0.25, -0.5], 1.15, () => {
      for (const side of [-1, 1]) {
        head.clay((x, y, z) => cut(
          join(roll(x, y, z, [side * 0.03, 0, 0], [side * 0.17, 0.02, 0], 0.035, 0.1), ball(x, y, z, [side * 0.2, 0, 0], 0.085), 0.05),
          0.045 - Math.hypot((x - side * 0.17) / 1.5, y - 0.01) - Math.max(0, 0.03 - z), 0.02,
        ), [-0.32, -0.16, -0.13], [0.32, 0.16, 0.13], { color, fur: 0.008 });
        head.add('felt', tube([[side * 0.02, -0.02, 0], [side * 0.07, -0.13, 0.03], [side * 0.12, -0.2, 0.02]], 0.03, 12, 8), { color, size: [1, 1, 0.6], fur: 0.006 });
      }
      head.ball(0.055, { color: light, at: [0, 0, 0.02], size: [0.9, 1.1, 1], fur: 0.008 });
    });
  };

  const flowers = () => {
    const wreath = (angle: number) => onHead(v(Math.sin(angle) * 1.1, 0.92 - 0.16 * Math.cos(angle), Math.cos(angle)), big ? 0.17 : 0.055);
    head.add('ply', loop(Array.from({ length: 24 }, (_, i) => wreath((i / 24) * Math.PI * 2)), 0.026, n(110)), { color: '#3F7A4A', ply: [60, 2] });
    for (let i = 0; i < 13; i++) {
      const at = wreath((i / 13) * Math.PI * 2);
      const outwards = new THREE.Object3D();
      outwards.position.copy(at);
      outwards.lookAt(at.clone().multiplyScalar(2));
      const { x, y, z } = outwards.rotation;
      at.add(at.clone().normalize().multiplyScalar(0.02));
      head.within([at.x, at.y, at.z], [x, y, z], i % 2 ? 0.75 : 1, () => {
        const petal = (radius: number, c: string, place: P3, flat: number) =>
          head.add('felt', new THREE.SphereGeometry(radius, n(14), n(10)), { color: c, at: place, size: [1, 1, flat] });
        for (let k = 0; k < 5; k++) {
          const angle = (k / 5) * Math.PI * 2 + i;
          petal(0.042, [color, CREAM, light][i % 3]!, [Math.cos(angle) * 0.052, Math.sin(angle) * 0.052, 0.012], 0.45);
        }
        petal(0.027, i % 3 === 1 ? '#F2A33A' : '#FFD15C', [0, 0, 0.03], 0.8);
      });
    }
  };

  const draw: Record<Exclude<Look['hat'], 'none'>, () => void> = {
    beanie, cap, beret, bowl, party, headphones, top: topHat, cowboy, crown, chef, wizard, propeller, bunny, bow, flowers,
  };
  const under = covered(look);
  // Thick hair lifts the hat
  const size = !under ? 1 : big || hair === 'spikes' ? 1.12 : hair === 'dreads' ? 1.06 : 1;
  head.within([0, under ? 0.03 : 0, 0], under || kind === 'party' ? [-0.07, 0, 0.05] : [0, 0, 0], size, draw[kind]);
}
