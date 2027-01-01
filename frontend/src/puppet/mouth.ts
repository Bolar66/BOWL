import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import { ball, join, sculpt } from '../cards/sculpt';
import type { Bag, Joint, P3, Tie } from './sewing';
import { mix } from './sewing';
import { cut, ease, front, loop, skull, tube } from './shapes';

// The head with its mouth. An open mouth is a hole in the head, and a closed one is a line of yarn.

export interface Mouth {
  // Positive inside the mouth
  inside: (x: number, y: number) => number;
  middle: number;
  deep: number;
  low: number;
  tongue: { radius: number; y: number; back: number } | null;
}

const Y = -0.165;

// The upper lip bends down in the middle
function smiling(wide: number, radius: number, top: number, bend: number, deep: number, tongue: Mouth['tongue']): Mouth {
  return {
    inside: (x, y) => -cut(Math.hypot(x / wide, y - Y) - radius, y - Y + top - x * x * bend, 0.03),
    middle: Y - top - radius * 0.42, deep, low: Y - radius, tongue,
  };
}
const LAUGH = smiling(1.5, 0.185, 0.03, 0.45, 0.17, { radius: 0.14, y: -0.317, back: 0.125 });
const OPEN: Partial<Record<Look['mouth'], Mouth>> = {
  smile: smiling(1.75, 0.125, 0.022, 0.75, 0.12, { radius: 0.11, y: -0.263, back: 0.09 }),
  laugh: LAUGH, teeth: LAUGH, fangs: LAUGH,
  grin: smiling(1.85, 0.155, 0.02, 0.8, 0.12, null),
  ooh: {
    inside: (x, y) => 0.082 - Math.hypot(x, (y + 0.215) / 1.2) * 0.96,
    middle: -0.215, deep: 0.13, low: -0.315, tongue: { radius: 0.06, y: -0.3, back: 0.085 },
  },
};
const LINES: Partial<Record<Look['mouth'], [number, number][]>> = {
  line: [[-0.13, -0.2], [0, -0.213], [0.13, -0.2]],
  smirk: [[-0.12, -0.215], [0.02, -0.225], [0.13, -0.185], [0.185, -0.12]],
  shy: [[-0.1, -0.17], [-0.055, -0.215], [0, -0.23], [0.055, -0.215], [0.1, -0.17]],
  tongue: [[-0.19, -0.14], [-0.1, -0.2], [0, -0.22], [0.1, -0.2], [0.19, -0.14]],
  frown: [[-0.15, -0.265], [-0.08, -0.205], [0, -0.185], [0.08, -0.205], [0.15, -0.265]],
  wavy: Array.from({ length: 13 }, (_, i) => [-0.18 + i * 0.03, -0.205 + (i % 4 === 1 ? 0.028 : i % 4 === 3 ? -0.028 : 0)]),
};

// The lips move from the upper one. The cheeks, the chin and the beard follow them a little.
export const lipsOf = (head: Bag): Joint => head.joint([0, Y - 0.02, front(0, Y)]);
// The corners rise in a smile. They are the ones that tell whether somebody is happy.
const CORNER = { x: 0.2, y: -0.155 };
export const cornersOf = (head: Bag): Joint[] => [-1, 1].map(side => head.joint([side * CORNER.x, CORNER.y, front(CORNER.x, CORNER.y)]));
export function aroundMouth(lips: Joint, corners: Joint[]): Tie {
  return (x, y, z) => {
    if (z < 0.08) return [];
    const far = Math.hypot(x / 0.42, (y - Y + 0.025) / (y > Y - 0.025 ? 0.13 : 0.24));
    if (far >= 1) return [];
    const much = (1 - ease(far, 0.55, 1)) * ease(z, 0.08, 0.2);
    const near = 0.9 * (1 - ease(Math.hypot(Math.abs(x) - CORNER.x, (y - CORNER.y) * 0.9), 0.02, 0.17));
    return [[lips, much * (1 - near)], [corners[x < 0 ? 0 : 1]!, much * near]];
  };
}

export const mouthOf = (look: Look): Mouth | null => OPEN[look.mouth] ?? null;

