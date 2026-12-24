// How a person plays rock-paper-scissors: what the next hand is likely to be, and which habits show. The bowl of the
// practice game uses it to guess, and the profile to tell how you play. The idea is from a published study
// (arXiv:2003.06769), where many simple models with different memories, of which the best one lately is believed, beat almost
// everybody in 300 rounds. This file has no dependencies: it runs on the server, and in the browser when there is no
// connection.

export const HANDS = ['rock', 'paper', 'scissors'] as const;
export type Hand = (typeof HANDS)[number];
export type Outcome = 'win' | 'loss' | 'draw';
export interface Move { hand: Hand; outcome: Outcome }

export const isHand = (value: unknown): value is Hand => HANDS.includes(value as Hand);
// rock → paper → scissors → rock: the next one always beats this one
export const handAfter = (hand: Hand, steps = 1): Hand => HANDS[(HANDS.indexOf(hand) + steps) % 3]!;
export const outcomeOf = (mine: Hand, theirs: Hand): Outcome => (mine === theirs ? 'draw' : mine === handAfter(theirs) ? 'win' : 'loss');

// ---------- Guessing ----------

// What a reader looks at: the last hands of the person, how the last rounds went, both hands of the last rounds, or only which
// hand is the favourite
export interface Look { at: 'hands' | 'results' | 'both' | 'favourite'; rounds: number }

interface Reader { look: Look; seen: Map<string, number[]>; hits: number[]; guess: Hand | null }

const LOOKS: Look[] = [
  ...[1, 2, 3, 4].flatMap((rounds): Look[] => [{ at: 'hands', rounds }, { at: 'results', rounds }]),
  { at: 'both', rounds: 1 }, { at: 'both', rounds: 2 }, { at: 'favourite', rounds: 0 },
];
// How many of the last guesses tell how good a reader is now, and how much less an older one weighs
const FOCUS = 7;
const FADE = 0.88;
// Old habits are forgotten little by little
const FORGET = 0.93;
// A reader has to be at least this good before it is believed
const TRUSTED = 0.6;

export function createReader(random: () => number = Math.random) {
  const moves: Move[] = [];
  const readers = LOOKS.map((look): Reader => ({ look, seen: new Map(), hits: [], guess: null }));

  // The same situation has the same key
  const keyOf = ({ at, rounds }: Look) => (at === 'favourite' ? '' : moves.slice(-rounds)
    .map(m => (at === 'hands' ? m.hand : at === 'results' ? m.outcome : `${m.hand}-${m.outcome}`)).join());
  function guessOf({ seen, look }: Reader): Hand | null {
    const counts = seen.get(keyOf(look));
    if (!counts) return null;
    const top = Math.max(...counts);
    const best = HANDS.filter((_, i) => counts[i] === top);
    return best.length === HANDS.length ? null : best[Math.floor(random() * best.length)]!;
  }
  const skill = ({ hits }: Reader) => hits.slice(-FOCUS).reduce((sum, hit, i, last) => sum + hit * FADE ** (last.length - 1 - i), 0);

  return {
    moves: moves as readonly Move[],
    // What the person plays next, and what was looked at. Null when there is nothing to go by yet.
    guess(): { hand: Hand; look: Look } | null {
      for (const r of readers) r.guess = guessOf(r);
      const best = readers.filter(r => r.guess).sort((a, b) => skill(b) - skill(a))[0];
      return best?.guess && skill(best) >= TRUSTED ? { hand: best.guess, look: best.look } : null;
    },
    // Tells what the person really played
    learn(move: Move) {
      for (const r of readers) {
        if (r.guess) r.hits.push(r.guess === move.hand ? 1 : -0.5);
        const key = keyOf(r.look);
        const counts = (r.seen.get(key) ?? [0, 0, 0]).map(n => n * FORGET);
        counts[HANDS.indexOf(move.hand)]! += 1;
        r.seen.set(key, counts);
      }
      moves.push(move);
    },
  };
}

// ---------- Habits ----------

// share: how often it happens. luck: how often it would happen by plain luck. all: how many times it could have happened.
export interface Habit {
  what: 'favourite' | 'same' | 'up' | 'down' | 'change';
  hand?: Hand;
  after?: Outcome;
  share: number;
  luck: number;
  all: number;
}

// Many things are looked at, so one of them has to be very odd before it is told: this many standard deviations from what
// plain luck would give
const ODD = 2.6;
const FEWEST = 5;

