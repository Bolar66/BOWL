import { listNames } from '../../constants/trivia';
import type { TriviaOver, TriviaStanding } from './types';

// How the game ended, from the point of view of one player. A player alone has a score but no winner.
export function triviaResult({ standings }: Pick<TriviaOver, 'standings'>, myUserId: number | undefined): { title: string; winners: TriviaStanding[]; alone: boolean; iWon: boolean } {
  if (standings.length <= 1) return { title: `${(standings[0]?.score ?? 0).toLocaleString('en-GB')} points`, winners: [], alone: true, iWon: false };
  const winners = standings.filter(s => s.placement === 1);
  const iWon = winners.some(w => w.userId === myUserId);
  const title = winners.length === 1 ? (iWon ? 'You win!' : `${winners[0]!.username} wins`)
    : winners.length === standings.length ? 'Draw'
      : iWon ? 'Shared win' : `${listNames(winners.map(w => w.username))} share the win`;
  return { title, winners, alone: false, iWon };
}
