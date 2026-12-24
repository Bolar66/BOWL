// Shuffleboard, the table game: how the weights slide, hit each other and fall over the edge, and how a round is counted.
//
// The server and every device count a throw with this same code. It uses only + - * / and the square root, which give
// exactly the same result everywhere. So a throw is sent as five whole numbers, and everybody sees the same slide.
//
// The table is a real 12-foot one: 51 cm wide and 3.6 m long. One unit is 12.75 cm. x goes across from the middle, and
// y from the thrower to the far end.

export const TABLE = { side: 2, end: 28, foul: 9.3, one: 18.7, two: 25.5, three: 26.75 } as const;
export const STEP = 1 / 120;
export const PHYSICS = {
  // The radius of a weight: about 6 cm across
  size: 0.24,
  // Waxed wood: a weight that just reaches the end slides for about five seconds
  drag: 1.9,
  // The shape of a real board. It never leans to one side, but it is hollow: lower along the middle than at both sides.
  // Tournaments use 0.30 mm in the middle of the table and 0.46 mm at the ends (Shuffleboard Federation). A maker's
  // manual (McClure) gives the test: a weight that is slid along the edge has to drift in by 1 to 2 inches. Here it is
  // 4.6 cm. The path depends only on how steep the board is compared with the friction, so it is right although the
  // game is a little slower than life.
  hollow: 0.035, deeper: 0.5,
  // Both ends are set slightly high: the last 30 inches go up
  rise: 0.06, ends: 6,
  // How much a spin bends the path: the three strengths move a long throw about 8, 16 and 23 cm to the side
  bend: 0.52, turn: 4.5,
  bounce: 0.9, grip: 0.16,
  // The fastest throw
  top: 13,
} as const;

export type Team = 0 | 1;
export const other = (team: Team): Team => (team === 0 ? 1 : 0);
// The weights of each side in a round
export const WEIGHTS = 4;
export const SPINS = 3;

// gutter = over the edge, short = taken away, because it did not pass the first line of the far end
export interface Stone {
  team: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  state: 'in' | 'gutter' | 'short';
}

// A throw in whole numbers: the place, the speed and the spin (-3 bends left the most, 3 right the most)
export type Shot = [x: number, y: number, vx: number, vy: number, spin: number];

// hit = two weights met with this force, gutter = the first one fell over the edge
export type Tell = (what: 'hit' | 'gutter', a: Stone, b: Stone | null, force: number) => void;

const length = (x: number, y: number) => Math.sqrt(x * x + y * y);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// ---------- A throw ----------
// Where the hand may let go of a weight
export const PLACE = { side: 1.72, near: 0.5 } as const;

export function throwOf(x: number, y: number, vx: number, vy: number, spin: number): Shot {
  const speed = length(vx, vy);
  const k = speed > PHYSICS.top ? PHYSICS.top / speed : 1;
  return [
    Math.round(clamp(x, -PLACE.side, PLACE.side) * 1000), Math.round(clamp(y, PLACE.near, TABLE.foul) * 1000),
    Math.round(vx * k * 1000), Math.round(Math.max(0, vy * k) * 1000), clamp(Math.round(spin), -SPINS, SPINS),
  ];
}

// Whether the numbers that a device sent are a throw that throwOf could have made
export const isPossible = ([x, y, vx, vy, spin]: Shot) =>
  Math.abs(x) <= PLACE.side * 1000 && y >= PLACE.near * 1000 && y <= TABLE.foul * 1000 && vy >= 0
  && length(vx, vy) <= PHYSICS.top * 1000 + 1 && Math.abs(spin) <= SPINS;

export const stoneOf = (team: Team, [x, y, vx, vy, spin]: Shot): Stone =>
  ({ team, x: x / 1000, y: y / 1000, vx: vx / 1000, vy: vy / 1000, spin: spin * PHYSICS.turn, state: 'in' });

export const copyOf = (stones: readonly Stone[]): Stone[] =>
  stones.map(({ team, x, y, vx, vy, spin, state }) => ({ team, x, y, vx, vy, spin, state }));

// The speed that takes a weight this far on a flat board
export const speedFor = (distance: number) => Math.sqrt(2 * PHYSICS.drag * Math.max(0, distance));

// Where a weight stops that goes straight ahead with this speed
export function stopsAt(speed: number, from: number): number {
  const flat = from + (speed * speed) / (2 * PHYSICS.drag);
  const up = TABLE.end - PHYSICS.ends;
  return flat <= up ? flat : up + ((flat - up) * PHYSICS.drag) / (PHYSICS.drag + PHYSICS.rise);
}

// ---------- The slide ----------
const middle = TABLE.end / 2;
function inwards({ x, y }: Stone) {
  const t = (y - middle) / middle;
  return PHYSICS.hollow * (1 + PHYSICS.deeper * t * t) * x;
}
const uphill = (y: number) => (y > TABLE.end - PHYSICS.ends ? PHYSICS.rise : y < PHYSICS.ends ? -PHYSICS.rise : 0);

