// The layout of the game table: pure calculation, so that it can be tested on its own with every field size.
//
// The table is the bowl seen from above. The players sit on its rim, and their cards lie in the bowl between
// the seat and the timer in the middle. The largest scale where nothing overlaps is chosen, so the same
// calculation gives a tall table on a phone and a wide one on a computer.

export interface Point { x: number; y: number }
export interface Box extends Point { w: number; h: number }
export interface SeatLayout {
  plate: Point;
  card: Point;
  // An upright plate has the name under the avatar, otherwise the name is beside it
  upright: boolean;
}
export interface TableLayout {
  bowl: { left: number; top: number; width: number; height: number };
  center: Point;
  seats: SeatLayout[];
  // The scale of the cards and the timer
  scale: number;
  // The plates have a scale of their own: their text has to stay readable on the smallest screens too
  plateScale: number;
  // The players have puppets, whose heads rise above the plates
  puppets: boolean;
}

// The full sizes of the parts (in pixels), multiplied by the scale
export const SIZES = {
  card: { w: 72, h: 98 },
  timer: { w: 104, h: 104 },
  rowPlate: { w: 160, h: 60 },
  uprightPlate: { w: 104, h: 108 },
  gap: 8,
  // How much of a puppet is above its plate, and how wide that is
  puppet: { w: 66, h: 42 },
};

const MAX_SCALE = { tall: 1.3, wide: 1.6 };
const MIN_SCALE = 0.5;
const PLATE_SCALE = { min: 0.88, max: 1.3 };
// From this ratio on, the seats are placed around a wide bowl
const WIDE_RATIO = 1.2;
const MARGIN = 2;

// With puppets the cards may be this much smaller than without them. If that is not enough, there are no puppets.
const WORTH = { share: 0.72, least: 0.64 };

// Where the puppets are: nowhere, above the plates, or so that the own one is beside its card, which takes less height
type Heads = 'none' | 'above' | 'beside';

export function computeLayout(w: number, h: number, count: number, puppets = false): TableLayout {
  const plain = largest(w, h, count, 'none');
  if (!puppets) return plain;
  const [above, beside] = [largest(w, h, count, 'above'), largest(w, h, count, 'beside')];
  const best = beside.scale > above.scale + 0.03 || !fits(above, w, h) ? beside : above;
  return fits(best, w, h) && best.scale >= Math.max(WORTH.least, plain.scale * WORTH.share) ? best : plain;
}

// The largest scale where nothing overlaps
function largest(w: number, h: number, count: number, puppets: Heads): TableLayout {
  const wide = w > h * WIDE_RATIO;
  let scale = wide ? MAX_SCALE.wide : MAX_SCALE.tall;
  let layout = layoutAt(w, h, count, scale, wide, puppets);
  while (scale > MIN_SCALE && !fits(layout, w, h)) {
    scale = Math.max(MIN_SCALE, scale - 0.02);
    layout = layoutAt(w, h, count, scale, wide, puppets);
  }
  return layout;
}

