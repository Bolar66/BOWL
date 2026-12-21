import { SIZES, type Point } from './tableLayout';

// The pile in the middle of the bowl when a round is decided: the winning hand on top, and the beaten ones
// pushed out from under it towards their own players. A pure calculation, in the unscaled size of a card and
// measured from the middle of the bowl.

export interface PileCard {
  // The place of the card in front of its player, measured from the middle of the bowl
  from: Point;
  winner: boolean;
}

export interface PileSpot extends Point {
  rotate: number;
  scale: number;
  // The order from the bottom of the pile to the top. Winners lie from left to right like a hand of cards, so
  // that the middle one is not left under the others.
  layer: number;
}

const { w: CARD_W, h: CARD_H } = SIZES.card;
const WINNER_SCALE = { one: 1.6, many: 1.25 };
const BEATEN_SCALE = 1.08;
// How much of a beaten card sticks out: its middle is this much past the edge of the winning cards
const PEEK = { x: 0.6, y: 0.1 };
// The winning card leans away from the beaten ones, so the pile as a whole stays in the middle
const LEAN = 24;
// Three winners fit side by side in a bowl this wide; in a narrower one (a phone) they overlap more
const WIDE_BOWL = 440;

export function pileSpots(cards: PileCard[], bowlWidth: number): PileSpot[] {
  const winners = cards.filter(c => c.winner).sort((a, b) => a.from.x - b.from.x);
  const beaten = cards.filter(c => !c.winner);
  const scale = winners.length > 1 ? WINNER_SCALE.many : WINNER_SCALE.one;
  // Winners with the same hand share the top of the pile as a small fan
  const step = CARD_W * scale * (winners.length > 2 && bowlWidth < WIDE_BOWL ? 0.48 : 0.86);
  const halfW = ((winners.length - 1) * step + CARD_W * scale) / 2;
  const halfH = (CARD_H * scale) / 2;

  // A beaten hand goes towards its own player. Straight above or below only its edge would show, so it is
  // turned to a free side of the pile, where the hand itself can be seen.
  const isAside = (c: PileCard, side: number) => Math.sign(c.from.x) === side && Math.abs(c.from.x) > Math.abs(c.from.y) * 0.3;
  const direction = (card: PileCard): Point => {
    const { from } = card;
    let { x, y } = from;
    if (!isAside(card, 1) && !isAside(card, -1)) {
      const side = [1, -1].find(s => !beaten.some(c => isAside(c, s)));
      if (side) { x = side * 0.86; y = Math.sign(from.y) * 0.5; }
    }
    const length = Math.hypot(x, y) || 1;
    return { x: x / length, y: y / length };
  };
  const pull = beaten.map(direction).reduce((sum, d) => ({ x: sum.x + d.x, y: sum.y + d.y }), { x: 0, y: 0 });
  const lean = { x: (-pull.x / (beaten.length || 1)) * LEAN, y: (-pull.y / (beaten.length || 1)) * LEAN };

  return cards.map(card => {
    if (card.winner) {
      const place = winners.indexOf(card) - (winners.length - 1) / 2;
      return { x: lean.x + place * step, y: lean.y, rotate: winners.length > 1 ? place * 9 : -4, scale, layer: 1 + winners.indexOf(card) };
    }
    const d = direction(card);
    return {
      x: lean.x + d.x * (halfW + CARD_W * BEATEN_SCALE * PEEK.x),
      y: lean.y + d.y * (halfH + CARD_H * BEATEN_SCALE * PEEK.y),
      rotate: Math.sign(d.x) * 11,
      scale: BEATEN_SCALE,
      layer: 0,
    };
  });
}
