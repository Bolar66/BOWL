import { layoutOf, type HandPlaces } from './hand';
import type { View } from './stage';

// The player's own two cards on the screen: above the buttons on an upright phone, and in the middle of the lower edge elsewhere

// Height of a card / its width, the same as in the picture (faces.ts)
const RATIO = 1.4;

// dock: where the buttons begin, in pixels from the top. Only an upright phone has them under the cards.
export function placeOwn(cards: readonly string[], view: View, dock: number): HandPlaces<string> {
  const layout = layoutOf(view);
  const tall = layout === 'tall';
  const w = tall ? Math.min(100, view.w * 0.2, view.h * 0.12) : Math.min(124, view.h * (layout === 'low' ? 0.165 : 0.235));
  const h = w * RATIO;
  const y = tall ? dock - w * 0.62 : view.h - w * (layout === 'low' ? 0.72 : 0.82);
  return {
    w, h, top: y - h / 2,
    cards: cards.map((card, i) => ({ card, px: view.w / 2 + (i - 0.5) * w * (tall ? 0.8 : 0.96), py: y + (i ? w * 0.03 : 0), roll: (i - 0.5) * -0.17 })),
  };
}
