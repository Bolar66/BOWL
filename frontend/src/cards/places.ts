// Where everything is around the card table. The table is an ellipse on the floor plan (x to the right, z towards the
// player), and its top is at height 0. The player looks along -z from behind the own cards.

export interface Spot { x: number; y: number; z: number }
export interface Oval { x: number; z: number; rx: number; rz: number }

export interface Places {
  tall: boolean;
  table: Oval;
  camera: { at: Spot; look: Spot; fov: number };
  // How wide a card is on the table, and in front of the others
  card: number;
  small: number;
  board: Spot;
  pot: Spot;
  // The stack of cards that are left
  deck: Spot;
  myBet: Spot;
  // The big screen behind the table
  screen: { w: number; h: number; y: number; z: number };
}

export const RAIL = 0.32;
// The floor is this far from the top of the table
export const FLOOR = -1.15;

// On an upright phone the table is long and narrow, so that everybody around it fits in the picture. The player sits so far away
// that the sides are seen too, and on a narrower screen a little farther.
const TALL = { fov: 57, half: 2.34, near: 6.4, far: 9.4, down: 0.5 };
function tallCamera(aspect: number): Places['camera'] {
  const far = Math.min(TALL.far, Math.max(TALL.near, TALL.half / (Math.tan((TALL.fov * Math.PI) / 360) * aspect)));
  const look = { x: 0, y: 0, z: -0.5 };
  return { at: { x: 0, y: far * Math.sin(TALL.down), z: look.z + far * Math.cos(TALL.down) }, look, fov: TALL.fov };
}
// A phone on its side: lower and farther away than on a computer, so that more of the table is seen above the own cards
const LOW: Places['camera'] = { at: { x: 0, y: 3.15, z: 5.75 }, look: { x: 0, y: 0, z: -0.75 }, fov: 46 };

export function placesFor(width: number, height: number): Places {
  const tall = width / height < 0.95;
  return tall ? {
    tall,
    table: { x: 0, z: 0.45, rx: 1.8, rz: 2.2 },
    camera: tallCamera(width / height),
    card: 0.48, small: 0.36,
    board: { x: 0, y: 0, z: 0.36 }, pot: { x: 0, y: 0, z: -0.4 }, deck: { x: -1.1, y: 0, z: -0.3 }, myBet: { x: 0.36, y: 0, z: 1.66 },
    screen: { w: 5.6, h: 2.26, y: 0.92, z: -6.4 },
  } : {
    tall,
    table: { x: 0, z: 0.42, rx: 3.25, rz: 1.98 },
    camera: height <= 500 ? LOW : { at: { x: 0, y: 3.2, z: 5.15 }, look: { x: 0, y: 0, z: -0.95 }, fov: 46 },
    card: 0.62, small: 0.4,
    board: { x: 0, y: 0, z: 0.2 }, pot: { x: 0, y: 0, z: -0.58 }, deck: { x: -1.9, y: 0, z: -0.4 }, myBet: { x: 1.05, y: 0, z: 1.02 },
    screen: { w: 5.5, h: 2.22, y: 0.9, z: -6.2 },
  };
}

// A place on the edge of the table, or that far outside it. The angle is in degrees from the far end, clockwise.
export function atEdge({ x, z, rx, rz }: Oval, degrees: number, out = 0): Spot {
  const a = (degrees * Math.PI) / 180;
  const [s, c] = [Math.sin(a), Math.cos(a)];
  const [nx, nz] = [s / rx, -c / rz];
  const long = Math.hypot(nx, nz);
  return { x: x + rx * s + (nx / long) * out, y: 0, z: z - rz * c + (nz / long) * out };
}

// Where the name of a player goes when it floats above the head. The puppets are not equally tall, so the stage tells how high it is.
export interface HeadSpot extends Spot { head: true }
export const aboveHead = ({ table }: Places, degrees: number): HeadSpot => ({ ...atEdge(table, degrees, 0.5), y: 1.2, head: true });

// A place on the table in front of a player, that far from the edge towards the middle
export function inFront({ table, pot }: Places, degrees: number, far: number): Spot {
  const edge = atEdge(table, degrees);
  const [dx, dz] = [pot.x - edge.x, pot.z + 0.25 - edge.z];
  const long = Math.hypot(dx, dz);
  return { x: edge.x + (dx / long) * far, y: 0, z: edge.z + (dz / long) * far };
}

// The free place on the cloth beside a player's cards, for the dealer button or the marker of a blind. The angle 180 is the
// player's own seat.
export function besideCards({ table, tall }: Places, degrees: number): Spot {
  if (degrees === 180) return tall ? { x: -0.1, y: 0, z: 1.72 } : { x: -1.24, y: 0, z: 1.3 };
  const side = degrees > 0 ? 1 : -1;
  const far = Math.abs(degrees);
  if (far < 10) return atEdge(table, degrees + (tall ? 16 : 21), tall ? -0.5 : -0.56);
  // On a phone the players next to the middle have room only on their outer side
  if (tall && far < 50) return atEdge(table, degrees + side * 20, -0.44);
  // Those next to the player sit below the row of the shared cards there, and their marker is not put on it
  if (tall && far > 100) return atEdge(table, degrees + side * 19, -0.42);
  return atEdge(table, degrees - side * (far > 50 ? 15 : 14), tall ? -0.46 : -0.55);
}

// The others sit around the table, also on both sides of the player. The turn goes clockwise, so the next player is on the
// left. On an upright phone those next to the player may be just outside the picture.
const ROUND: Record<'arena' | 'tall' | 'wide', number[][]> = {
  // Upright in the arena: the row of the shared cards is as wide as the table, and those at the sides sit below it
  arena: [[], [0], [-26, 26], [-60, 0, 60], [-112, -34, 34, 112], [-112, -46, 0, 46, 112]],
  tall: [[], [0], [-26, 26], [-60, 0, 60], [-90, -34, 34, 90], [-92, -42, 0, 42, 92]],
  wide: [[], [0], [-38, 38], [-66, 0, 66], [-84, -28, 28, 84], [-95, -46, 0, 46, 95]],
};
// On a phone those who sit beside the player are at the edge of the picture, and their bet is told with the name
export const betInName = (degrees: number, tall: boolean) => tall && Math.abs(degrees) > 70;
export const seatAngles = (others: number, tall: boolean, arena = false) => ROUND[!tall ? 'wide' : arena ? 'arena' : 'tall'][others] ?? [];
