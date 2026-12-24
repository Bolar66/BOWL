import type { Bracket } from '../../../../shared/knockout';
import type { Point } from '../tableLayout';

// The layout of the bracket: pure calculation, so that it can be tested with every size of the screen.
//
// The bracket is a run of channels that ends in the bowl. The first round is at the top, two on each plate, and whoever wins
// rolls down the channel to the next plate. The two finalists stand on the rim of the bowl, and the winner of the cup is in it.
// The places have the numbers of the bracket (shared/knockout.ts).

interface Box { x: number; y: number; w: number; h: number }
export interface BracketLayout {
  // The plates of the matches by their number: x and y are the upper left corner
  plates: Record<number, Box>;
  // The middle of the picture of the player in each place
  spots: Record<number, Point>;
  // The channel from a match to the next one
  channels: Record<number, string>;
  bowl: Box;
  // Is there space for the points on a plate of the first round?
  narrow: boolean;
  edge: number;
  // The sizes of the pictures: on a plate of the first round, on a plate of a semi-final, on the rim, and in the bowl
  small: number;
  medium: number;
  large: number;
  winner: number;
  scale: number;
}

const NATURAL = { quarter: 76, semi: 88, toSemi: 26, toBowl: 34, head: 58, top: 8 };
// The bowl of the logo is 200 wide and 108 high
export const BOWL_RATIO = 108 / 200;
const MAX_GAP = 66;

export function bracketLayout(w: number, h: number, bracket: Bracket): BracketLayout {
  const quarters = bracket.length > 8;
  const cx = w / 2;
  const heads = NATURAL.top + (quarters ? NATURAL.quarter + NATURAL.toSemi : 0) + NATURAL.semi + NATURAL.toBowl + NATURAL.head * 0.8;
  // The bowl takes the space that the plates leave, but it is never the biggest thing on the screen
  const scale = Math.max(0.62, Math.min(1.45, w / 350, h / (heads + 96)));
  const s = (n: number) => n * scale;
  const bowlW = Math.min(w * 0.66, s(270), Math.max(s(150), (h - s(heads)) / BOWL_RATIO));
  const bowlH = bowlW * BOWL_RATIO;
  const spare = Math.max(0, h - s(heads) - bowlH);
  const gaps = quarters ? 2 : 1;
  const extra = Math.min(MAX_GAP, spare / (gaps + 1));
  let y = Math.max(0, (spare - extra * gaps) / 2) + s(NATURAL.top);

  const column = Math.min(w / 4, s(200));
  const columnX = (i: number) => cx + (i - 1.5) * column;
  const plates: BracketLayout['plates'] = {};
  const spots: BracketLayout['spots'] = {};
  const channels: BracketLayout['channels'] = {};
  // On a phone the names need all the space there is
  const narrow = column < s(110);
  const edge = s(narrow ? 4 : 7);
  const small = s(narrow ? 22 : 28), medium = s(42), large = s(58), winner = s(86);

  const quarterBottom = y + s(NATURAL.quarter);
  if (quarters) {
    const row = s(NATURAL.quarter) / 2;
    for (let i = 0; i < 4; i++) {
      const width = column - s(narrow ? 4 : 8);
      plates[4 + i] = { x: columnX(i) - width / 2, y, w: width, h: s(NATURAL.quarter) };
      for (const side of [0, 1]) spots[8 + i * 2 + side] = { x: columnX(i) - width / 2 + edge + small / 2, y: y + row * (side + 0.5) };
    }
    y = quarterBottom + s(NATURAL.toSemi) + extra;
  }

  const semiBottom = y + s(NATURAL.semi);
  for (const [i, match] of [2, 3].entries()) {
    const x = columnX(i * 2) - column / 2 + 5;
    plates[match] = { x, y, w: column * 2 - 10, h: s(NATURAL.semi) };
    for (const side of [0, 1]) {
      const place = match * 2 + side;
      spots[place] = { x: columnX(i * 2 + side), y: y + s(10) + medium / 2 };
      if (quarters) channels[place] = `M ${columnX(i * 2 + side)} ${quarterBottom} V ${y}`;
    }
  }

  const rim = semiBottom + s(NATURAL.toBowl) + extra + large * 0.8;
  const bowl = { x: cx - bowlW / 2, y: rim, w: bowlW, h: bowlH };
  for (const [i, place] of [2, 3].entries()) {
    const side = i === 0 ? -1 : 1;
    const from = cx + side * column;
    const to = cx + side * bowlW * 0.31;
    const top = rim - large * 0.8;
    const middle = (semiBottom + top) / 2;
    spots[place] = { x: to, y: rim - large * 0.3 };
    // Two bends, as round as the space allows
    const r = Math.min(s(18), Math.abs(from - to) / 2, (top - semiBottom) / 2);
    const turn = Math.sign(to - from);
    channels[place] = r < 1
      ? `M ${from} ${semiBottom} L ${to} ${rim + 4}`
      : `M ${from} ${semiBottom} V ${middle - r} Q ${from} ${middle} ${from + turn * r} ${middle} H ${to - turn * r} Q ${to} ${middle} ${to} ${middle + r} V ${rim + 4}`;
  }
  spots[1] = { x: cx, y: rim - winner * 0.36 };
  return { plates, spots, channels, bowl, narrow, edge, small, medium, large, winner, scale };
}
