// The layout of the game table: pure calculation, so that it can be tested on its own with every field size.

export interface Point { x: number; y: number }
export interface SeatLayout { seat: Point; card: Point; side?: boolean }
export interface TableLayout {
  table: { left: number; top: number; width: number; height: number };
  seats: SeatLayout[];
  // The scale of all parts of the table (avatars, cards, timer) on small screens
  scale: number;
}

// The full sizes of the parts (in pixels), multiplied by the scale
export const SIZES = {
  avatarHalf: 29,
  tagHeight: 34,
  tagWidth: 96,
  sideTagWidth: 78,
  cardWidth: 54,
  cardHeight: 74,
  timer: 84,
  timer4: 72,
};

// The field height where everything fits at full size; a lower field is scaled
const FULL_SIZE_HEIGHT = 520;
const MIN_SCALE = 0.62;

export function layoutScale(w: number, h: number, count: number): number {
  // With four players the side seats take up width, so a narrow screen is scaled too
  const fullWidth = count === 4 ? 400 : 340;
  return Math.max(MIN_SCALE, Math.min(1, h / FULL_SIZE_HEIGHT, w / fullWidth));
}

// Calculates the table and the seats from the real size of the field, so that nothing overlaps. The table is
// a vertical "stadium" (straight sides, round ends). The players sit at the edge of the table: the own player
// at the bottom, the others clockwise. The cards are a measured distance from the avatar towards the middle
// of the table.
export function computeLayout(w: number, h: number, count: number): TableLayout {
  const s = layoutScale(w, h, count);
  const avatarHalf = SIZES.avatarHalf * s;
  const side = Math.round(w * (count === 4 ? 0.12 : 0.15));
  const top = Math.round(36 * s);
  // Room for the name tag is left below the own seat
  const bottom = h - Math.round(68 * s);
  const width = w - side * 2;
  const height = Math.max(bottom - top, 0);
  const r = Math.min(width / 2, height / 2);
  const cx = w / 2;
  const center = { x: cx, y: (top + bottom) / 2 };

  const toward = (from: Point, dist: number): Point => {
    const dx = center.x - from.x;
    const dy = center.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: from.x + (dx / len) * dist, y: from.y + (dy / len) * dist };
  };
  // A point on the arc at the top end of the table, with the angle measured from straight up
  const onTopArc = (deg: number): Point => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.sin(rad), y: top + r - r * Math.cos(rad) };
  };

  const me: SeatLayout = { seat: { x: cx, y: bottom }, card: { x: cx, y: bottom - 75 * s } };
  // The name and hearts of a player at the top are below the avatar, so the card is right under them
  const topSeat = (p: Point): SeatLayout => ({ seat: p, card: { x: p.x, y: p.y + 122 * s } });
  // Diagonal seats (3 players): the card is under the name tag, a little towards the middle
  const diagonalSeat = (p: Point): SeatLayout => {
    const inward = toward(p, 30 * s);
    return { seat: p, card: { x: inward.x, y: p.y + 122 * s } };
  };
  const sideSeat = (x: number): SeatLayout => {
    const p = { x, y: center.y - 12 * s };
    // The card is next to the avatar and a little higher, so that it does not touch the name tag
    return { seat: p, card: { x: x + Math.sign(cx - x) * (avatarHalf + 38 * s), y: p.y - 16 * s }, side: true };
  };

  let seats: SeatLayout[];
  if (count <= 1) seats = [me];
  else if (count === 2) seats = [me, topSeat(onTopArc(0))];
  else if (count === 3) seats = [me, diagonalSeat(onTopArc(-58)), diagonalSeat(onTopArc(58))];
  else seats = [me, sideSeat(side), topSeat(onTopArc(0)), sideSeat(w - side)];

  return { table: { left: side, top, width, height }, seats, scale: s };
}
