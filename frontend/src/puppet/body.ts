import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { ball, join, roll } from '../cards/sculpt';
import type { Figure } from './figure';
import { edgesOf, onSheet, SHIRT, SLEEVE } from './knitting';
import type { Bag, Joint, P3, Tie } from './sewing';
import { mix } from './sewing';
import { ease, FLAT, lathe, ring, tube } from './shapes';

// The shirt with the arms. Heights are those of the middle-sized body, and the figure tells where they are on this one.

export type Pose = 'wave' | 'rest' | 'cards';

const CREAM = '#F6F2E4';
const GOLD = '#FFC94A';
const PROFILE = [[0.27, 0.6], [0.31, 0.66], [0.32, 0.8], [0.29, 0.98], [0.245, 1.13], [0.17, 1.27], [0.13, 1.32]] as const;
const ARMS: Record<'low' | 'wave' | 'hold', P3[]> = {
  low: [[0.13, 1.14, 0], [0.42, 0.98, 0.03], [0.47, 0.76, 0.12], [0.4, 0.6, 0.24]],
  wave: [[0.13, 1.14, 0], [0.42, 1.03, 0.05], [0.58, 1.14, 0.15], [0.65, 1.37, 0.19]],
  hold: [[0.13, 1.13, 0.02], [0.46, 0.96, 0.1], [0.5, 0.86, 0.34], [0.33, 0.9, 0.56]],
};

// The right arm and the left arm
export interface ArmJoints { shoulder: Joint; elbow: Joint; hand: Joint; side: number }

// An arm bends at the middle and at the hand
function armOf(body: Bag, points: P3[], side: number): { joints: ArmJoints; tie: Tie } {
  const line = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const many = 30;
  const along = line.getSpacedPoints(many);
  const joint = (k: number) => body.joint(along[Math.round(k * many)]!.toArray());
  const [shoulder, elbow, hand] = [joint(0), joint(0.5), joint(1)];
  const tie: Tie = (x, y, z) => {
    let nearest = 0;
    let least = Infinity;
    along.forEach((p, i) => { const far = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2; if (far < least) { least = far; nearest = i; } });
    const [low, end] = [ease(nearest / many, 0.32, 0.68), ease(nearest / many, 0.9, 1)];
    return [[shoulder, 1 - low], [elbow, low - end], [hand, end]];
  };
  return { joints: { shoulder, elbow, hand, side }, tie };
}

