import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import type { Bag, Joint, P3 } from './sewing';
import { mix } from './sewing';
import { cutout, ease, FLAT, front, heart, star, tube } from './shapes';

// The eyes and the eyebrows

// The place of the right eye
export const EYE = { x: 0.172, y: 0.115, z: front(0.172, 0.115) };
const CREAM = '#F6F2E4';
const WHITE = '#FFFFFF';

// A button with a raised edge
const BUTTON = [[0.0005, 0.012], [0.05, 0.012], [0.057, 0.024], [0.068, 0.027], [0.077, 0.02], [0.079, 0]] as const;

// The pupil looks around in the eye, and the lids close over it. Some eyes have only one of these, or neither.
export interface EyeJoints { pupil: Joint | null; lids: Lids | null }

// An upper and a lower lid: two halves of a ball that turn around the eye, like the lids of a real puppet
export class Lids {
  // How much of the eye is covered now: 0 is wide open, and 1 is closed
  shut = 0;
  private upper: Joint;
  private lower: Joint;
  private flat: number;
  private side: number;
  constructor(upper: Joint, lower: Joint, flat: number, side: number) {
    [this.upper, this.lower, this.flat, this.side] = [upper, lower, flat, side];
    for (const { bone } of [upper, lower]) bone.matrixAutoUpdate = false;
  }
  // low: how much the lower lid has risen, as it does in a smile. slant: how much the outer end of the upper one hangs: that is
  // kind, and the other way round it is angry.
  draw(shut: number, low: number, slant = KIND) {
    this.shut = shut;
    const top = shut < 0.02 ? HIDDEN : Math.asin(THREE.MathUtils.lerp(1, MEET, Math.min(1, shut)));
    // A closed eye is closed from both sides
    const bottom = Math.max(THREE.MathUtils.lerp(-1, -0.2, low), THREE.MathUtils.lerp(-1, MEET, ease(shut, 0.45, 1)));
    this.turn(this.upper, -top - Math.PI / 2, -slant * this.side * (1 - ease(shut, 0.6, 1)));
    this.turn(this.lower, bottom < -0.98 ? HIDDEN + Math.PI / 2 : Math.PI / 2 - Math.asin(bottom), 0);
  }
  // The eyes are flatter than a ball, so the lid is turned as a ball and flattened after that
  private turn({ bone, rest, turn }: Joint, angle: number, roll: number) {
    bone.matrix.compose(rest, turn, SPOT.set(1, 1, this.flat)).multiply(M.makeRotationZ(roll)).multiply(M.makeRotationX(angle)).multiply(M.makeScale(1, 1, 1 / this.flat));
    bone.matrixWorldNeedsUpdate = true;
  }
}
const [M, SPOT] = [new THREE.Matrix4(), new THREE.Vector3()];
// Behind the eye, and where the lids meet
const HIDDEN = 2.2;
const MEET = -0.42;
export const KIND = 0.13;

// How big the lid is that covers the eye, and how far it reaches in front
const LIDS: Partial<Record<Look['eyes'], [radius: number, deep: number]>> = {
  bead: [0.07, 0.078], big: [0.172, 0.165], odd: [0.17, 0.16], one: [0.185, 0.14], lashes: [0.155, 0.112], happy: [0, 0], cross: [0, 0],
};