function roll(s: Stone) {
  const speed = length(s.vx, s.vy);
  const slow = PHYSICS.drag * STEP;
  if (speed <= slow) {
    s.vx = 0; s.vy = 0; s.spin = 0;
    return false;
  }
  // The rim of a weight that spins rubs the board sideways as well. That pushes the weight to the side and slows the
  // spin down, the more the slower the weight goes compared with its rim. So the spin and the speed run out together,
  // and the path bends most of all near its end.
  const ux = s.vx / speed;
  const uy = s.vy / speed;
  const rim = s.spin * PHYSICS.size;
  const rub = slow / length(speed, rim);
  const side = PHYSICS.bend * rim * rub;
  s.vx += -ux * slow + uy * side - inwards(s) * STEP;
  s.vy += -uy * slow - ux * side - uphill(s.y) * STEP;
  s.spin -= s.spin * rub;
  s.x += s.vx * STEP;
  s.y += s.vy * STEP;
  return true;
}

const move = (s: Stone, time: number) => { s.x += s.vx * time; s.y += s.vy * time; };

// Returns true if the two weights hit each other
function collide(a: Stone, b: Stone, tell?: Tell): boolean {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let d = length(dx, dy);
  const min = 2 * PHYSICS.size;
  if (d >= min || d === 0) return false;
  // They met somewhere within this step. Both go back to that moment, so that a fast hit leaves in the same direction
  // as a slow one.
  const wx = a.vx - b.vx;
  const wy = a.vy - b.vy;
  const w = wx * wx + wy * wy;
  const near = dx * wx + dy * wy;
  let back = 0;
  if (near > 0) {
    back = Math.min(STEP, (Math.sqrt(near * near + w * (min * min - d * d)) - near) / w);
    move(a, -back);
    move(b, -back);
    dx = b.x - a.x;
    dy = b.y - a.y;
    d = length(dx, dy);
  }
  const nx = dx / d;
  const ny = dy / d;
  if (d < min) {
    const gap = (min - d) / 2;
    a.x -= nx * gap; a.y -= ny * gap;
    b.x += nx * gap; b.y += ny * gap;
  }
  const meet = wx * nx + wy * ny;
  if (meet > 0) {
    const push = (meet * (1 + PHYSICS.bounce)) / 2;
    // The rims rub against each other: a weight that spins throws the other one to the side and is thrown to the other
    // side itself. A weight that bends to the right turns to the left, as a glass does on a table.
    const tx = -ny;
    const ty = nx;
    const rub = wx * tx + wy * ty + PHYSICS.size * (a.spin + b.spin);
    const most = PHYSICS.grip * push;
    const along = clamp(rub / 6, -most, most);
    a.vx -= push * nx + along * tx; a.vy -= push * ny + along * ty;
    b.vx += push * nx + along * tx; b.vy += push * ny + along * ty;
    a.spin -= (2 * along) / PHYSICS.size;
    b.spin -= (2 * along) / PHYSICS.size;
  }
  move(a, back);
  move(b, back);
  if (meet <= 0) return false;
  tell?.('hit', a, b, meet);
  return true;
}

// Moves the weights by one step. Returns whether something still moves.
export function step(stones: readonly Stone[], tell?: Tell): boolean {
  let moving = false;
  for (const s of stones) if (s.state === 'in' && (s.vx !== 0 || s.vy !== 0) && roll(s)) moving = true;
  for (const [i, a] of stones.entries()) {
    if (a.state !== 'in') continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j]!;
      if (b.state === 'in' && collide(a, b, tell)) moving = true;
    }
  }
  for (const s of stones) {
    if (s.state !== 'in' || (s.x <= TABLE.side && s.x >= -TABLE.side && s.y <= TABLE.end && s.y >= 0)) continue;
    s.state = 'gutter';
    tell?.('gutter', s, null, 0);
  }
  return moving;
}

// A weight has to be past the first line of the far end, or it is taken away
const tooShort = (s: Stone) => s.state === 'in' && s.y - PHYSICS.size < TABLE.one;
export function takeShortOnes(stones: readonly Stone[]) {
  for (const s of stones) if (tooShort(s)) s.state = 'short';
}

// No throw lasts longer than this
export const MOST_STEPS = 4000;
export function settle(stones: readonly Stone[], tell?: Tell) {
  let steps = 0;
  while (step(stones, tell) && steps < MOST_STEPS) steps++;
  takeShortOnes(stones);
}

// ---------- The points ----------
// A weight that hangs over the end is worth 4
export const hangs = (s: Stone) => s.state === 'in' && s.y + PHYSICS.size > TABLE.end;

// A weight has to be wholly over a line, or it is worth the smaller number
export function worthOf(s: Stone): number {
  if (s.state !== 'in' || tooShort(s)) return 0;
  if (hangs(s)) return 4;
  const back = s.y - PHYSICS.size;
  return back >= TABLE.three ? 3 : back >= TABLE.two ? 2 : 1;
}

export interface Count<S extends Stone = Stone> {
  // Null: nobody scores
  team: Team | null;
  points: number;
  // The weights that count, the best one first
  stones: S[];
}