// Each list is one game: a hand never follows a hand of another game. The oddest habit is first.
export function habitsOf(games: readonly (readonly Move[])[]): Habit[] {
  const found: (Habit & { odd: number })[] = [];
  const add = (habit: Omit<Habit, 'share' | 'all'>, times: number, all: number) => {
    if (all < FEWEST) return;
    const share = times / all;
    const odd = (share - habit.luck) / Math.sqrt((habit.luck * (1 - habit.luck)) / all);
    if (odd > ODD) found.push({ ...habit, share, all, odd });
  };
  const moves = games.flat();
  for (const hand of HANDS) add({ what: 'favourite', hand, luck: 1 / 3 }, moves.filter(m => m.hand === hand).length, moves.length);
  const pairs = games.flatMap(game => game.slice(1).map((next, i) => ({ from: game[i]!, to: next.hand })));
  for (const after of ['loss', 'win', 'draw'] as const) {
    const those = pairs.filter(p => p.from.outcome === after);
    for (const [what, steps] of [['same', 0], ['up', 1], ['down', 2]] as const) {
      add({ what, after, luck: 1 / 3 }, those.filter(p => p.to === handAfter(p.from.hand, steps)).length, those.length);
    }
  }
  add({ what: 'change', luck: 2 / 3 }, pairs.filter(p => p.to !== p.from.hand).length, pairs.length);
  return found.sort((a, b) => b.odd - a.odd).map(({ odd: _odd, ...habit }) => habit);
}

// ---------- How a person plays, for the profile ----------

export interface PlayingStyle {
  rounds: number;
  // How large a part of the hands the bowl would have guessed. Null when there are too few rounds to tell.
  readable: number | null;
  habits: Habit[];
}
export const ROUNDS_FOR_STYLE = 30;

export function styleOf(games: readonly (readonly Move[])[]): PlayingStyle {
  const rounds = games.reduce((n, game) => n + game.length, 0);
  if (rounds < ROUNDS_FOR_STYLE) return { rounds, readable: null, habits: [] };
  let [right, all] = [0, 0];
  // It learns through all of the games. A tie between two hands is not left to luck, so that the number stays the same.
  const reader = createReader(() => 0);
  for (const move of games.flat()) {
    const guess = reader.guess();
    if (guess) { all++; if (guess.hand === move.hand) right++; }
    reader.learn(move);
  }
  return { rounds, readable: all >= ROUNDS_FOR_STYLE / 2 ? right / all : null, habits: habitsOf(games).slice(0, 3) };
}

// ---------- The practice game ----------

export const PRACTICE_ROUNDS = 30;

// The seal of a hand is told before the player picks, and the hand and the salt after it. Whoever has the seal can check that
// the hand was not changed. Null where the browser has no cryptography (a page without https).
export async function sealOf(hand: Hand, salt: string): Promise<string | null> {
  const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(`${hand}:${salt}`));
  return hexOf(new Uint8Array(digest));
}
const hexOf = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');

export interface PracticeReply {
  round: number;
  // The hand of the player that was counted. If its answer was lost on the way, the player may have picked another one after it.
  mine: Hand;
  // The hand of the bowl, and the salt that opens its seal
  hand: Hand;
  salt: string;
  outcome: Outcome;
  // What the bowl believed that the player would pick, and why
  guess: { hand: Hand; look: Look } | null;
  // The seal of the next hand, or how the whole game went
  seal: string | null;
  end: PracticeEnd | null;
}
export interface PracticeEnd { won: number; lost: number; habits: Habit[] }

export async function createPractice(random: () => number = Math.random) {
  const reader = createReader(random);
  const lock = async () => {
    const guess = reader.guess();
    // It plays what beats the guess, or plain luck
    const hand = guess ? handAfter(guess.hand) : HANDS[Math.floor(random() * HANDS.length)]!;
    const salt = hexOf(globalThis.crypto.getRandomValues(new Uint8Array(16)));
    return { guess, hand, salt, seal: await sealOf(hand, salt) };
  };
  let locked = await lock();
  return {
    moves: reader.moves,
    get seal() { return locked.seal; },
    async play(mine: Hand): Promise<PracticeReply> {
      const { hand, salt, guess } = locked;
      const outcome = outcomeOf(mine, hand);
      reader.learn({ hand: mine, outcome });
      const { moves } = reader;
      const over = moves.length === PRACTICE_ROUNDS;
      if (!over) locked = await lock();
      const count = (what: Outcome) => moves.filter(m => m.outcome === what).length;
      return {
        round: moves.length, mine, hand, salt, outcome, guess, seal: over ? null : locked.seal,
        end: over ? { won: count('win'), lost: count('loss'), habits: habitsOf([moves]).slice(0, 2) } : null,
      };
    },
  };
}
export type Practice = Awaited<ReturnType<typeof createPractice>>;

// A game in the database is one letter for each round: the hand, and how it went (R = rock and a win, r = a loss, 1 = a draw)
const LETTERS: Record<Outcome, string> = { win: 'RPS', loss: 'rps', draw: '123' };
export const packMoves = (moves: readonly Move[]) => moves.map(m => LETTERS[m.outcome][HANDS.indexOf(m.hand)]).join('');
export const unpackMoves = (text: string): Move[] => [...text].flatMap(letter => (Object.keys(LETTERS) as Outcome[])
  .flatMap(outcome => { const i = LETTERS[outcome].indexOf(letter); return i < 0 ? [] : [{ hand: HANDS[i]!, outcome }]; }));
