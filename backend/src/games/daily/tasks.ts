import { DAILY_KINDS, type Credit, type DailyAnswer, type DailyTask } from '../../../../shared/daily';
import { TOPICS, type AnswerValue, type Topic } from '../../../../shared/trivia';
import { COUNTRIES, type Country } from '../flags/countries';
import { checkValue, FULL_POINTS, optionsOf, scoreAnswers, solutionOf } from '../trivia/kinds';
import type { TriviaQuestion } from '../trivia/questions';
import { pickOne, secureRandom, shuffle, type Random } from '../trivia/random';

// The Daily Bowl: drawing the tasks of a day, and checking an answer, as pure functions

// What is kept in the database: which question it is and the order of its options. The answer is looked up from the questions.
export type StoredTask = { kind: 'flag'; code: string; options: string[] } | { kind: Exclude<(typeof DAILY_KINDS)[number], 'flag'>; id: string; options: string[] | null };

// Flags that are neither the best known ones nor small territories
const FLAG_TIERS = [2, 3];
const FLAG_OPTIONS = 4;
// A guess is right when it is off by at most this share of the stick, and partly right by the bigger one
const CLOSE = 0.04;
const NEAR = 0.15;

type Bank = Record<Topic, TriviaQuestion[]>;

function drawFlag(used: ReadonlySet<string>, random: Random): StoredTask {
  const all = COUNTRIES.filter(c => FLAG_TIERS.includes(c.tier));
  const fresh = all.filter(c => !used.has(c.code));
  const country = pickOne(fresh.length ? fresh : all, random);
  // Countries of the same part of the world, so that the flag cannot be guessed from the names alone
  const near = shuffle(COUNTRIES.filter(c => c.code !== country.code && c.tier < 4 && c.continent === country.continent), random).slice(0, FLAG_OPTIONS - 1);
  return { kind: 'flag', code: country.code, options: shuffle([country, ...near], random).map(c => c.code) };
}

const DRAWS = 60;

// Five tasks that are answered in different ways. The four questions have different topics, and nothing comes again while there
// are ones that have not been used.
export function drawTasks(bank: Bank, used: ReadonlySet<string>, random: Random = secureRandom): StoredTask[] {
  const kinds = DAILY_KINDS.filter(kind => kind !== 'flag');
  const all = (topic: Topic, kind: TriviaQuestion['kind']) => bank[topic].filter(q => q.kind === kind);
  const fresh = (topic: Topic, kind: TriviaQuestion['kind']) => all(topic, kind).filter(q => !used.has(q.id));
  // Some topics run out of a kind before others, so the topics are drawn until each of the four has something new
  let topics = shuffle(TOPICS, random);
  for (let i = 0; i < DRAWS && kinds.some((kind, k) => fresh(topics[k]!, kind).length === 0); i++) topics = shuffle(TOPICS, random);
  return [drawFlag(used, random), ...kinds.map((kind, k): StoredTask => {
    const left = fresh(topics[k]!, kind);
    const question = pickOne(left.length ? left : all(topics[k]!, kind), random);
    return { kind, id: question.id, options: optionsOf(question, random) };
  })];
}

export interface Lookup { question: (id: string) => TriviaQuestion | undefined; country: (code: string) => Country; image: (code: string) => string }

export function publicTask(task: StoredTask, look: Lookup): DailyTask {
  if (task.kind === 'flag') {
    return { kind: 'flag', text: 'Which country’s flag is this?', options: task.options.map(code => look.country(code).en), stick: null, ends: null, image: look.image(task.code) };
  }
  const q = look.question(task.id)!;
  return { kind: task.kind, text: q.text, options: task.options, stick: q.kind === 'number' ? q.stick : null, ends: q.kind === 'order' ? q.ends : null, image: null };
}

// Returns null when the value cannot be an answer to this task
export function checkDaily(task: StoredTask, value: unknown, look: Lookup): { value: AnswerValue; credit: Credit } | null {
  if (task.kind === 'flag') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= task.options.length) return null;
    return { value, credit: task.options[value] === task.code ? 2 : 0 };
  }
  const q = look.question(task.id)!;
  const checked = checkValue(q, task.options, value);
  if (checked === null) return null;
  if (q.kind === 'number') {
    const off = Math.abs((checked as number) - q.answer) / (q.stick.max - q.stick.min);
    return { value: checked, credit: off <= CLOSE + 1e-9 ? 2 : off <= NEAR + 1e-9 ? 1 : 0 };
  }
  // The points of the trivia show without the speed: half of them is partly right
  const { correct, points } = scoreAnswers(q, task.options, new Map([[0, { value: checked, elapsedMs: 1 }]]), { timeMs: 1, alone: true }).get(0)!;
  return { value: checked, credit: correct ? 2 : points >= FULL_POINTS / 2 ? 1 : 0 };
}

// The answer with everything that is told after it
export function reveal(task: StoredTask, value: AnswerValue, credit: Credit, look: Lookup): DailyAnswer {
  if (task.kind === 'flag') {
    return { value, credit, solution: task.options.indexOf(task.code), values: null, fact: look.country(task.code).fact ?? null, sources: [], id: null };
  }
  const q = look.question(task.id)!;
  return {
    value, credit, solution: solutionOf(q, task.options), values: q.kind === 'order' ? { numbers: q.items.map(i => i.value), format: q.format } : null,
    fact: q.fact ?? null, sources: q.sources, id: q.id,
  };
}
