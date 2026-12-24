import {
  copyOf, count, hangs, other, play, speedFor, step, stoneOf, SPINS, TABLE, throwOf, worthOf,
  type BotLevel, type Shot, type Stone, type Team,
} from '../../../../shared/shuffleboard';

// Otto, the bowl that plays shuffleboard. It tries throws in its mind with the same count as the real ones, takes the best
// ideas and throws with a hand that shakes, the less the better it plays.

interface Skill {
  // How many throws it thinks of, and how many of the best it tries again with a shaking hand
  tries: number;
  again: number;
  // How much its hand shakes: in the speed and in the direction
  power: number;
  side: number;
}
const SKILLS: Record<BotLevel, Skill> = {
  easy: { tries: 10, again: 1, power: 0.14, side: 0.03 },
  fair: { tries: 30, again: 5, power: 0.095, side: 0.02 },
  hard: { tries: 70, again: 14, power: 0.028, side: 0.005 },
};
// Where Otto lets go of the weight
const FROM_Y = 5;

type Random = () => number;
const length = (x: number, y: number) => Math.sqrt(x * x + y * y);

// How good the table is for a side
function valueOf(stones: Stone[], team: Team, left: number): number {
  const { team: best, points } = count(stones);
  let sum = best === null ? 0 : best === team ? points * 2 : -points * 2;
  for (const s of stones) {
    if (s.state !== 'in') continue;
    // A weight that hangs over the end is easy to knock off, unless the round is over
    sum += (s.team === team ? 1 : -1) * (0.35 + worthOf(s) * 0.25 + (left > 1 && hangs(s) ? -0.2 : 0));
  }
  return sum;
}

// The speed that takes a weight to a place with this spin. It is first rolled alone, and the aim is moved by as much as it
// missed. A given speed is kept, and only the direction is looked for.
function towards(x: number, toX: number, toY: number, fixed: number | null, spin: number): [number, number] {
  const dy = toY - FROM_Y;
  let aim = toX;
  let speed = fixed ?? speedFor(dy);
  const velocity = (): [number, number] => {
    const n = length(aim - x, dy);
    return [((aim - x) / n) * speed, (dy / n) * speed];
  };
  for (let k = 0; k < 3; k++) {
    const s = stoneOf(0, throwOf(x, FROM_Y, ...velocity(), spin));
    while (s.y < toY && step([s]));
    if (fixed === null) speed *= Math.sqrt(dy / Math.max(1, s.y - FROM_Y));
    aim += toX - s.x;
  }
  return velocity();
}

function shaken([x, y, vx, vy, spin]: Shot, { power, side }: Skill, random: Random): Shot {
  const wrong = () => random() + random() + random() - 1.5;
  const more = 1 + wrong() * power;
  const off = wrong() * side;
  return throwOf(x / 1000, y / 1000, ((vx + vy * off) * more) / 1000, ((vy - vx * off) * more) / 1000, spin);
}

// Stops after every throw that it tries, so that the caller can do something else in between. The last value is the throw.
export function* think(stones: readonly Stone[], team: Team, left: number, level: BotLevel, random: Random = Math.random): Generator<null, Shot> {
  const skill = SKILLS[level];
  const now = copyOf(stones);
  const targets = now.filter(s => s.state === 'in' && s.team === other(team));
  const valueAfter = (shot: Shot) => valueOf(play(now, team, shot).stones, team, left);

  const ideas: { shot: Shot; value: number }[] = [];
  for (let i = 0; i < skill.tries; i++) {
    const spin = Math.round(random() * 2 * SPINS) - SPINS;
    const x = (random() - 0.5) * 3;
    const target = random() < 0.5 ? targets[Math.floor(random() * targets.length)] : undefined;
    // Either at a weight of the other side, or to a good place near the end
    const [vx, vy] = target
      ? towards(x, target.x + (random() - 0.5) * 0.5, target.y, speedFor(target.y - FROM_Y) * (1.03 + random() * 0.3), spin)
      : towards(x, (random() - 0.5) * 2.6, TABLE.end - 0.1 - random() * (left > 3 ? 4.5 : 3), null, spin);
    const shot = throwOf(x, FROM_Y, vx, vy, spin);
    ideas.push({ shot, value: valueAfter(shot) });
    yield null;
  }

  // A throw that is good only when it is perfect is a bad one
  const best = ideas.sort((a, b) => b.value - a.value).slice(0, skill.again);
  for (const idea of best) {
    idea.value = 0;
    for (let k = 0; k < 6; k++) {
      idea.value += valueAfter(shaken(idea.shot, skill, random));
      yield null;
    }
  }
  return shaken(best.reduce((a, b) => (b.value > a.value ? b : a)).shot, skill, random);
}

// The other rooms get their turn in between, so that nobody has to wait for Otto
const SLICE_MS = 8;
export async function chooseShot(stones: readonly Stone[], team: Team, left: number, level: BotLevel): Promise<Shot> {
  const thinking = think(stones, team, left, level);
  let since = performance.now();
  for (;;) {
    const { done, value } = thinking.next();
    if (done) return value;
    if (performance.now() - since < SLICE_MS) continue;
    await new Promise(resolve => setImmediate(resolve));
    since = performance.now();
  }
}
