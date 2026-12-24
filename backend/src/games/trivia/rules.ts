import type { QuestionKind, Topic } from '../../../../shared/trivia';
import type { TriviaQuestion } from './questions';
import { pickOne, secureRandom, shuffle, type Random } from './random';

// Trivia quiz: the rules of the game as pure functions: the topics, which questions are asked, and the results. The
// answers and points of each kind of question are in kinds.ts. Nothing here knows about rooms, sockets or timers.

// ---------- Topics ----------
// The topics that rise from the bowl, in a random order. All of them can be chosen, because the players compare
// their pots (pots.ts). Only the topic of the previous question rests, if there are others.
export function offerTopics(available: readonly Topic[], previous: Topic | null, random: Random = secureRandom): Topic[] {
  const others = available.filter(t => t !== previous);
  return shuffle(others.length > 0 ? others : available, random);
}

// ---------- Drawing questions ----------
// The kinds of ten questions. Every game has at least one of each kind.
const KINDS_OF_TEN: readonly QuestionKind[] = [
  'choice', 'choice', 'choice', 'number', 'number', 'number', 'order', 'pick', 'clues', 'trueFalse',
];

export function planKinds(count: number, random: Random = secureRandom): QuestionKind[] {
  const plan: QuestionKind[] = [];
  while (plan.length < count) plan.push(...shuffle(KINDS_OF_TEN, random).slice(0, count - plan.length));
  return shuffle(plan, random);
}

// How familiar a question is to the players of a room
export interface Seen {
  // How many of them have had it
  players: number;
  // How many times in all
  times: number;
}

// Those of the list with the smallest number
export function least<Q>(from: readonly Q[], count: (q: Q) => number): Q[] {
  const counts = from.map(count);
  const lowest = Math.min(...counts);
  return from.filter((_q, i) => counts[i] === lowest);
}

// The most important thing is that the question is new. In this order:
//   1. it has not been asked in this room (when the whole topic has been used, it starts again)
//   2. as few of the players as possible have had it before, and as few times as possible
//   3. it is of the wanted kind
export function drawQuestion(
  questions: readonly TriviaQuestion[],
  kind: QuestionKind,
  used: ReadonlySet<string>,
  seen: ReadonlyMap<string, Seen>,
  random: Random = secureRandom,
): TriviaQuestion {
  if (questions.length === 0) throw new Error('A topic without questions');
  const known = (q: TriviaQuestion) => seen.get(q.id) ?? { players: 0, times: 0 };
  const unused = questions.filter(q => !used.has(q.id));
  const newest = least(least(unused.length > 0 ? unused : questions, q => known(q).players), q => known(q).times);
  const wanted = newest.filter(q => q.kind === kind);
  return pickOne(wanted.length > 0 ? wanted : newest, random);
}

// ---------- Results ----------
export interface Ranked { score: number; correct: number; answerMs: number }

// The best score first. Equal scores share the same place.
export function rank<P extends Ranked>(players: readonly P[]): (P & { placement: number })[] {
  return [...players]
    .sort((a, b) => b.score - a.score || b.correct - a.correct || a.answerMs - b.answerMs)
    .map((p, _i, sorted) => ({ ...p, placement: sorted.findIndex(o => o.score === p.score) + 1 }));
}

// The topic with the best average points, or null if no points were won
export function bestTopic(rounds: readonly { topic: Topic; points: number }[]): Topic | null {
  const byTopic = new Map<Topic, number[]>();
  for (const r of rounds) byTopic.set(r.topic, [...(byTopic.get(r.topic) ?? []), r.points]);
  const averages = [...byTopic].map(([topic, points]) => ({ topic, average: points.reduce((s, p) => s + p, 0) / points.length }));
  const best = averages.sort((a, b) => b.average - a.average)[0];
  return best && best.average > 0 ? best.topic : null;
}
