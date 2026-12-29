import { faceOf, type News } from '../../../../shared/lastCard';
import { duckMusic } from '../../constants/audioEngine';
import { haptic } from '../../constants/players';
import { crowdFx, flagFx, sfx, tone } from '../../constants/sound';
import type { LastCardRoom } from './types';

const CARD_MS = 150;
const later = (ms: number, play: () => void) => { if (ms > 0) setTimeout(play, ms); else play(); };

function playNews(item: News, at: number, myId: number) {
  switch (item.kind) {
    // The card flies for a moment before it lands on the table
    case 'open': later(at + 260, sfx.pick); return;
    case 'throw': {
      const { sign } = faceOf(item.card);
      // A card that makes somebody draw is hit down
      if (sign === '+2' || sign === '+4') later(at + 500, sfx.hit);
      else later(at + (sign === 'reverse' || sign === 'wild' ? 460 : 280), sfx.pick);
      return;
    }
    case 'draw':
      for (let i = 0; i < Math.min(6, item.count); i++) later(at + i * CARD_MS, sfx.flip);
      if (item.by === myId && item.why !== 'turn') later(at, () => { haptic([30, 40, 30]); sfx.lose(); });
      return;
    case 'skip': later(at, () => { if (item.who === myId) { haptic(35); sfx.lose(); } else tone(330, 196, 0.16, { type: 'triangle', volume: 0.13 }); }); return;
    case 'reverse': later(at, flagFx.whoosh); return;
    case 'doubt': later(at, () => tone(300, 620, 0.22, { type: 'triangle', volume: 0.14 })); return;
    case 'caught': later(at, sfx.hit); return;
    // Two taps on the edge of a cup
    case 'said': later(at + 200, () => [0, 0.13].forEach(delay => tone(1568, 1560, 0.5, { type: 'sine', volume: 0.12, delay })));
  }
}

// What a change in the game sounds and feels like. fresh has only the things that have not been heard yet.
export function playLastCard(before: LastCardRoom, now: LastCardRoom, fresh: readonly News[], myId: number) {
  if (now.phase === 'deal') { if (before.phase !== 'deal') for (let i = 0; i < 8; i++) later(i * 170, sfx.flip); return; }
  let at = 0;
  for (const item of fresh) {
    playNews(item, at, myId);
    at += item.kind === 'throw' ? 420 : 160;
  }
  if (now.phase === 'round' && before.phase !== 'round') {
    const won = now.game?.result?.winner === myId;
    later(500, () => { if (won) { haptic([20, 40, 70]); sfx.win(); crowdFx.roundWin(1); } else crowdFx.otherWin(); });
  } else if (now.phase === 'over' && before.phase !== 'over') {
    const won = (now.wins[myId] ?? 0) > (before.wins[myId] ?? 0);
    if (won) { haptic([60, 50, 60, 50, 140]); sfx.gameWin(); }
    duckMusic(0.2, 5);
    later(won ? 900 : 200, () => crowdFx.gameWin());
  } else if (now.phase === 'play' && now.game?.turn === myId && (before.game?.turn !== myId || before.phase !== 'play')) {
    later(at, () => { haptic(20); sfx.roundStart(); });
  }
}
