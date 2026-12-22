import type { Line } from '../../../shared/speech';
import { answerText } from '../components/trivia/answerText';
import type { TriviaQuestion, TriviaReveal } from '../components/trivia/types';
import { formatNumber } from '../constants/trivia';
import { LINES } from './lines';
import { pick } from './parts';
import type { Person, ScreenState } from './screen';

// A question and its answer in the words of the show

const TRUE_FALSE = ['True', 'False'];

export function questionScreen(q: Pick<TriviaQuestion, 'text' | 'kind' | 'options' | 'stick' | 'clues'>): ScreenState {
  if (q.kind === 'clues') return { title: q.text, clues: q.clues ?? [] };
  if (q.kind === 'number') return { title: q.text, stick: q.stick ?? undefined };
  return { title: q.text, options: q.kind === 'trueFalse' ? TRUE_FALSE : q.options ?? [] };
}

// The question with the right answer, and who chose what
export function answerScreen(r: TriviaReveal, people: readonly Person[]): ScreenState {
  const person = (userId: number) => people.find(p => p.userId === userId);
  const shown = questionScreen(r);
  const { solution, options } = r;
  const picks = (list: string[], chose: (value: TriviaReveal['results'][number]['value'], i: number) => boolean) =>
    list.map((_, i) => (people.length === 1 ? [] : r.results.filter(x => x.value !== null && chose(x.value, i)).flatMap(x => person(x.userId) ?? [])));
  if (r.kind === 'number') {
    const guesses = r.results.flatMap(({ userId, value }) => { const who = person(userId); return who && typeof value === 'number' ? [{ who, value }] : []; });
    return { ...shown, answer: solution as number, guesses };
  }
  if (r.kind === 'trueFalse') return { ...shown, right: [solution ? 0 : 1], picks: picks(TRUE_FALSE, (value, i) => value === (i === 0)) };
  if (r.kind === 'order') {
    return { title: r.text, ranked: (solution as number[]).map((option, i) => ({ name: options![option]!, value: r.values ? formatNumber(r.values.numbers[i]!, r.values.format) : '' })) };
  }
  if (r.kind === 'pick') return { ...shown, right: solution as number[], picks: picks(options!, (value, i) => (value as number[]).includes(i)) };
  return { title: r.text, options: options!, right: [solution as number], picks: picks(options!, (value, i) => value === i) };
}

// What the host says to this player about the answer
export function verdict(r: TriviaReveal, myId: number, alone: boolean): [Line, string] {
  const mine = r.results.find(x => x.userId === myId);
  const right = r.results.filter(x => x.correct).length;
  // A list of things is easier to see on the big screen
  const answer = r.kind === 'order' || r.kind === 'pick' ? '' : answerText(r, r.solution);
  const told = answer && ` The right answer is ${r.kind === 'trueFalse' ? answer.toLowerCase() : answer.replace(/^(A|An|The) /, word => word.toLowerCase())}.`;
  const with_ = (line: Line, more: string): [Line, string] => [line, `${LINES[line]}${more}`];
  if (!mine) return with_('time-up', told);
  const gave = ` +${mine.points}`;
  if (r.kind === 'number' && mine.points > 0) {
    if (mine.correct) return with_('exact', gave);
    return with_(mine.closest && !alone ? 'near' : 'partly', `${told}${gave}`);
  }
  if (mine.correct) return with_(right === r.results.length && right > 2 ? 'everybody-knew' : pick(['right-1', 'right-2', 'right-3'] as const), gave);
  if (mine.points > 0) return with_('partly', gave);
  if (!alone && r.results.every(x => x.points === 0)) return with_('nobody-knew', told);
  if (mine.value === null) return with_('time-up', told);
  return with_(pick(['wrong-1', 'wrong-2'] as const), told);
}
