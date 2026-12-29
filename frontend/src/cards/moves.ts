// How a card gets from one place to another. Every happening has a movement of its own, and a card that only makes room for
// another one slides along the table without rising.

export type Move =
  | 'hop'     // from one place to another in an arc
  | 'slide'   // makes room, rises in the hand, or is pushed a little
  | 'deal'    // is tossed low over the table, spinning
  | 'draw'    // is pulled off the pile first, and then lifted
  | 'throw'   // a flick of the wrist
  | 'reverse' // goes once around on its way, in the new direction of the game
  | 'slam'    // is lifted high and hit down
  | 'wild'    // turns over in the air
  | 'open'    // is turned to show its face
  | 'gather'; // is pulled together with the others

export interface Pose {
  // How much of the way is behind, from 0 to 1
  along: number;
  // How high above the straight way, in units of the table
  lift: number;
  // Turns around its middle and around its long side, in radians. Both are 0 in the end.
  spin: number;
  flip: number;
  // How much bigger than its size
  grow: number;
}

const TAU = Math.PI * 2;
export const MOVE_MS: Record<Move, number> = { hop: 520, slide: 240, deal: 400, draw: 440, throw: 400, reverse: 620, slam: 560, wild: 680, open: 420, gather: 460 };

const slow = (k: number) => 1 - (1 - k) ** 3;
const soft = (k: number) => k * k * (3 - 2 * k);
const arc = (k: number) => Math.sin(k * Math.PI);
const pose = (along: number, lift = 0, spin = 0, flip = 0, grow = 0): Pose => ({ along, lift, spin, flip, grow });
// The card is over the others and in the air for this part of a slam. The rest is the hit.
const HELD = 0.7;

const MOVES: Record<Move, (k: number, side: number) => Pose> = {
  hop: k => pose(slow(k), arc(k) * 0.34),
  slide: k => pose(soft(k)),
  deal: (k, side) => pose(slow(k), arc(k) * 0.07, (1 - slow(k)) * Math.PI * side),
  draw: k => pose(soft(k), arc(k) * 0.1),
  throw: (k, side) => pose(1 - (1 - k) ** 2, arc(k) * 0.27, (1 - k) ** 2 * 1.5 * side),
  reverse: (k, side) => pose(slow(k), arc(k) * 0.34, (1 - soft(k)) * TAU * side),
  slam: k => {
    const up = Math.min(1, k / HELD);
    const down = Math.max(0, (k - HELD) / (1 - HELD)) ** 2;
    return pose(soft(up), soft(up) * (1 - down) * 0.62, 0, 0, soft(up) * (1 - down) * 0.16);
  },
  wild: (k, side) => pose(soft(k), arc(k) * 0.42, 0, (1 - soft(k)) * TAU * side, arc(k) * 0.08),
  open: k => pose(soft(k), arc(k) * 0.08),
  gather: k => pose(soft(k), arc(k) * 0.5),
};

// k: the part of the time that has gone. side: 1 or -1, which way the card turns.
export function poseOf(move: Move, k: number, side = 1): Pose {
  if (k >= 1) return pose(1);
  return MOVES[move](Math.max(0, k), side);
}