// ear: how far from the middle the ears are
export function addShirt(body: Bag, look: Look, figure: Figure, pose: Pose, ear: number): ArmJoints[] {
  const { shirt, shirtColor, shirtColor2 } = look;
  const { y: Y, wide, limb } = figure;
  const torso = PROFILE.map(([r, y]): [number, number] => [r * (y > 1.2 ? 1 : wide(y)), Y(y)]);
  // How far the shirt is from the middle at this height
  const belly = (y: number) => {
    const at = Y(y);
    for (let i = 1; i < torso.length; i++) {
      const [[r0, y0], [r1, y1]] = [torso[i - 1]!, torso[i]!];
      if (at <= y1) return r0 + ((r1 - r0) * Math.max(0, at - y0)) / (y1 - y0);
    }
    return 0.155;
  };
  const onShirt = (angle: number, y: number, lift = 0): P3 => {
    const far = belly(y) + lift;
    return [Math.sin(angle) * far, Y(y), Math.cos(angle) * far];
  };

  const { collar, cuff } = edgesOf(look);
  body.add('knit', onSheet(lathe(torso, body.n(72)), SHIRT));
  // Not higher, or it would be seen in an open mouth
  for (const y of [1.25, 1.295]) body.add('ply', ring(0.166, 0.036, 12, body.n(56)), { color: collar, ply: [1, 34], at: [0, Y(y), 0], turn: FLAT });

  if (shirt === 'dungarees') for (const side of [-1, 1]) {
    body.add('hard', new THREE.SphereGeometry(0.036, 18, 12), { color: GOLD, at: onShirt(side * 0.6, 1.085), size: [1, 1, 0.45], turn: [-0.25, side * 0.5, 0] });
  }

  if (shirt === 'suit') {
    body.within([0, Y(1.225), belly(1.2) + 0.035], [-0.35, 0, 0], 1, () => {
      for (const side of [-1, 1]) {
        body.clay(
          (x, y, z) => roll(x, y / (0.7 + Math.abs(x) * 5), z, [side * 0.02, 0, 0], [side * 0.12, 0, -0.01], 0.022, 0.034) * 0.8,
          [-0.2, -0.12, -0.07], [0.2, 0.12, 0.07], { color: shirtColor2, fur: 0.005, step: 0.014 },
        );
      }
      body.ball(0.032, { color: mix(shirtColor2, '#ffffff', 0.2), at: [0, 0, 0.012], size: [0.9, 1.1, 0.8], fur: 0.004 });
    });
    for (const y of [0.86, 0.76]) body.add('hard', new THREE.SphereGeometry(0.024, 16, 10), { color: GOLD, at: onShirt(0, y, 0.004), size: [1, 1, 0.5] });
  }

  if (shirt === 'hoodie') {
    // The hood lies on the shoulders behind the neck
    body.within([0, Y(1.27), 0], [-0.32, 0, 0], 1, () => {
      body.add('ply', ring(0.235, 0.075, body.n(16), body.n(60)), { color: shirtColor, ply: [0, 60], at: [0, 0, -0.035], turn: FLAT, size: [1.05, 1.05, 0.85] });
      body.add('ply', ring(0.18, 0.05, body.n(14), body.n(50)), { color: shirtColor2, ply: [0, 46], at: [0, 0.036, -0.03], turn: FLAT });
    });
    for (const side of [-1, 1]) {
      const top = onShirt(side * 0.3, 1.17, 0.045);
      const end = onShirt(side * 0.26, 0.98, 0.025);
      const middle: P3 = [(top[0] + end[0]) / 2, (top[1] + end[1]) / 2, (top[2] + end[2]) / 2 + 0.012];
      body.add('ply', tube([top, middle, end], 0.012, 14, 6), { color: CREAM, ply: [12, 1] });
      body.add('hard', new THREE.SphereGeometry(0.019, 12, 8), { color: GOLD, at: end });
    }
    // The pocket on the belly
    const pocket = new THREE.PlaneGeometry(1, 1, body.n(24), body.n(10));
    const position = pocket.attributes.position!;
    for (let i = 0; i < position.count; i++) {
      const [across, up] = [position.getX(i), position.getY(i) + 0.5];
      const angle = across * (1.5 - ease(up, 0.25, 1) * 0.6);
      position.setXYZ(i, ...onShirt(angle, 0.7 + up * 0.19, 0.022 * (1 - (2 * across) ** 8) + 0.012));
    }
    pocket.computeVertexNormals();
    body.add('ply', pocket, { color: mix(shirtColor, '#1a1020', 0.12), ply: [0, 14] });
  }

  // The arms start further out on a wide body, and the hand that waves stays clear of a wide head
  const out = belly(1) - 0.285;
  const clear = Math.max(0, ear - 0.56);
  const forward = pose === 'cards' ? Math.max(0, belly(0.9) - 0.31) * 0.8 : 0;
  const thick = Math.min(1.25, limb);
  return [1, -1].map(side => {
    const waves = pose === 'wave' && side > 0;
    const points = ARMS[pose === 'cards' ? 'hold' : waves ? 'wave' : 'low'].map(([x, y, z], i): P3 => [
      side * (x + out * (i ? 1 : 0.55) + (waves && i > 1 ? clear : 0)), Y(y), z + (i > 1 ? forward : 0),
    ]);
    const { joints, tie } = armOf(body, points, side);
    body.tie = tie;
    body.add('knit', onSheet(tube(points, 0.075 * thick, body.n(40), body.n(22)), SLEEVE, true));
    addHand(body, points, look.skin, cuff, thick);
    body.tie = null;
    return joints;
  });
}

function addHand(body: Bag, arm: P3[], skin: string, cuff: string, thick: number) {
  const end = arm.at(-1)!;
  const along = new THREE.Vector3(...end).sub(new THREE.Vector3(...arm.at(-2)!)).normalize();
  const { x: tx, y: ty, z: tz } = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along));
  const thumb = -Math.sign(end[0]);
  body.within(end, [tx, ty, tz], thick, () => {
    body.add('ply', ring(0.066, 0.024, 8, body.n(28)), { color: cuff, ply: [1, 14], turn: FLAT });
    body.clay((x, y, z) => {
      let far = ball(x, y, z, [0, 0.055, 0], 0.082, 1.05);
      for (const angle of [-0.5, 0, 0.5]) {
        far = join(far, roll(x, y, z, [Math.sin(angle) * 0.05, 0.08, 0], [Math.sin(angle) * 0.14, 0.05 + Math.cos(angle) * 0.14, 0.01], 0.042, 0.037), 0.028);
      }
      return join(far, roll(x, y, z, [thumb * 0.05, 0.03, 0.01], [thumb * 0.13, 0.075, 0.03], 0.038, 0.034), 0.03);
    }, [-0.22, -0.06, -0.13], [0.22, 0.27, 0.13], { color: skin, fur: 0.011, step: body.quality.step * 0.85 });
  });
}
