import { LEVEL_BY_VALUE } from '../../constants/flags';
import { SHARE_SQUARE } from './shareSquares';
import type { FlagOver } from './types';

// The text for sharing a result: level, points and a coloured square for each flag
export function shareText(over: FlagOver, myUserId?: number) {
  const me = over.standings.find(s => s.userId === myUserId);
  const level = LEVEL_BY_VALUE[over.level];
  const squares = over.summary.map(q => SHARE_SQUARE[q.results.find(r => r.userId === myUserId)?.correctness ?? 'none']);
  const rows: string[] = [];
  for (let i = 0; i < squares.length; i += 10) rows.push(squares.slice(i, i + 10).join(''));
  return `BOWL Flag Quiz ${level.emoji} ${level.label}\n${(me?.score ?? 0).toLocaleString('en-GB')} points, ${me?.correct ?? 0}/${over.count} right\n${rows.join('\n')}\n${window.location.origin}/flag-quiz`;
}
