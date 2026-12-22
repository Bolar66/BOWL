import type { NumberFormat, Stick, Topic } from '../../../../../shared/trivia';

// A question of the trivia quiz. Every answer has a source, so that it can be checked again later. The id never
// changes: the questions that a player has already seen are remembered by it.
interface Base {
  id: string;
  topic: Topic;
  text: string;
  sources: string[];
  // One sentence that is shown with the correct answer
  fact?: string;
}

// One correct answer and three wrong ones. The order is shuffled for every game.
export interface ChoiceQuestion extends Base {
  kind: 'choice';
  answer: string;
  wrong: [string, string, string];
}

// The answer is a number on a measuring stick, and the closest guess gets a bonus
export interface NumberQuestion extends Base {
  kind: 'number';
  answer: number;
  stick: Stick;
}

// Four things in the correct order. The numbers that decide the order are shown only at the reveal.
export interface OrderQuestion extends Base {
  kind: 'order';
  items: { name: string; value: number }[];
  // What the two ends mean, e.g. "oldest" and "newest"
  ends: [string, string];
  format: NumberFormat;
}

// Six things, of which two or three are right
export interface PickQuestion extends Base {
  kind: 'pick';
  right: string[];
  wrong: string[];
}

// Three clues from the hardest to the easiest, and the options of a multiple choice question
export interface CluesQuestion extends Base {
  kind: 'clues';
  clues: [string, string, string];
  answer: string;
  wrong: [string, string, string];
}

export interface TrueFalseQuestion extends Base {
  kind: 'trueFalse';
  answer: boolean;
}

export type TriviaQuestion = ChoiceQuestion | NumberQuestion | OrderQuestion | PickQuestion | CluesQuestion | TrueFalseQuestion;

// A question in the file of its topic: the topic comes from the file, and the id is unique within it
type Draft<Q> = Q extends unknown ? Omit<Q, 'topic'> : never;
export type QuestionDraft = Draft<TriviaQuestion>;

// Short ways to write a question, one line each. One source is enough when it covers the whole answer.
type Sources = string | string[];
type Three = [string, string, string];
const list = (sources: Sources) => (Array.isArray(sources) ? sources : [sources]);

export function choice(id: string, text: string, answer: string, wrong: Three, sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'choice', text, answer, wrong, sources: list(sources), fact };
}

export function year(id: string, text: string, answer: number, [min, max]: [number, number], sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'number', text, answer, stick: { min, max, step: 1, year: true }, sources: list(sources), fact };
}

export function amount(id: string, text: string, answer: number, stick: Omit<Stick, 'step' | 'year'> & { step?: number }, sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'number', text, answer, stick: { step: 1, ...stick }, sources: list(sources), fact };
}

export function order(id: string, text: string, ends: [string, string], items: [string, number][], format: NumberFormat, sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'order', text, ends, items: items.map(([name, value]) => ({ name, value })), format, sources: list(sources), fact };
}

export function pick(id: string, text: string, right: string[], wrong: string[], sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'pick', text, right, wrong, sources: list(sources), fact };
}

export function clues(id: string, text: string, hints: Three, answer: string, wrong: Three, sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'clues', text, clues: hints, answer, wrong, sources: list(sources), fact };
}

export function trueFalse(id: string, text: string, answer: boolean, sources: Sources, fact?: string): QuestionDraft {
  return { id, kind: 'trueFalse', text, answer, sources: list(sources), fact };
}