// Only the side with the weight nearest the end scores, and only for the weights that are ahead of the best one of the
// other side
export function count<S extends Stone>(stones: readonly S[]): Count<S> {
  const best = [0, 0];
  for (const s of stones) if (worthOf(s) && s.y > best[s.team]!) best[s.team] = s.y;
  const [a, b] = best as [number, number];
  if (a === b) return { team: null, points: 0, stones: [] };
  const team = a > b ? 0 : 1;
  const counting = stones.filter(s => s.team === team && worthOf(s) && s.y > Math.min(a, b)).sort((p, q) => q.y - p.y);
  return { team, points: counting.reduce((sum, s) => sum + worthOf(s), 0), stones: counting };
}

// One throw from the beginning to the end. The weights keep their places in the list, and the thrown one is the last.
export interface Played {
  stones: Stone[];
  // How many weights of the other side, and own ones, the throw knocked over the edge
  knocked: number;
  lost: number;
  // The weight that came to hang over the end
  hanger: number | null;
}

export function play(before: readonly Stone[], team: Team, shot: Shot): Played {
  const thrown = stoneOf(team, shot);
  const stones = [...copyOf(before), thrown];
  const hit = new Set<Stone>();
  settle(stones, (what, a, b) => { if (what === 'hit' && b) hit.add(a).add(b); });
  const gone = stones.filter(s => s !== thrown && s.state === 'gutter' && hit.has(s));
  const hanger = stones.findIndex((s, i) => hangs(s) && !(before[i] && hangs(before[i])));
  return {
    stones,
    knocked: gone.filter(s => s.team !== team).length,
    lost: gone.filter(s => s.team === team).length,
    hanger: hanger < 0 ? null : hanger,
  };
}

// ---------- The game ----------
export const SHUFFLEBOARD_PLAYERS = 2;
// The points that win. The server accepts only these, and the settings view shows the same ones.
export const TARGETS = [7, 15, 21];
// How well the bot plays
export const BOT_LEVELS = ['easy', 'fair', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export interface ShuffleboardSettings {
  target: number;
  level: BotLevel;
}

// What a side has done in the game, for the results and the statistics
export interface Tally {
  best: number;
  knocked: number;
  hangers: number;
}

// The table between two throws
export interface TableState {
  // How many weights have been thrown in the whole game: the number of the next throw
  index: number;
  round: number;
  // Who began the round, and whose turn it is
  first: Team;
  team: Team;
  stones: Stone[];
  score: [number, number];
}

// A throw as the players hear of it. The server has counted it to the end.
export interface Thrown {
  index: number;
  team: Team;
  shot: Shot;
  // Otto threw it: in its own turn, or for a player who was away or ran out of time
  byOtto: boolean;
  // Where the weights came to rest
  stones: Stone[];
  // The points of the round, if this was its last weight
  round: { team: Team | null; points: number } | null;
  // The table for the next throw. Null: the game is over.
  next: TableState | null;
}

// The throws are numbered from one game to the next, so that a late message never belongs to a wrong game
export const newTable = (first: Team, index: number): TableState => ({ index, round: 1, first, team: first, stones: [], score: [0, 0] });
const newTally = (): Tally => ({ best: 0, knocked: 0, hangers: 0 });
export const newTallies = (): [Tally, Tally] => [newTally(), newTally()];

// What a throw does to the game: the throw as the players hear of it, the next table, and what the sides have done so far
export function throwOn(table: TableState, before: readonly [Tally, Tally], shot: Shot, target: number, byOtto: boolean): { thrown: Thrown; table: TableState; tally: [Tally, Tally] } {
  const { index, team } = table;
  const { stones, knocked, hanger } = play(table.stones, team, shot);
  const tally: [Tally, Tally] = [{ ...before[0] }, { ...before[1] }];
  tally[team].knocked += knocked;
  if (hanger !== null) tally[stones[hanger]!.team].hangers += 1;
  if (stones.length < WEIGHTS * 2) {
    const next = { ...table, index: index + 1, team: other(team), stones };
    return { thrown: { index, team, shot, byOtto, stones, round: null, next }, table: next, tally };
  }

  const { team: scorer, points } = count(stones);
  const score: [number, number] = [...table.score];
  if (scorer !== null) {
    score[scorer] += points;
    tally[scorer].best = Math.max(tally[scorer].best, points);
  }
  const over = Math.max(...score) >= target;
  // Whoever scores begins the next round. If nobody does, the last weight goes to the other side.
  const first = scorer ?? other(table.first);
  const next = { index: index + 1, round: table.round + (over ? 0 : 1), first, team: first, stones: over ? stones : [], score };
  return { thrown: { index, team, shot, byOtto, stones, round: { team: scorer, points }, next: over ? null : next }, table: next, tally };
}

export const resultOf = ({ score, round }: TableState, tally: [Tally, Tally]): ShuffleboardResult => ({ winner: score[0] > score[1] ? 0 : 1, score, rounds: round, tally });

export interface TurnClock {
  index: number;
  timeMs: number;
  remainingMs: number;
}

export interface ShuffleboardResult {
  winner: Team;
  score: [number, number];
  rounds: number;
  tally: [Tally, Tally];
}
