import { standingsOf, type News } from '../../../../shared/fiftyTwo';
import { duckMusic } from '../../constants/audioEngine';
import { haptic } from '../../constants/players';
import { crowdFx, flagFx, sfx, tone } from '../../constants/sound';
import type { FiftyTwoRoom } from './types';
import { taskOf } from './words';

const later = (ms: number, play: () => void) => { if (ms > 0) setTimeout(play, ms); else play(); };
const CARD_MS = 130;

function playNews(item: News, at: number, myId: number) {
  switch (item.kind) {
    case 'swap': for (let i = 0; i < Math.min(3, item.count); i++) later(at + i * 60, sfx.flip); return;
    // Two knocks on the table for a pass, and a small bell for a hand
    case 'say':
      if (item.pass) later(at, () => [0, 0.12].forEach(delay => tone(170, 120, 0.09, { type: 'sine', volume: 0.22, delay })));
      else later(at, () => tone(1046, 1040, 0.45, { type: 'sine', volume: 0.13 }));
      return;
    case 'play': later(at + 260, sfx.pick); return;
    case 'take': later(at, () => { flagFx.whoosh(); if (item.by === myId) haptic(20); }); return;
    case 'score': {
      const mine = item.score.winners.includes(myId);
      later(at + 350, () => { if (mine) { haptic([20, 40, 70]); sfx.win(); crowdFx.roundWin(1); } else if (item.score.winners.length > 0) crowdFx.otherWin(); });
    }
  }
}

// What a change in the game sounds and feels like. fresh has only the things that have not been heard yet.
export function playFiftyTwo(before: FiftyTwoRoom, now: FiftyTwoRoom, fresh: readonly News[], myId: number) {
  if (now.phase === 'deal') { if (before.phase !== 'deal') for (let i = 0; i < 7; i++) later(i * 180, sfx.flip); return; }
  fresh.forEach((item, i) => playNews(item, item.kind === 'swap' ? i * CARD_MS : 0, myId));
  if (now.phase === 'over' && before.phase !== 'over' && now.game) {
    const won = standingsOf(now.game.scores, now.game.results).some(({ userId, place }) => userId === myId && place === 1);
    if (won) { haptic([60, 50, 60, 50, 140]); sfx.gameWin(); }
    duckMusic(0.2, 5);
    later(won ? 900 : 200, () => crowdFx.gameWin());
    return;
  }
  if (taskOf(now, myId) && !taskOf(before, myId)) later(fresh.length > 0 ? 400 : 0, () => { haptic(20); sfx.roundStart(); });
}
