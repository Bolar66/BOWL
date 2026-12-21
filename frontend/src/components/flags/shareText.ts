import { LEVEL_BY_VALUE } from '../../constants/flags';
import { SHARE_SQUARE } from './resultIcons';
import type { FlagOver } from './types';

// Tuloksen jakoteksti: taso, pisteet ja värillinen ruutu jokaisesta lipusta
export function shareText(over: FlagOver, myUserId?: number) {
  const me = over.standings.find(s => s.userId === myUserId);
  const level = LEVEL_BY_VALUE[over.level];
  const squares = over.summary.map(q => SHARE_SQUARE[q.results.find(r => r.userId === myUserId)?.correctness ?? 'none']);
  const rows: string[] = [];
  for (let i = 0; i < squares.length; i += 10) rows.push(squares.slice(i, i + 10).join(''));
  return `BOWL Lippuvisa ${level.emoji} ${level.label}\n${(me?.score ?? 0).toLocaleString('fi-FI')} p · ${me?.correct ?? 0}/${over.count} oikein\n${rows.join('\n')}\n${window.location.origin}/lippu`;
}
