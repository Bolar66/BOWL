import type { AnswerValue, NumberFormat, QuestionKind, Stick } from './trivia';

// The Daily Bowl: the same five tasks for everyone each day, and only one try

// Every task is answered in a different way, always in this order
export const DAILY_KINDS = ['flag', 'choice', 'number', 'pick', 'order'] as const;
export type DailyKind = (typeof DAILY_KINDS)[number];
export const DAILY_TASKS = DAILY_KINDS.length;

// 0 = wrong, 1 = partly right, 2 = right
export type Credit = 0 | 1 | 2;

// A task as it is asked, without the answer
export interface DailyTask {
  kind: DailyKind;
  text: string;
  options: string[] | null;
  stick: Stick | null;
  ends: [string, string] | null;
  // The address of the flag
  image: string | null;
}

// What is told after the answer
export interface DailyAnswer {
  value: AnswerValue;
  credit: Credit;
  solution: AnswerValue;
  // The numbers behind the right order, from the first to the last
  values: { numbers: number[]; format: NumberFormat } | null;
  fact: string | null;
  sources: string[];
  // The question of the trivia show, for telling that something is wrong with it
  id: string | null;
}

export interface DailyFriend { userId: number; username: string; avatarEmoji: string | null; avatarColor: string | null; avatarImage: string | null; credits: Credit[]; isMe: boolean }

export interface Daily {
  // The date in Finland, e.g. 2026-12-24
  day: string;
  tasks: DailyTask[];
  answers: DailyAnswer[];
  // Days in a row, today included if it is done
  streak: number;
  nextInMs: number;
  // Everyone of the friends who has done today. Only for a player who has done it too.
  friends: DailyFriend[] | null;
}

export const kindOfQuestion = (kind: DailyKind): QuestionKind => (kind === 'flag' ? 'choice' : kind);

const MARKS = ['⬛', '🟨', '🟩'] as const;
export const marksOf = (credits: readonly Credit[]) => credits.map(c => MARKS[c]).join('');
export const rightOnes = (credits: readonly Credit[]) => credits.filter(c => c === 2).length;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dateText(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return `${date} ${MONTHS[month! - 1]}`;
}

// The result for a friend: how it went, but not a word about the answers
export const shareDaily = (day: string, credits: readonly Credit[], url: string) => `Daily Bowl, ${dateText(day)}: ${rightOnes(credits)}/${DAILY_TASKS}\n${marksOf(credits)}\n${url}`;