function layoutAt(w: number, h: number, count: number, scale: number, wide: boolean, puppets: Heads): TableLayout {
  const plateScale = Math.min(PLATE_SCALE.max, Math.max(PLATE_SCALE.min, scale));
  const row = { w: SIZES.rowPlate.w * plateScale, h: SIZES.rowPlate.h * plateScale };
  const upright = { w: SIZES.uprightPlate.w * plateScale, h: SIZES.uprightPlate.h * plateScale };
  const card = { w: SIZES.card.w * scale, h: SIZES.card.h * scale };
  const timer = SIZES.timer.h * scale;
  const cx = w / 2;
  const above = puppets === 'none' ? 0 : SIZES.puppet.h * plateScale;

  // Two players on a wide table face each other from the ends of the bowl; otherwise the own seat is at the
  // bottom
  const duel = wide && count === 2;
  const topPlate = count < 2 || duel || (wide && count === 3) ? 0 : count === 4 && !wide ? upright.h : row.h;
  const bottomPlate = duel ? 0 : row.h;

  // The rim passes through the middle of the plates
  let top = topPlate / 2 + MARGIN + (topPlate ? above : 6);
  let bottom = h - bottomPlate / 2 - MARGIN - (bottomPlate ? 0 : 16);
  let a = wide ? cx - upright.w / 2 - MARGIN : cx - MARGIN;
  // The bowl stays a bowl: not a long trough in either direction
  const maxHeight = a * 2 * 1.45;
  if (bottom - top > maxHeight) {
    const extra = (bottom - top - maxHeight) / 2;
    top += extra;
    bottom -= extra;
  }
  const b = Math.max((bottom - top) / 2, 1);
  a = Math.min(a, b * 2);
  const cy = (top + bottom) / 2;
  const onRim = (x: number) => cy - b * Math.sqrt(Math.max(0, 1 - ((x - cx) / a) ** 2));

  // A card halfway between the inner edge of the plate and the timer
  const between = (plateEdge: number, center: number) =>
    (plateEdge + center + Math.sign(plateEdge - center) * (timer / 2)) / 2;
  const seatAbove = (x: number, size: { h: number }, isUpright: boolean): SeatLayout => {
    const y = onRim(x);
    const centered = Math.abs(x - cx) < 1;
    const nearPlate = y + size.h / 2 + SIZES.gap * scale + card.h / 2;
    return {
      plate: { x, y },
      card: { x: x + (cx - x) * 0.12, y: centered ? between(y + size.h / 2, cy) : nearPlate },
      upright: isUpright,
    };
  };
  const seatAside = (side: -1 | 1, lift: number): SeatLayout => {
    const y = cy - b * lift;
    const x = cx + side * a * Math.sqrt(1 - lift ** 2);
    return { plate: { x, y }, card: { x: between(x - side * (upright.w / 2), cx), y }, upright: true };
  };

  // The own plate goes so much to the left that the puppet on it is beside the card
  const aside = puppets === 'beside' ? Math.max(0, card.w / 2 + 2 - (SIZES.rowPlate.w / 2 - 30 - SIZES.puppet.w / 2) * plateScale) : 0;
  const mine = cx - aside;
  const me: SeatLayout = {
    plate: { x: mine, y: cy + b * Math.sqrt(Math.max(0, 1 - ((mine - cx) / a) ** 2)) },
    card: { x: cx, y: between(bottom - row.h / 2 - (puppets === 'above' ? above : 0), cy) },
    upright: false,
  };
  let seats: SeatLayout[];
  if (count <= 1) seats = [me];
  else if (duel) seats = [seatAside(-1, 0), seatAside(1, 0)];
  else if (count === 2) seats = [me, seatAbove(cx, row, false)];
  else if (wide) {
    seats = count === 3
      ? [me, seatAside(-1, 0.12), seatAside(1, 0.12)]
      : [me, seatAside(-1, 0), seatAbove(cx, row, false), seatAside(1, 0)];
  } else if (count === 3) {
    const x = Math.max(row.w / 2 + MARGIN, cx * 0.42);
    seats = [me, seatAbove(x, row, false), seatAbove(w - x, row, false)];
  } else {
    const x = upright.w / 2 + MARGIN;
    seats = [me, seatAbove(x, upright, true), seatAbove(cx, upright, true), seatAbove(w - x, upright, true)];
  }

  return { bowl: { left: cx - a, top, width: a * 2, height: b * 2 }, center: { x: cx, y: cy }, seats, scale, plateScale, puppets: puppets !== 'none' };
}

// Every part of the table as a box (x and y are its middle): the timer, and the plate and card of each seat
export function boxes(layout: TableLayout): Box[] {
  const { scale, plateScale } = layout;
  const sized = (p: Point, size: { w: number; h: number }, s: number): Box => ({ ...p, w: size.w * s, h: size.h * s });
  return [
    sized(layout.center, SIZES.timer, scale),
    ...layout.seats.flatMap(seat => [
      sized(seat.plate, seat.upright ? SIZES.uprightPlate : SIZES.rowPlate, plateScale),
      sized(seat.card, SIZES.card, scale),
    ]),
  ];
}

// The puppets, which may be over their own plates
function heads({ seats, plateScale: s, puppets }: TableLayout): Box[] {
  if (!puppets) return [];
  const { puppet, rowPlate, uprightPlate } = SIZES;
  return seats.map(({ plate: { x, y }, upright }) => ({
    // The round picture is at the left end of a row, and at the top of an upright plate
    x: upright ? x : x - (rowPlate.w / 2 - 30) * s,
    y: y - ((upright ? uprightPlate.h : rowPlate.h) / 2 + puppet.h / 2) * s,
    w: puppet.w * s, h: puppet.h * s,
  }));
}

export function fits(layout: TableLayout, w: number, h: number): boolean {
  const all = boxes(layout);
  const gap = (SIZES.gap * layout.scale) / 2;
  const inside = all.every(p => p.x - p.w / 2 >= 0 && p.x + p.w / 2 <= w && p.y - p.h / 2 >= 0 && p.y + p.h / 2 <= h);
  const apart = (p: Box, q: Box, space: number) =>
    Math.abs(p.x - q.x) >= (p.w + q.w) / 2 + space || Math.abs(p.y - q.y) >= (p.h + q.h) / 2 + space;
  const above = heads(layout);
  return inside && all.every((p, i) => all.slice(i + 1).every(q => apart(p, q, gap)))
    && above.every((head, i) => head.y - head.h / 2 >= 0 && all.every((box, k) => k === 1 + i * 2 || apart(head, box, 0)));
}
