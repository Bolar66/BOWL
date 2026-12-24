import { bestGuessers, playersOf, sideOf, stageOf, type Stage } from '../../../../shared/knockout';
import { listNames } from '../../constants/names';
import type { Proclamation } from '../../constants/proclamation';
import type { RoundStatus } from '../../constants/roundStatus';
import { explainWin } from '../../constants/symbols';
import { playerIn, type CupRoom } from './types';

// The texts of a knockout cup, for the players of the match and for those who watch it

export const STAGE_NAMES: Record<Stage, string> = { final: 'Final', semi: 'Semi-final', quarter: 'Quarter-final' };
const seconds = (left: number | null) => (left === null ? '' : ` ${left} s`);

// The line above the buttons
export function cupStatus(room: CupRoom, myId: number, left: number | null): RoundStatus {
  const { phase, cup, myGuess, myPick } = room;
  if (phase === 'draw') return { text: 'Drawing the names from the bowl', kind: 'info' };
  if (cup.match === null) return { text: null, kind: 'info' };
  const mySide = sideOf(cup.bracket, cup.match, myId);
  const [a, b] = playersOf(cup.bracket, cup.match).map(id => playerIn(room, id).username) as [string, string];
  if (phase === 'break') {
    if (mySide !== null) return { text: `The match starts in${seconds(left)}`, kind: 'accent' };
    if (myGuess === null) return { text: `${cup.match === 1 ? 'Who wins the cup?' : 'Who goes through?'}${seconds(left)}`, kind: 'accent' };
    return { text: `You say ${myGuess === 0 ? a : b}. The match starts in${seconds(left)}`, kind: 'info' };
  }
  if (phase === 'pick') {
    if (mySide === null) return { text: myGuess === null ? 'You’re watching this match' : `You said ${myGuess === 0 ? a : b}`, kind: 'info' };
    if (myPick !== null) return { text: 'Locked in', kind: 'accent' };
    return { text: 'Pick a hand before time runs out', kind: 'info' };
  }
  if (phase === 'shown' && cup.shown?.through && mySide === null && myGuess !== null) {
    return cup.shown.winner === myGuess ? { text: 'You guessed right!', kind: 'accent' } : { text: 'You guessed wrong this time', kind: 'info' };
  }
  return { text: null, kind: 'info' };
}

// The result of a round in the place of the buttons
export function cupProclamation(room: CupRoom, myId: number): Proclamation | null {
  const { match, bracket, shown } = room.cup;
  if (!shown || match === null) return null;
  const { winner, hands, through } = shown;
  if (winner === null) return { eyebrow: null, names: ['Draw'], sub: hands[0] === null ? 'Nobody picked a hand' : 'Once more', tone: 'draw' };
  const players = playersOf(bracket, match).map(id => playerIn(room, id));
  const mySide = sideOf(bracket, match, myId);
  const won = mySide === winner;
  const loser = players[1 - winner]!;
  const why = through === 'walkover' ? `${loser.userId === myId ? 'You weren’t' : `${loser.username} isn’t`} here`
    : through === 'lots' ? 'Neither picked, so lots were drawn'
      : hands[1 - winner] === null ? `${loser.userId === myId ? 'You' : loser.username} ran out of time`
        : explainWin(hands[winner], [hands[1 - winner]!]);
  const tone = won ? 'won' : 'lost';
  const name = players[winner]!.username;
  if (!through) return won ? { eyebrow: null, names: ['Your round!'], sub: why, tone } : { eyebrow: 'Round to', names: [name], sub: why, tone };
  if (match === 1) return won ? { eyebrow: null, names: ['The cup is yours!'], sub: why, tone } : { eyebrow: 'Winner of the cup', names: [name], sub: why, tone };
  return won ? { eyebrow: null, names: ['You’re through!'], sub: why, tone } : { eyebrow: 'Goes through', names: [name], sub: why, tone };
}

export const stageOfMatch = (match: number) => STAGE_NAMES[stageOf(match)];

// "You and Kaisa guessed best: 4 of 5 right"
export function guessWords(room: CupRoom, myId: number): string | null {
  const best = bestGuessers(room.cup.tally);
  if (best.length === 0) return null;
  const { right, of } = room.cup.tally[best[0]!]!;
  // The only one who guessed is not the best of anybody
  const alone = Object.keys(room.cup.tally).length === 1;
  const names = [...(best.includes(myId) ? ['You'] : []), ...best.filter(id => id !== myId).map(id => playerIn(room, id).username)];
  return alone ? `${names[0]} guessed ${right} of ${of} right` : `${listNames(names)} guessed best: ${right} of ${of} right`;
}
