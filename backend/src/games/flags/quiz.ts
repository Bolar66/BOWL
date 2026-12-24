import { randomInt } from 'crypto';
import { COUNTRIES, LOOKALIKES, type Country } from './countries';
import { neighbourOptions } from './neighbours';
import { LEVEL_EXTRAS, type Extra, type QuizLevel } from '../../../../shared/flags';

export type { Extra, QuizLevel };

// ---------- Levels ----------
export type AnswerKind = 'choice' | 'write' | 'flagChoice' | 'trueFalse' | 'neighbours';
// Difficulties: reveal = a pixelated flag sharpens, piece = tiles open up, mirror = mirror image. The ids
// reveal and piece are kept so that saved settings still work.
export type DisplayKind = 'normal' | 'reveal' | 'piece' | 'mirror';

export const LEVEL_LABEL: Record<QuizLevel, string> = {
  tourist: 'Tourist',
  backpacker: 'Backpacker',
  globetrotter: 'Globetrotter',
  lottery: 'Lottery',
};

type OptionStyle = 'far' | 'mixed' | 'similar';

interface LevelConfig {
  // The share of questions from each tier (1 = best known … 4 = territories)
  tierWeights: Record<1 | 2 | 3 | 4, number>;
  // The share of multiple choice among the basic question types (the rest are typed)
  choiceShare: number;
  // Extras that a level can have on (at the hardest level the answer is always typed). Wrong options: far =
  // from other continents, mixed = from anywhere but not alike, similar = look-alike flags first (hardest
  // levels only)
  options: OptionStyle;
}

const LEVELS: Record<QuizLevel, LevelConfig> = {
  tourist: { tierWeights: { 1: 1, 2: 0, 3: 0, 4: 0 }, choiceShare: 1, options: 'far' },
  backpacker: { tierWeights: { 1: 0.45, 2: 0.55, 3: 0, 4: 0 }, choiceShare: 0.5, options: 'mixed' },
  globetrotter: { tierWeights: { 1: 0, 2: 0.4, 3: 0.4, 4: 0.2 }, choiceShare: 0, options: 'similar' },
  lottery: { tierWeights: { 1: 0.25, 2: 0.3, 3: 0.3, 4: 0.15 }, choiceShare: 0.5, options: 'similar' },
};

export const DEFAULT_EXTRAS: Record<QuizLevel, Extra[]> = {
  tourist: [],
  backpacker: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse', 'neighbours'],
  globetrotter: ['reveal', 'piece', 'mirror'],
  lottery: ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse', 'neighbours'],
};

export const DEFAULT_HINTS: Record<QuizLevel, number> = { tourist: 0, backpacker: 3, globetrotter: 3, lottery: 3 };

// Answer times: the host sets the times for multiple choice and typing, the others are derived from them
export interface AnswerTimes {
  choiceSeconds: number;
  writeSeconds: number;
}

function timeFor(kind: AnswerKind, times: AnswerTimes): number {
  if (kind === 'write') return times.writeSeconds * 1000;
  if (kind === 'flagChoice') return (times.choiceSeconds + 2) * 1000;
  // First the flag, and then four options of two names
  if (kind === 'neighbours') return (times.choiceSeconds + 5) * 1000;
  if (kind === 'trueFalse') return Math.max(4, Math.round(times.choiceSeconds * 0.6)) * 1000;
  return times.choiceSeconds * 1000;
}
// Extra time for the harder question types. A mirror image is fully visible from the start, so it gets less.
const REVEAL_EXTRA_MS = 5_000;
const MIRROR_EXTRA_MS = 3_000;

const BY_CODE = new Map(COUNTRIES.map(c => [c.code, c]));

export function countryByCode(code: string): Country {
  const country = BY_CODE.get(code);
  if (!country) throw new Error(`Unknown country ${code}`);
  return country;
}

function pick<T>(items: T[]): T {
  return items[randomInt(items.length)]!;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

// ---------- Checking answers ----------

// Case, punctuation, spaces and accents make no difference: "Côte d’Ivoire" = "cotedivoire". Neither do a "the" at
// the start, "&" for "and", or "St" for "Saint".
export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/&/g, ' and ')
    .replace(/\bst\b/g, 'saint')
    .replace(/^\s*the\s/, '')
    .replace(/[^a-z0-9]/g, '');
}

// Edit distance where swapping two adjacent letters (Swedne → Sweden) also counts as one mistake
function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

