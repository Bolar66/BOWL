import * as THREE from 'three';
import type { Look } from '../../../shared/puppet';
import type { Bag, P3 } from './sewing';
import { mix } from './sewing';
import { around, cut, ease, FLAT, onHead, ring, skull, TOP, tube } from './shapes';

// The hair is strands of yarn that start at the crown

// These hats cover the top of the head
const COVERS: readonly Look['hat'][] = ['beanie', 'cap', 'beret', 'bowl', 'top', 'cowboy', 'chef', 'wizard', 'propeller'];
export const covered = (look: Look) => COVERS.includes(look.hat);

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// The angle between two neighbours that spreads points evenly
const GOLDEN = 2.39996;

// How low the hair comes: high above the face and low at the back
function hairline(angle: number, long = false) {
  if (long) return 0.3 - ease(angle, 0.5, 0.85) * 0.75;
  return 0.345 - ease(angle, 0.4, 1.15) * 0.33 - ease(angle, 1.35, 2.1) * 0.27;
}

// The point of the head at this height, in this direction around it
function edge(angle: number, y: number, least = 0) {
  const far = Math.sqrt(Math.max(least, 1 - (y / TOP) ** 2));
  return v(Math.sin(angle) * far * 1.14, y / 0.48, Math.cos(angle) * far).normalize();
}

