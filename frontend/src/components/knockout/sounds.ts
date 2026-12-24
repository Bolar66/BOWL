import { sideOf } from '../../../../shared/knockout';
import { duckMusic } from '../../constants/audioEngine';
import { haptic } from '../../constants/players';
import { HIT_MS } from '../../constants/reveal';
import { crowdFx, flagFx, sfx } from '../../constants/sound';
import type { CupRoom } from './types';

// What a change in the cup sounds and feels like. The result of a round is heard when the winning hand hits the table
// (constants/reveal.ts).
export function playCup(before: CupRoom, now: CupRoom, myId: number) {
  if (now.phase === before.phase && now.cup.round === before.cup.round) return;
  const { bracket, match, shown } = now.cup;
  const mySide = match === null ? null : sideOf(bracket, match, myId);
  if (now.phase === 'draw' || now.phase === 'break') {
    flagFx.whoosh();
    // The next match is mine
    if (now.phase === 'break' && mySide !== null) haptic([40, 60, 40]);
  } else if (now.phase === 'pick') {
    sfx.roundStart();
    if (mySide !== null) haptic(20);
  } else if (now.phase === 'shown' && shown) {
    if (shown.hands[0] !== null || shown.hands[1] !== null) sfx.flip();
    duckMusic(0.4, 2.4);
    setTimeout(() => {
      if (shown.winner === null) { sfx.draw(); return; }
      if (shown.through !== 'walkover') sfx.hit();
      const won = mySide === shown.winner;
      if (mySide !== null) { haptic(won ? [20, 40, 70] : 35); if (won) sfx.win(); else sfx.lose(); }
      if (shown.through && (won || match === 1)) crowdFx.roundWin(3);
      else if (won || shown.through) crowdFx.roundWin(1);
      else crowdFx.otherWin();
    }, HIT_MS);
  } else if (now.phase === 'over') {
    const champion = bracket[1] === myId;
    if (champion) { haptic([60, 50, 60, 50, 140]); sfx.gameWin(); }
    duckMusic(0.2, 5.5);
    setTimeout(() => crowdFx.gameWin(), champion ? 900 : 200);
  }
}