export function addEyes(head: Bag, look: Look): EyeJoints[] {
  const { eyes: kind, eyeColor } = look;
  const white = (size: number) => head.ball(0.132 * size, { color: '#FCF8EC', size: [1, 1.05, 0.4] });

  // Sewn on with a cross
  let pupil: Joint | null = null;
  const looks = (add: () => void) => { pupil = head.joint([0, 0, 0]); head.following(pupil, add); };
  const button = (x: number, y: number, size: number, color = eyeColor) => looks(() => head.within([x, y, 0.056], [0, 0, 0], size, () => {
    head.add('hard', new THREE.LatheGeometry(BUTTON.map(([r, up]) => new THREE.Vector2(r, up)), head.n(40)), { color, turn: FLAT });
    for (const k of [-1, 1]) {
      head.add('ply', tube([[-0.026, 0.026 * k, 0.01], [0, 0, 0.026], [0.026, -0.026 * k, 0.01]], 0.0085, 8, 6), { color: mix(CREAM, color, 0.62), ply: [4, 1] });
    }
    // The light in the eye
    head.add('hard', new THREE.SphereGeometry(0.019, 10, 8), { color: WHITE, at: [0.032, 0.036, 0.029], size: [1, 1, 0.4] });
  }));

  // A white ball with a black one that looks to (x, y)
  const googly = (x: number, y: number) => {
    const lift = 0.05 - (x * x + y * y) * 1.9;
    head.add('hard', new THREE.SphereGeometry(0.13, head.n(32), head.n(20)), { color: WHITE, size: [1, 1.04, 0.5] });
    looks(() => {
      head.add('hard', new THREE.SphereGeometry(0.072, head.n(24), head.n(14)), { color: '#121016', at: [x, y, lift], size: [1, 1, 0.42] });
      head.add('hard', new THREE.SphereGeometry(0.021, 10, 8), { color: WHITE, at: [x + 0.026, y + 0.032, lift + 0.029], size: [1, 1, 0.4] });
    });
  };

  const lidColor = mix(look.skin, '#A8325F', 0.34);
  const lid = (lean: number, low: number) => head.add('felt', new THREE.SphereGeometry(0.147, head.n(32), head.n(16), 0, 7, 0, Math.PI / 2), {
    color: lidColor, at: [0, low, 0.012], turn: [0.28, 0, lean], size: [1, 1.05, 0.66],
  });

  const yarn = (points: P3[], along: number, threads: number) =>
    head.add('ply', tube(points, 0.02, head.n(along), 8), { color: eyeColor, ply: [threads, 1] });

  // side: -1 and 1, and 0 when there is only one eye
  const draw: Record<Look['eyes'], (side: number) => void> = {
    button: side => { white(1); button(-side * 0.022, 0, 1); },
    sleepy: side => { white(1); button(-side * 0.022, -0.034, 1); lid(0, 0.004); },
    sly: side => { white(1); button(-side * 0.022, -0.026, 1); lid(side * 0.36, 0.022); },
    big: side => { white(1.12); button(-side * 0.012, 0, 1.42); },
    odd: side => {
      white(side < 0 ? 1.1 : 0.92);
      button(-side * 0.012, 0, side < 0 ? 1.35 : 0.82, side < 0 ? eyeColor : '#D8432F');
    },
    bead: () => {
      head.add('hard', new THREE.SphereGeometry(0.056, head.n(28), head.n(18)), { color: eyeColor, at: [0, -0.01, 0.026], size: [1, 1.12, 0.7] });
      head.add('hard', new THREE.SphereGeometry(0.014, 10, 8), { color: WHITE, at: [0.018, 0.018, 0.062], size: [1, 1, 0.4] });
    },
    googly: side => googly(-side * 0.03, -0.022),
    side: () => googly(0.052, 0.012),
    crossed: side => googly(-side * 0.06, -0.012),
    lashes: side => {
      googly(-side * 0.02, -0.012);
      for (const angle of [0.6, 1.07, 1.55]) {
        const [x, y] = [Math.sin(angle) * side, Math.cos(angle)];
        const lash: P3[] = [[x * 0.118, y * 0.122, 0.024], [x * 0.155, y * 0.155, 0.045], [x * 0.183 + side * 0.012, y * 0.183 + 0.016, 0.04]];
        head.add('ply', tube(lash, 0.012, 10, 6), { color: '#1B1418', ply: [5, 1] });
      }
      head.within([0, 0.035, 0], [-0.42, 0, -side * 0.16], 1, () => lid(0, 0.012));
    },
    happy: () => yarn([[-0.095, -0.03, 0.034], [-0.05, 0.03, 0.057], [0, 0.05, 0.062], [0.05, 0.03, 0.057], [0.095, -0.03, 0.034]], 28, 12),
    wink: side => (side > 0 ? draw.happy : draw.button)(side),
    cross: () => { for (const k of [-1, 1]) yarn([[-0.075, 0.075 * k, 0.026], [0, 0, 0.056 + k * 0.012], [0.075, -0.075 * k, 0.026]], 20, 9); },
    stars: () => { white(1.06); head.add('felt', cutout(star, 0.112, 0.022), { color: eyeColor, at: [0, -0.004, 0.046] }); },
    hearts: () => { white(1.06); head.add('felt', cutout(heart, 0.092, 0.022), { color: eyeColor, at: [0, -0.004, 0.046] }); },
    one: () => {
      head.ball(0.165, { color: '#FCF8EC', at: [0, 0, -0.01], size: [1.05, 1, 0.38] });
      head.within([0, 0, 0.008], [0, 0, 0], 1.3, () => button(0, 0, 1));
    },
  };

  function blinks(side: number): Lids | null {
    const [radius, deep] = kind === 'wink' && side > 0 ? [0, 0] : LIDS[kind] ?? [0.15, 0.116];
    if (!radius) return null;
    const color = mix(look.skin, '#A8325F', 0.2);
    const half = (size: number, edge: 1 | -1) => {
      const joint = head.joint([0, 0, 0]);
      head.following(joint, () => {
        head.add('felt', new THREE.SphereGeometry(radius * size, head.n(32), head.n(12), 0, Math.PI * 2, 0, Math.PI / 2), {
          color, turn: FLAT, size: [1, 1, deep / radius],
        });
        // The lashes, along the edge that comes over the eye
        if (edge > 0) return;
        const lashes = [-1.15, -0.8, -0.4, 0, 0.4, 0.8, 1.15].map((a): P3 => [Math.sin(a) * radius, -Math.cos(a) * radius, 0]);
        head.add('ply', tube(lashes, 0.007, head.n(28), 6), { color: mix(look.skin, '#1B1418', 0.6), ply: [9, 1] });
      });
      return joint;
    };
    return new Lids(half(1, -1), half(0.97, 1), deep / radius, side);
  }

  return (kind === 'one' ? [0] : [-1, 1]).map(side => {
    const at: P3 = side ? [side * EYE.x, EYE.y, EYE.z - 0.012] : [0, EYE.y + 0.075, front(0, EYE.y + 0.075) - 0.012];
    const joints: EyeJoints = { pupil: null, lids: null };
    head.pinned([side * EYE.x, EYE.y, EYE.z], () => head.within(at, [-0.2, side * 0.3, 0], 1, () => {
      pupil = null;
      draw[kind](side);
      Object.assign(joints, { pupil, lids: blinks(side) });
    }));
    return joints;
  });
}

