import type { AnswerValue } from '../../../../shared/trivia';
import { formatNumber } from '../../constants/trivia';
import type { AnsweredQuestion } from './types';

// The name of a source: the article of Wikipedia, or the site
export function sourceName(address: string): string {
  const { hostname, pathname } = new URL(address);
  if (hostname.endsWith('wikipedia.org') && pathname.startsWith('/wiki/')) return `${decodeURIComponent(pathname.slice(6)).replaceAll('_', ' ')} (Wikipedia)`;
  return hostname.replace(/^www\./, '');
}

// An answer in words: the player's own or the right one
export function answerText({ kind, options, stick }: Pick<AnsweredQuestion, 'kind' | 'options' | 'stick'>, value: AnswerValue | null): string {
  if (value === null) return 'no answer';
  if (kind === 'trueFalse') return value ? 'True' : 'False';
  if (kind === 'number') return formatNumber(value as number, stick ?? {});
  const chosen = Array.isArray(value) ? value : [value as number];
  return chosen.map(i => options?.[i] ?? '').join(', ');
}
