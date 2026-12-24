import { copyOf, hangs, MOST_STEPS, step, TABLE, type Stone, type Tell } from '../../../shared/shuffleboard';

// The table counts a throw to the end before it shows it, so the camera knows what to wait for

export interface Plan {
  // The weight to watch at the far end: one that comes to rest over the end, or the last one that creeps near it
  edge: number | null;
  // The first real hit: when it comes, and where
  hit: { step: number; x: number; y: number } | null;
  // The weights that fall, and when
  falls: { index: number; step: number }[];
}

// A push that is only a touch is not worth a replay
const REAL_HIT = 0.5;
// How near the end a weight has to stop, and how slowly it may go over it, to be exciting
const NEAR_END = 0.5;
const CREEPS = 1.7;

export function foresee(before: readonly Stone[]): Plan {
  const stones = copyOf(before);
  const speedAtEdge = new Map<Stone, number>();
  const lastMove = stones.map(() => 0);
  const falls: Plan['falls'] = [];
  let hit: Plan['hit'] = null;
  let steps = 0;
  const hear: Tell = (what, a, b, force) => {
    if (what === 'gutter') {
      speedAtEdge.set(a, Math.hypot(a.vx, a.vy));
      falls.push({ index: stones.indexOf(a), step: steps });
    } else if (b && force > REAL_HIT) hit ??= { step: steps, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  while (steps < MOST_STEPS && step(stones, hear)) {
    steps++;
    stones.forEach((s, i) => { if (s.state === 'in' && (s.vx || s.vy)) lastMove[i] = steps; });
  }
  const close = stones
    .map((s, index) => ({ index, at: lastMove[index]!, hanger: s.state === 'in' && hangs(s), s }))
    .filter(({ s, index }) => Math.abs(s.y - before[index]!.y) > 0.3
      && (s.state === 'in' ? s.y > TABLE.end - NEAR_END : s.y > TABLE.end && speedAtEdge.get(s)! < CREEPS))
    .sort((a, b) => Number(b.hanger) - Number(a.hanger) || b.at - a.at);
  return { edge: close[0]?.index ?? null, hit, falls };
}
