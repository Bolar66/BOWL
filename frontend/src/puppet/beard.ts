import type { Look } from '../../../shared/puppet';
import { ball, join, roll } from '../cards/sculpt';
import type { Mouth } from './mouth';
import type { Bag, P3 } from './sewing';
import { around, cut, ease, front, skull, tube } from './shapes';

// Where the moustache starts under the nose
const Y = -0.115;

export function addBeard(head: Bag, { beard: kind, hairColor: color }: Look, mouth: Mouth | null) {
  if (kind === 'none') return;
  const moustache = (line: [number, number][], radius: number, fur: number) => {
    for (const side of [-1, 1]) {
      const points = line.map(([x, y]): P3 => [x * side, Y + y, front(x, Y + y) + 0.02]);
      head.add('felt', tube(points, radius, head.n(line.length * 9), 10), { color, fur });
      head.ball(radius, { color, at: points.at(-1)!, fur });
    }
  };
  if (kind === 'curled') moustache([[0, 0.012], [0.09, -0.012], [0.19, -0.004], [0.275, 0.045], [0.285, 0.108], [0.235, 0.128], [0.215, 0.09]], 0.021, 0.013);
  else if (kind === 'walrus') moustache([[0, 0.012], [0.1, -0.008], [0.19, -0.06], [0.24, -0.15]], 0.047, 0.05);
  else if (kind === 'short') moustache([[0, 0.012], [0.12, -0.01], [0.225, 0.03]], 0.02, 0.018);
  else if (kind !== 'goatee') moustache([[0, 0.012], [0.12, -0.01], [0.225, 0.03]], 0.032, 0.034);

  if (kind === 'goatee') {
    const y = mouth ? mouth.low - 0.07 : -0.33;
    head.clay(
      (px, py, pz) => join(ball(px, py, pz, [0, 0, 0], 0.07, 0.9), ball(px, py, pz, [0, -0.07, 0.02], 0.045, 1.2), 0.05),
      [-0.12, -0.16, -0.12], [0.12, 0.11, 0.14], { color, at: [0, y, front(0, y) + 0.01], fur: 0.034 },
    );
  }
  if (kind !== 'full' && kind !== 'short' && kind !== 'long') return;

  const short = kind === 'short';
  const lift = short ? 0.024 : 0.05;
  // The beard goes around the mouth
  const hole = (x: number, y: number) => (mouth ? mouth.inside(x, y) + 0.035 : 0.09 - Math.hypot(x * 0.55, (y + 0.2) * 1.6));
  head.clay((x, y, z) => {
    const angle = around(x, z);
    let far = skull(x, y, z) - lift - (short ? 0 : ease(-y, 0.2, 0.45) * 0.035);
    if (kind === 'long') far = join(far, roll(x, y, z, [0, -0.36, 0.3], [0, -0.86, 0.4], 0.24, 0.035), 0.12);
    // Its upper edge rises from the lip to the ears
    far = cut(far, y + 0.17 - ease(angle, 0.35, 1.2) * 0.2 + ease(angle, 1.3, 1.62) * 0.9, 0.04);
    far = cut(far, hole(x, y), 0.02);
    return z < 0.02 ? Math.max(far, 0.02 - z) : far;
  }, [-0.68, kind === 'long' ? -0.98 : -0.6, -0.02], [0.68, 0.1, 0.66], { color, fur: short ? 0.022 : 0.045 });
}
