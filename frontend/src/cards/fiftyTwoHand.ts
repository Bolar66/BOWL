import { HAND, rankOf, suitOf } from '../../../shared/fiftyTwo';
import { rankName } from '../../../shared/poker';
import { layoutOf, placeCards } from './hand';
import type { View } from './stage';

// The player's own hand of 52 (hand.ts), the highest cards first, so the pairs are side by side

const SUITS = 'shcd';
export const SUIT_NAMES: Record<string, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
export const sortHand = (hand: readonly string[]) => [...hand].sort((a, b) => rankOf(b) - rankOf(a) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)));
export const cardName = (card: string) => { const rank = rankName(card[0]!); return `${rank[0]!.toUpperCase()}${rank.slice(1)} of ${SUIT_NAMES[suitOf(card)]}`; };

// Five cards have room to be bigger than the many of Last Card
const BIGGER = { tall: 1.12, wide: 1.2, low: 1.15 };
export const placeHand = (hand: readonly string[], view: View, bottom = 0) => placeCards(sortHand(hand), view, bottom, BIGGER[layoutOf(view)]);
// The table does not move when the hand gets smaller
export const handTop = (view: View, bottom = 0) => placeHand(Array.from({ length: HAND }, () => '2s'), view, bottom).top;
