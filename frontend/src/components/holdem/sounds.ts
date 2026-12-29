import { standingsOf, type News } from '../../../../shared/holdem';
import { duckMusic } from '../../constants/audioEngine';
import { haptic } from '../../constants/players';
import { crowdFx, flagFx, sfx, tone } from '../../constants/sound';
import type { HoldemRoom } from './types';

const later = (ms: number, play: () => void) => { if (ms > 0) setTimeout(play, ms); else play(); };
const CARD_MS = 130;
const FLOP_MS = 130;
// A pot of so many big blinds makes the hall cheer
const BIG_POT = 30;

// Ceramic chips that land on each other
function clink(count: number, at = 0) {
  for (let i = 0; i < count; i++) later(at + i * 55, () => {
    tone(3300 - (i % 3) * 330, 2500 - (i % 3) * 260, 0.045, { type: 'triangle', volume: 0.09 });
    tone(5200 - (i % 2) * 500, 4700, 0.03, { type: 'sine', volume: 0.05, delay: 0.004 });
  });
}
// Two knocks on the table for a check
const knock = () => [0, 0.12].forEach(delay => tone(170, 120, 0.09, { type: 'sine', volume: 0.22, delay }));

function playNews(item: News, now: HoldemRoom, myId: number) {
  switch (item.kind) {
    case 'blinds': clink(2, 120); return;
    case 'act':
      if (item.act === 'fold') sfx.flip();
      else if (item.act === 'check') knock();
      else if (item.act === 'call') clink(3);
      else if (item.act === 'all in') { clink(9); later(300, flagFx.whoosh); later(500, () => crowdFx.cheer(0.3)); } else clink(5);
      return;
    case 'cards': item.cards.forEach((_, i) => later(i * FLOP_MS + 120, sfx.pick)); return;
    case 'show': if (item.name !== null) sfx.flip(); return;
    case 'win': {
      const mine = item.win.by === myId;
      const big = item.win.name !== null && item.win.amount >= (now.game?.blinds.big ?? 0) * BIG_POT;
      clink(8, 200);
      if (mine) later(250, () => { haptic([20, 40, 70]); sfx.win(); if (big) crowdFx.roundWin(1); });
      else if (big) later(250, () => crowdFx.otherWin());
      return;
    }
    case 'out': if (item.by === myId) later(700, () => { haptic([30, 40, 30]); sfx.lose(); }); return;
    case 'stack': clink(4); return;
    case 'back': clink(1);
  }
}

// What a change in the game sounds and feels like. fresh has only the things that have not been heard yet.
export function playHoldem(before: HoldemRoom, now: HoldemRoom, fresh: readonly News[], myId: number) {
  if (now.phase === 'deal' && before.phase !== 'deal') for (let i = 0; i < Math.min(8, (now.game?.dealt.length ?? 0) * 2); i++) later(200 + i * CARD_MS, sfx.flip);
  // The bets are pushed together to the middle
  const bet = Object.values(before.game?.bets ?? {}).some(amount => amount > 0);
  if (now.phase === 'board' && before.phase === 'bet' && bet) clink(4, 160);
  for (const item of fresh) playNews(item, now, myId);
  if (now.phase === 'over' && before.phase !== 'over' && now.game) {
    const won = standingsOf(now.game.scores, now.game.out).some(({ userId, place }) => userId === myId && place === 1);
    if (won) { haptic([60, 50, 60, 50, 140]); sfx.gameWin(); }
    duckMusic(0.2, 5);
    later(won ? 900 : 200, () => crowdFx.gameWin());
    return;
  }
  if (now.game?.turn === myId && before.game?.turn !== myId) later(fresh.length > 0 ? 350 : 0, () => { haptic(20); sfx.roundStart(); });
}
