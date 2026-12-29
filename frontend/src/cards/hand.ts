import type { View } from './stage';

// The player's own hand on the screen: which card is where, in pixels. The picture draws the cards there, and the page puts its
// buttons in the same places.

export type Layout = 'tall' | 'wide' | 'low';
// low = a phone on its side
export const layoutOf = ({ w, h }: View): Layout => (w / h < 0.95 ? 'tall' : h <= 500 ? 'low' : 'wide');

export interface HandCard<Card> { card: Card; px: number; py: number; roll: number }
export interface HandPlaces<Card> { w: number; h: number; top: number; cards: HandCard<Card>[] }

// Height of a card / its width, the same as in the picture (faces.ts)
const RATIO = 1.4;
// Below the hand there is a line of text, and beside it the buttons
const UNDER = { tall: 40, wide: 46, low: 6 };
const ROW = 0.5;
const MOST = { tall: 7, wide: 15, low: 13 };

// size: how big the cards are. A small hand has room for bigger ones.
export function placeCards<Card>(cards: readonly Card[], view: View, bottom = 0, size = 1): HandPlaces<Card> {
  const layout = layoutOf(view);
  const w = size * (layout === 'tall' ? Math.min(92, view.w * 0.172) : layout === 'low' ? Math.min(80, view.h * 0.155) : Math.min(118, view.h * 0.145));
  const h = w * RATIO;
  const room = layout === 'tall' ? Math.min(view.w - 20, 560) : view.w * (layout === 'low' ? 0.54 : 0.56);
  // Two rows when there are many, and more only if somebody has collected half of the deck
  const rows = Math.min(3, Math.max(1, Math.ceil(cards.length / MOST[layout])));
  const long = Math.ceil(cards.length / rows);
  const under = view.h - bottom - UNDER[layout];
  const places = cards.map((card, i): HandCard<Card> => {
    const row = Math.floor(i / long);
    const count = Math.min(long, cards.length - row * long);
    const step = Math.min(w * 0.84, (room - w) / Math.max(1, count - 1));
    const k = i - row * long - (count - 1) / 2;
    // A gentle arc
    const bend = count > 1 ? k / ((count - 1) / 2) : 0;
    const arc = Math.min(1, count / 7);
    return { card, px: view.w / 2 + k * step, py: under - h / 2 - (rows - 1 - row) * h * ROW + bend * bend * arc * w * 0.09, roll: -bend * arc * 0.075 };
  });
  return { w, h, top: under - h * (1 + (rows - 1) * ROW), cards: places };
}
// How much a card that may be thrown rises from the others
export const RISE = 0.17;