export function addHead(head: Bag, { skin }: Look, mouth: Mouth | null) {
  const inner = new THREE.Color('#6A1230');
  const base = new THREE.Color(skin);
  const cheek = new THREE.Color(mix(skin, '#F0445C', 0.42));
  const face = sculpt((x, y, z) => {
    const far = skull(x, y, z);
    return mouth && z > 0.05 ? cut(far, Math.min(mouth.inside(x, y), far + mouth.deep), 0.012) : far;
  }, [-0.6, -0.5, -0.53], [0.6, 0.5, 0.53], head.quality.step, (x, y, z, out) => {
    if (mouth && z > 0.05 && mouth.inside(x, y) > -0.004) { out.copy(inner); return; }
    out.copy(base);
    if (z > 0) out.lerp(cheek, 1 - ease(Math.hypot(Math.abs(x) - 0.375, (y + 0.075) * 1.05), 0.07, 0.092));
  });
  // No fur inside the mouth
  const position = face.attributes.position!;
  const sewn = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const inFront = mouth && position.getZ(i) > 0.05;
    sewn[i * 2] = inFront ? 0.017 * ease(-mouth.inside(position.getX(i), position.getY(i)), 0.006, 0.03) : 0.017;
  }
  face.setAttribute('sewn', new THREE.BufferAttribute(sewn, 2));
  face.userData.furry = true;
  head.add('felt', face);
}

export function addMouth(head: Bag, look: Look, mouth: Mouth | null) {
  if (mouth) addOpenMouth(head, look, mouth);
  else addLine(head, look);
}

function addOpenMouth(head: Bag, look: Look, mouth: Mouth) {
  // The edge is a rolled strip of felt
  const edge = Array.from({ length: 44 }, (_, i) => {
    const angle = (i / 44) * Math.PI * 2;
    let far = 0.01;
    while (far < 0.45 && mouth.inside(Math.sin(angle) * far, mouth.middle + Math.cos(angle) * far) > 0) far += 0.002;
    const [x, y] = [Math.sin(angle) * far, mouth.middle + Math.cos(angle) * far];
    return new THREE.Vector3(x, y, front(x, y) + 0.001);
  });
  head.add('felt', loop(edge, 0.0135, head.n(90)), { color: mix(look.skin, '#A8323F', 0.3) });
  if (mouth.tongue) {
    const { radius, y, back } = mouth.tongue;
    head.ball(radius, { color: '#F27C8D', at: [0, y, front(0, mouth.middle) - back], size: [1.1, 0.42, 0.9] });
  }
  const tooth = (x: number, y: number, w: number, h: number) => head.clay(
    (px, py, pz) => Math.hypot(Math.max(0, Math.abs(px) - w), Math.max(0, Math.abs(py) - h), Math.max(0, Math.abs(pz) - 0.006)) - 0.016,
    [-w - 0.03, -h - 0.03, -0.04], [w + 0.03, h + 0.03, 0.04],
    { color: '#FFFBEF', at: [x, y, front(x, y) - 0.022], turn: [0.22, x * 1.5, 0], step: 0.011 },
  );
  if (look.mouth === 'teeth') for (const side of [-1, 1]) tooth(side * 0.045, Y - 0.062, 0.026, 0.032);
  if (look.mouth === 'grin') for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.074;
    tooth(x, Y - 0.052 + x * x * 0.8, 0.019, 0.026);
  }
  if (look.mouth === 'fangs') for (const side of [-1, 1]) {
    head.add('hard', new THREE.ConeGeometry(0.03, 0.1, head.n(20)), {
      color: '#FFFBEF', at: [side * 0.1, Y - 0.068, front(0.1, -0.22) - 0.016], turn: [Math.PI + 0.12, 0, 0],
    });
  }
}

function addLine(head: Bag, look: Look) {
  const line = LINES[look.mouth]!.map(([x, y]): P3 => [x, y, front(x, y) + 0.016]);
  head.add('ply', tube(line, 0.016, head.n(line.length * 9), 8), { color: '#7A1F33', ply: [look.mouth === 'wavy' ? 24 : 16, 1] });
  if (look.mouth !== 'tongue') return;
  head.clay(
    (x, y, z) => join(ball(x, y, z * 1.9, [0, 0, 0], 0.058, 1), ball(x, y, z * 1.9, [0, -0.062, 0], 0.06, 1), 0.05) * 0.6,
    [-0.1, -0.16, -0.06], [0.1, 0.08, 0.06],
    { color: '#F27C8D', at: [0.055, -0.245, front(0.055, -0.25) + 0.008], turn: [0.3, 0.1, 0.12], step: 0.012 },
  );
}
