import { COLOURS, faceOf, goesWith, isWild, pointsIn, pointsOf, type Colour } from '../../../../shared/lastCard';
import type { Random } from '../shuffle';
import { inTurn, playable, type Table } from './table';

// Last Card: what a bot does in its turn. It looks only at its own hand and at what everybody can see.

export type Move =
  | { do: 'throw'; card: number; more: number[]; colour: Colour | null; say: boolean }
  | { do: 'draw' }
  | { do: 'keep' }
  | { do: 'doubt' };

const outOf100 = (random: Random, chance: number) => random(100) < chance;

// The colour that the bot has most of
export function bestColour(hand: number[], random: Random): Colour {
  const count = (colour: Colour) => hand.filter(card => faceOf(card).colour === colour).length;
  const most = Math.max(...COLOURS.map(count));
  const best = COLOURS.filter(colour => count(colour) === most);
  return best[random(best.length)]!;
}

export function chooseMove(table: Table, random: Random): Move {
  const me = inTurn(table);
  const hand = table.hands[me]!;
  const options = playable(table, me);
  const { seats, turn, direction, doubt } = table;
  const next = seats[(turn + direction + seats.length) % seats.length]!;

  if (doubt && options.length === 0) {
    // Somebody with many cards has more likely had the right colour
    return outOf100(random, Math.min(45, table.hands[doubt.of]!.length * 6)) ? { do: 'doubt' } : { do: 'draw' };
  }
  if (options.length === 0) return { do: 'draw' };

  // A +4 is allowed only without the colour of the bowl. A bot bluffs now and then.
  const hasColour = hand.some(card => faceOf(card).colour === table.colour);
  const honest = table.stack === 0 && hasColour && !outOf100(random, 12);
  const allowed = options.filter(card => !(honest && faceOf(card).sign === '+4'));
  if (allowed.length === 0) return table.drawn === null ? { do: 'draw' } : { do: 'keep' };

  const hurry = table.hands[next]!.length <= 2;
  const colour = bestColour(hand.filter(card => !isWild(card)), random);
  // With the rule of the house a bot throws all the cards with the same number or sign. Of the wild ones it throws only one,
  // unless they are all that it has. The colour that the bot has most of goes on top.
  const moreOf = (card: number) => {
    if (!table.together) return [];
    const alike = goesWith(card, hand);
    return isWild(card) && alike.length < hand.length - 1 ? [] : alike.sort((a, b) => Number(faceOf(a).colour === colour) - Number(faceOf(b).colour === colour));
  };
  const value = (card: number) => {
    const { colour: own, sign } = faceOf(card);
    // The wild cards are kept for later, unless the next player is about to win
    if (own === null) return hurry ? (sign === '+4' ? 90 : 20) : -40;
    const attack = sign === '+2' || sign === 'skip' || (sign === 'reverse' && seats.length === 2);
    return pointsOf(card) + pointsIn(moreOf(card)) + (own === colour ? 12 : 0) + (attack && hurry ? 60 : 0) + random(6);
  };
  const card = allowed.map(c => ({ c, v: value(c) })).sort((a, b) => b.v - a.v)[0]!.c;
  const more = moreOf(card);
  const rest = hand.filter(c => c !== card && !more.includes(c) && !isWild(c));
  // Also a bot forgets sometimes
  return { do: 'throw', card, more, colour: isWild(card) ? bestColour(rest, random) : null, say: hand.length - more.length === 2 && outOf100(random, 85) };
}