function acceptedNames(country: Country): string[] {
  return [country.en, country.fi, ...(country.alt ?? [])].map(normalizeName).filter(Boolean);
}

const ALL_NAMES = COUNTRIES.map(c => ({ code: c.code, names: acceptedNames(c) }));

export type Correctness = 'full' | 'half' | 'wrong';

// An exact match with any accepted name = full points. Almost right (one mistake in short names, two in long
// ones) = half, unless the answer is another country's name or closer to it.
export function checkAnswer(code: string, input: string): Correctness {
  const answer = normalizeName(input);
  if (!answer) return 'wrong';
  const correct = acceptedNames(countryByCode(code));
  if (correct.includes(answer)) return 'full';

  let bestOther = Infinity;
  for (const other of ALL_NAMES) {
    if (other.code === code) continue;
    for (const name of other.names) {
      if (name === answer) return 'wrong';
      bestOther = Math.min(bestOther, editDistance(answer, name));
    }
  }

  let best = Infinity;
  let bestName = '';
  for (const name of correct) {
    const d = editDistance(answer, name);
    if (d < best) { best = d; bestName = name; }
  }
  const allowed = bestName.length < 7 ? 1 : 2;
  if (best <= allowed && best < bestOther) return 'half';
  return 'wrong';
}

// ---------- Points ----------
export const FULL_POINTS = 100;
export const MAX_SPEED_BONUS = 50;

export function scoreAnswer(correctness: Correctness, elapsedMs: number, timeMs: number): number {
  if (correctness === 'wrong') return 0;
  const speed = Math.max(0, Math.min(1, 1 - elapsedMs / timeMs));
  const points = FULL_POINTS + Math.round(MAX_SPEED_BONUS * speed);
  return correctness === 'full' ? points : Math.round(points / 2);
}

// ---------- Questions ----------
export interface Question {
  code: string;
  kind: AnswerKind;
  display: DisplayKind;
  // Options for multiple choice, with the correct one shuffled in: country codes, or the neighbours of some country
  // (neighbours.ts)
  options?: string[];
  // The correct option, when it is not the country of the flag
  right?: string;
  // True or false: asks "Is this the flag of <claim>?" (the flag is always code)
  claim?: string;
  timeMs: number;
}

// Wrong options. On hard levels look-alike flags come first, then countries on the same continent. On easy
// levels look-alikes are left out and the options are drawn from all over the world.
function distractors(code: string, pool: Country[], count: number, style: OptionStyle): string[] {
  const country = countryByCode(code);
  const poolCodes = new Set(pool.map(c => c.code));
  const chosen = new Set<string>();
  const add = (candidates: string[]) => {
    for (const c of shuffle(candidates)) {
      if (chosen.size >= count) return;
      if (c !== code && poolCodes.has(c)) chosen.add(c);
    }
  };
  const similar = new Set(LOOKALIKES.filter(group => group.includes(code)).flat());
  if (style === 'similar') {
    add([...similar]);
    add(pool.filter(c => c.continent === country.continent).map(c => c.code));
    add(pool.map(c => c.code));
  } else {
    const distinct = pool.filter(c => !similar.has(c.code));
    if (style === 'far') add(distinct.filter(c => c.continent !== country.continent).map(c => c.code));
    add(distinct.map(c => c.code));
  }
  return [...chosen].slice(0, count);
}

// Mixing the tiers: even on the hardest levels, easier flags come up evenly in between.
function tierSequence(level: QuizLevel, count: number): (1 | 2 | 3 | 4)[] {
  const weights = LEVELS[level].tierWeights;
  const tiers = ([1, 2, 3, 4] as const).filter(t => weights[t] > 0);
  // Questions are divided by weight as evenly as possible, then shuffled
  const total = tiers.reduce((n, t) => n + weights[t], 0);
  const counts = tiers.map(t => ({ t, n: Math.floor((weights[t] / total) * count) }));
  let missing = count - counts.reduce((n, c) => n + c.n, 0);
  for (const c of [...counts].sort((a, b) => weights[b.t] - weights[a.t])) {
    if (missing <= 0) break;
    c.n++;
    missing--;
  }
  // Hard ones (tiers 3–4) are spread between the easy ones, at most two in a row if there are enough easy
  // ones
  const all = shuffle(counts.flatMap(c => Array<1 | 2 | 3 | 4>(c.n).fill(c.t)));
  const easy = all.filter(t => t <= 2);
  const hard = all.filter(t => t >= 3);
  if (easy.length === 0) return all;
  const gaps: (1 | 2 | 3 | 4)[][] = Array.from({ length: easy.length + 1 }, () => []);
  for (const t of hard) {
    const open = gaps.map((g, i) => (g.length < 2 ? i : -1)).filter(i => i >= 0);
    gaps[open.length ? pick(open) : randomInt(gaps.length)]!.push(t);
  }
  return gaps.flatMap((g, i) => (i < easy.length ? [...g, easy[i]!] : g));
}