// The left and the right one. Brows that have grown together are only one.
export function addBrows(head: Bag, { brows: kind, eyes, hairColor: color }: Look): Joint[] {
  if (kind === 'none') return [];
  const hairy = kind === 'thick' || kind === 'joined';
  const radius = hairy ? 0.034 : 0.019;
  const fur = hairy ? 0.034 : 0.012;
  // One eye is higher than two
  const up = eyes === 'one' ? 0.045 : 0;
  const strip = (line: [number, number][]) => {
    const points = line.map(([x, y]): P3 => [x, y + up, front(x, y + up) + 0.012]);
    head.add('felt', tube(points, radius, head.n(line.length * 10), 10), { color, fur });
    for (const at of [points[0]!, points.at(-1)!]) head.add('felt', new THREE.SphereGeometry(radius, 12, 8), { color, at, fur });
  };
  const joint = (x: number) => head.joint([x, 0.29 + up, front(x, 0.29 + up)]);
  if (kind === 'joined') {
    const both = joint(0);
    head.following(both, () => strip([[-0.28, 0.27], [-0.17, 0.306], [0, 0.262], [0.17, 0.306], [0.28, 0.27]]));
    return [both];
  }
  return [-1, 1].map(side => {
    const high = kind === 'raised' || (kind === 'quirk' && side > 0);
    const y = high ? 0.312 : 0.284;
    // How much the inner end, the middle and the outer end are lifted
    const [inner, middle, outer] = high ? [0, 0.05, 0.01]
      : kind === 'stern' || kind === 'quirk' ? [-0.045, 0.005, 0.03]
        : kind === 'worried' ? [0.05, 0.03, -0.03]
          : [0.004, 0.028, -0.004];
    const own = joint(side * 0.18);
    head.following(own, () => strip([[side * 0.085, y + inner], [side * 0.18, y + middle], [side * 0.285, y + outer - 0.012]]));
    return own;
  });
}