export function addHair(head: Bag, look: Look) {
  const { hair: kind, hat, hatColor } = look;
  if (kind === 'none') return;
  const { coarse } = head;
  const under = covered(look);
  // Is there room for hair that stands up?
  const open = !under && hat !== 'party' && hat !== 'crown';
  const wool = look.hairColor;
  const light = mix(wool, '#ffffff', 0.11);
  const dark = mix(wool, '#1a0c08', 0.18);
  const thick = coarse ? 0.031 : 0.0225;
  const few = (count: number, more: number) => (coarse ? count : more);

  const strand = (points: THREE.Vector3[], i: number, radius = thick) => head.add('ply', tube(points, radius, head.n(points.length * 4), coarse ? 5 : 8), {
    color: [wool, light, wool, dark][i % 4], ply: [new THREE.CatmullRomCurve3(points).getLength() / 0.034, 2],
  });
  // Under a hat only the ends show
  const seen = (points: THREE.Vector3[]) => (under ? points.filter(p => p.y < 0.36) : points);

  // From the crown down to the hairline all around
  const cap = (crown = v(-0.05, 1, -0.16)) => {
    const long = kind === 'bob' || kind === 'long';
    const many = few(46, 78);
    crown.normalize();
    for (let layer = 0; layer < few(1, 2); layer++) for (let i = 0; i < many; i++) {
      const turn = ((i + layer * 0.5) / many) * Math.PI * 2;
      const angle = turn > Math.PI ? Math.PI * 2 - turn : turn;
      const end = hairline(angle, long) + Math.sin(i * 7.3) * 0.012;
      const goal = edge(turn, Math.max(end, -0.16), 0.05);
      const points = Array.from({ length: 7 }, (_, k) => onHead(crown.clone().lerp(goal, Math.sin((k / 6) * (Math.PI / 2))), 0.014 + layer * 0.02));
      if (long && end < -0.17) {
        const { x, z } = points.at(-1)!;
        points.push(v(x * 1.03, -0.3, z * 1.02));
        if (kind === 'long') {
          const fall = 0.32 + 0.2 * ease(angle, 1.2, 2);
          points.push(v(x * 1.06, -0.5, z * 1.04), v(x * 1.02 + Math.sin(i * 2.2) * 0.012, end - fall + Math.sin(i * 3.1) * 0.03, z * 1.02));
        } else points.push(v(x * 0.97, end - 0.03 + Math.sin(i * 3.1) * 0.015, z * 0.96));
      }
      const shown = seen(points);
      if (shown.length > 1) strand(shown, i);
    }
  };

  // Under the curls there is a cap of felt, so that no skin shows between them
  const lining = (lift: number) => head.clay(
    (x, y, z) => cut(cut(skull(x, y, z) - lift, hairline(around(x, z)) + 0.01 - y, 0.03), under ? y - 0.33 : -9, 0.02),
    [-0.72, -0.5, -0.68], [0.72, 0.72, 0.68], { color: dark, step: head.quality.step * 1.3 },
  );

  // Points all over the head, from the top down
  const spread = (count: number, down: number, lift: number, each: (p: THREE.Vector3, i: number, y: number) => void) => {
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * down;
      const far = Math.sqrt(Math.max(0, 1 - y * y));
      each(onHead(v(Math.cos(i * GOLDEN) * far, y, Math.sin(i * GOLDEN) * far), lift), i, y);
    }
  };

  const curls = (above: number, lift: number, size: number, count: number) => spread(count, 1.5, lift, (p, i) => {
    if (p.y < hairline(around(p.x, p.z)) + above || (under && p.y > 0.3)) return;
    const curl = new THREE.Object3D();
    curl.position.copy(p);
    curl.lookAt(p.clone().multiplyScalar(2).add(v(0, i % 2 ? 0.9 : -0.9, 0)));
    const { x, y, z } = curl.rotation;
    head.add('ply', new THREE.TorusGeometry(size, size * 0.42, coarse ? 5 : 8, head.n(18)), {
      color: [wool, light, dark][i % 3], ply: [1, 9], at: [p.x, p.y, p.z], turn: [x, y, z],
    });
  });

  const spikes = () => spread(few(60, 90), 1.35, 0, (p, i, height) => {
    if (p.y < hairline(around(p.x, p.z)) + 0.045 || (!open && p.y > 0.28)) return;
    const long = 0.2 + 0.09 * Math.max(0, height) + Math.sin(i * 4.1) * 0.025;
    const up = p.clone().normalize().add(v(Math.sin(i * 3) * 0.16, 0.25, Math.cos(i * 5) * 0.16)).normalize();
    const { x, y, z } = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), up));
    head.within([p.x, p.y, p.z], [x, y, z], 1, () => head.add('ply', new THREE.ConeGeometry(0.07, long, coarse ? 7 : 12, 4), {
      color: [wool, light, dark][i % 3], ply: [3, 5], at: [0, long * 0.42, 0],
    }));
  });

  const dreads = () => {
    const many = few(26, 34);
    const crown = v(-0.04, 1, -0.12).normalize();
    for (let layer = 0; layer < 2; layer++) for (let i = 0; i < many; i++) {
      const turn = ((i + layer * 0.5) / many) * Math.PI * 2;
      const angle = turn > Math.PI ? Math.PI * 2 - turn : turn;
      // Short above the face, and down to the shoulders elsewhere
      const end = (angle < 0.85 ? 0.3 - ease(angle, 0.45, 0.85) * 0.16 : -0.5 - 0.12 * ease(angle, 1.4, 2.4))
        + Math.sin(i * 7.3 + layer) * 0.05 + layer * (angle < 0.62 ? 0.03 : 0.12);
      const goal = edge(turn, Math.max(end, 0.02));
      const points = Array.from({ length: 6 }, (_, k) => onHead(crown.clone().lerp(goal, Math.sin((k / 5) * (Math.PI / 2))), 0.03 + layer * 0.034));
      const { x, z } = points.at(-1)!;
      if (end < 0) points.push(v(x * 1.07, end * 0.5, z * 1.07), v(x * 1.06 + Math.sin(i * 2.7) * 0.015, end, z * 1.06));
      const shown = seen(points);
      if (shown.length < 2) continue;
      strand(shown, i, 0.038);
      const tip = shown.at(-1)!;
      head.add('ply', new THREE.SphereGeometry(0.038, 10, 8), { color: wool, ply: [4, 2], at: [tip.x, tip.y, tip.z] });
      // Some have a bead
      if (end < 0 && i % 4 === 1 && !layer) {
        head.add('hard', new THREE.CylinderGeometry(0.045, 0.045, 0.05, 14), { color: hatColor, at: [tip.x, tip.y + 0.07, tip.z] });
      }
    }
  };

  const mohawk = () => {
    if (!open) return;
    for (let i = 0; i < few(34, 60); i++) {
      const row = (i % 4) - 1.5;
      const back = 0.72 - (Math.floor(i / 4) / few(8, 14)) * 2.5;
      const root = onHead(v(row * 0.075, Math.cos(back), Math.sin(back)), -0.01);
      const up = root.clone().setX(0).normalize();
      const tall = 0.25 - Math.abs(back - 0.1) * 0.05 + Math.sin(i * 5.1) * 0.02;
      strand([root, root.clone().addScaledVector(up, tall * 0.6), root.clone().addScaledVector(up, tall).add(v(row * 0.025, 0, -0.035))], i, thick * 1.1);
    }
  };

  // Three curls that stand up from a bald head
  const curl = () => {
    if (!open) return;
    for (const [x, size, z] of [[0, 1, 0.06], [-0.09, 0.62, 0], [0.08, 0.55, -0.04]] as const) {
      const root = onHead(v(x, 1, z), -0.01);
      strand(Array.from({ length: 16 }, (_, i) => {
        const turn = (i / 15) * 7.4;
        const far = 0.1 * size * (1 - i / 19);
        return v(root.x + Math.sin(turn) * far * (i > 2 ? 1 : i / 3), root.y + 0.03 + i * 0.0125 * size + (1 - Math.cos(turn)) * far * 0.9, root.z + i * 0.004);
      }), 0, 0.02);
    }
  };

  // A tuft that falls over to one side, every strand in its own way
  const tuft = () => {
    const many = few(14, 24);
    for (let i = 0; i < many; i++) {
      const k = i / (many - 1);
      const wild = Math.sin(i * 12.9) * 0.5 + 0.5;
      const tall = 0.09 + 0.075 * Math.sin(k * Math.PI) + wild * 0.03;
      const far = 0.2 + wild * 0.09;
      const root = onHead(v(-0.3 + k * 0.34, 0.75, 0.42 - (i % 3) * 0.2), 0.015);
      const steps = [v(0.02, tall * 0.8, 0.02), v(far * 0.5, tall + 0.02, 0.05), v(far * 0.95, tall * 0.62, 0.075), v(far * 1.12, tall * 0.18 + wild * 0.03, 0.085)];
      strand([root, ...steps.map(step => step.add(root))], i, thick * 1.12);
    }
  };

  const fringe = () => {
    const many = few(17, 27);
    for (let i = 0; i < many; i++) {
      const k = i / (many - 1) - 0.5;
      strand([
        onHead(v(k * 0.35, 1, 0.05), 0.04), onHead(v(k * 0.95, 0.62, 0.62), 0.062), onHead(v(k * 1.12, 0.4 + Math.sin(i * 4.7) * 0.02, 0.86), 0.05),
      ], i, thick * 1.05);
    }
  };

  // A felt band around tied hair
  const band = (at: P3, radius: number, lean = Math.PI / 2) => head.add('felt', ring(radius, 0.026, 10, head.n(30)), { color: hatColor, at, turn: [lean, 0, 0], fur: 0.01 });
  const bun = (at: P3, size: number) => head.within(at, [-0.2, 0, -at[0] * 1.1], size, () => {
    for (let i = 0; i < 8; i++) {
      head.add('ply', ring(0.105, 0.045, 10, head.n(34)), { color: [wool, light, dark][i % 3], ply: [2, 14], at: [0, 0.12, 0], turn: [i * 0.75, i * 1.15, 0] });
    }
    band([0, 0, 0], 0.085);
  });

  // Strands that are tied together and fall from there
  const tail = (path: P3[], many: number, radius: number) => {
    const last = path.length - 1;
    for (let i = 0; i < many; i++) {
      const angle = i * 2.4;
      const far = Math.sqrt((i + 0.5) / many) * 0.12;
      strand(path.map(([x, y, z], k) => {
        const wide = far * (Math.sin((Math.min(k, last - 0.45) / last) * Math.PI) + 0.12);
        return v(x + Math.cos(angle) * wide, y + Math.sin(angle) * wide * 0.7 + (k === last ? Math.sin(i * 5.3) * 0.03 : 0), z + Math.sin(angle) * wide);
      }), i, radius);
    }
  };

  const ponytail = () => {
    if (open) {
      tail([[0, 0.45, -0.16], [0.08, 0.68, -0.26], [0.34, 0.66, -0.36], [0.56, 0.36, -0.36], [0.62, -0.02, -0.28], [0.56, -0.3, -0.22]], few(14, 26), thick * 1.35);
      band([0, 0.475, -0.16], 0.07, Math.PI / 2 - 0.25);
    } else {
      tail([[0.06, 0.05, -0.5], [0.2, 0.03, -0.64], [0.36, -0.2, -0.58], [0.42, -0.55, -0.48]], few(14, 26), thick * 1.35);
      band([0.06, 0.05, -0.5], 0.07, 0);
    }
  };

  const pigtails = () => {
    for (const side of [-1, 1]) {
      tail([[side * 0.5, 0.17, -0.04], [side * 0.68, 0.27, -0.04], [side * 0.82, 0.12, 0], [side * 0.82, -0.12, 0.03], [side * 0.72, -0.32, 0.04]], few(11, 20), thick * 1.3);
      head.add('felt', ring(0.056, 0.026, 10, head.n(26)), { color: hatColor, at: [side * 0.565, 0.21, -0.04], turn: [0, Math.PI / 2, side * 0.5], fur: 0.01 });
    }
  };

  const braids = () => {
    for (const side of [-1, 1]) {
      // Three strands that go around each other
      for (let j = 0; j < 3; j++) {
        strand(Array.from({ length: 23 }, (_, i) => {
          const k = i / 22;
          const turn = k * Math.PI * 5 + (j * Math.PI * 2) / 3;
          return v(side * (0.53 + 0.05 * Math.sin(k * 2.6)) + Math.sin(turn) * 0.042, 0.02 - k * 0.62, 0.05 + 0.13 * k + Math.sin(turn * 2) * 0.024);
        }), j, 0.04);
      }
      const x = side * 0.565;
      head.add('felt', ring(0.055, 0.024, 10, 24), { color: hatColor, at: [x, -0.6, 0.18], turn: FLAT, fur: 0.01 });
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * 6.28;
        const out = (y: number, far: number) => v(x + Math.cos(angle) * far, y, 0.18 + Math.sin(angle) * far);
        strand([v(x, -0.6, 0.18), out(-0.67, 0.03), out(-0.74, 0.055)], i, 0.018);
      }
    }
  };

  switch (kind) {
    case 'curl': curl(); break;
    case 'curly': lining(0.03); curls(0.02, 0.045, 0.052, few(130, 230)); break;
    case 'afro': lining(0.13); curls(0.03, 0.15, 0.06, few(170, 300)); break;
    case 'spikes': lining(0.03); spikes(); break;
    case 'dreads': lining(0.02); dreads(); break;
    case 'mohawk': mohawk(); break;
    case 'short': cap(); if (open) tuft(); break;
    case 'parted': cap(v(0.42, 0.95, 0.28)); break;
    case 'fringe': cap(); if (!under) fringe(); break;
    case 'bun': cap(v(0, 1, -0.35)); if (open) bun([0, 0.445, -0.1], 1); break;
    case 'buns': cap(); if (!under) for (const side of [-1, 1]) bun([side * 0.33, 0.36, -0.04], 0.95); break;
    case 'ponytail': cap(open ? v(0, 1, -0.3) : undefined); ponytail(); break;
    case 'pigtails': cap(); pigtails(); break;
    case 'braids': cap(); braids(); break;
    default: cap();
  }
}