// Questions are drawn for the level, or in practice from the given flags (practiceCodes)
// The options of the players, and the correct one of them
export const rightOption = (q: Question) => q.right ?? q.code;
export const hasOptions = (q: Question) => q.kind === 'choice' || q.kind === 'flagChoice' || q.kind === 'neighbours';

export function generateQuestions(level: QuizLevel, count: number, extras: Extra[], times: AnswerTimes, practiceCodes?: string[]): Question[] {
  const config = LEVELS[level];
  const enabled = extras.filter(e => LEVEL_EXTRAS[level].includes(e));
  const answerExtras = enabled.filter((e): e is 'flagChoice' | 'trueFalse' | 'neighbours' => e === 'flagChoice' || e === 'trueFalse' || e === 'neighbours');
  const displayExtras = enabled.filter((e): e is 'reveal' | 'piece' | 'mirror' => e === 'reveal' || e === 'piece' || e === 'mirror');
  const levelPool = COUNTRIES.filter(c => config.tierWeights[c.tier] > 0);
  // Wrong options for multiple choice come from the level's own flags and easier ones
  const maxTier = Math.max(...levelPool.map(c => c.tier));
  const optionPool = COUNTRIES.filter(c => c.tier <= Math.max(maxTier, 2));

  const used = new Set<string>();
  const practice = practiceCodes ? shuffle(practiceCodes).map(countryByCode) : null;
  const slots: (Country | 1 | 2 | 3 | 4)[] = practice ?? tierSequence(level, count);
  return slots.map((slot) => {
    let country: Country;
    if (typeof slot === 'object') {
      country = slot;
    } else {
      const candidates = COUNTRIES.filter(c => c.tier === slot && !used.has(c.code));
      country = pick(candidates.length ? candidates : levelPool.filter(c => !used.has(c.code)));
    }
    used.add(country.code);

    let kind: AnswerKind = Math.random() < config.choiceShare ? 'choice' : 'write';
    // An island has no neighbours by land
    const neighbours = answerExtras.includes('neighbours') ? neighbourOptions(country.code, optionPool, config.options) : null;
    const suitable = answerExtras.filter(e => e !== 'neighbours' || neighbours);
    if (suitable.length && Math.random() < 0.3) kind = pick(suitable);
    // The difficulties do not suit a question where the player picks a flag, or needs more than the name of the country
    const display: DisplayKind = kind !== 'flagChoice' && kind !== 'neighbours' && displayExtras.length && Math.random() < 0.3 ? pick(displayExtras) : 'normal';

    const question: Question = { code: country.code, kind, display, timeMs: timeFor(kind, times) + (display === 'mirror' ? MIRROR_EXTRA_MS : display !== 'normal' ? REVEAL_EXTRA_MS : 0) };
    if (kind === 'choice' || kind === 'flagChoice') {
      question.options = shuffle([country.code, ...distractors(country.code, optionPool, 3, config.options)]);
    }
    if (kind === 'neighbours') Object.assign(question, neighbours);
    if (kind === 'trueFalse') {
      question.claim = Math.random() < 0.5 ? country.code : (distractors(country.code, optionPool, 1, config.options)[0] ?? country.code);
    }
    return question;
  });
}

// The "first letter and length" hint: M _ _ _ _ _ _ _ _ _ (spaces and hyphens are shown)
export function letterHint(code: string): string {
  const name = countryByCode(code).en;
  return name.split(' ').map((word, w) =>
    [...word].map((ch, i) => (w === 0 && i === 0) || ch === '-' ? ch : '_').join(' ')
  ).join('   ');
}

// The 50/50 hint: two wrong options are removed
export function fiftyFiftyHint(question: Question): string[] {
  if (!question.options) return [];
  return shuffle(question.options.filter(c => c !== rightOption(question))).slice(0, 2);
}
