import { COLOURS, faceOf, type Colour, type Sign } from '../../../shared/lastCard';
import { GLAZE } from './glaze';
import { placeCards } from './hand';
import type { View } from './stage';

// The player's own hand of Last Card (hand.ts), in order

const SIGNS: Sign[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', '+2', 'wild', '+4'];
// The same colours are next to each other, and the wild cards are on the right
export function sorted(hand: readonly number[]) {
  const place = (card: number) => {
    const { colour, sign } = faceOf(card);
    return (colour ? COLOURS.indexOf(colour) : COLOURS.length) * 20 + SIGNS.indexOf(sign);
  };
  return [...hand].sort((a, b) => place(a) - place(b) || a - b);
}

const WORDS: Partial<Record<Sign, string>> = { wild: 'Wild', '+4': 'Wild +4' };
export function cardName(card: number) {
  const { colour, sign } = faceOf(card);
  return colour ? `${GLAZE[colour].name} ${sign}` : WORDS[sign]!;
}
// The name of the picture of a card. A wild card on the table also shows the colour that was chosen.
export function pictureOf(card: number, chosen?: Colour | null) {
  const { colour, sign } = faceOf(card);
  return colour ? `${colour} ${sign}` : chosen ? `${sign} ${chosen}` : sign;
}

export const placeHand = (hand: readonly number[], view: View, bottom = 0) => placeCards(sorted(hand), view, bottom);
