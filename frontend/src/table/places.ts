import { TABLE, type Stone } from '../../../shared/shuffleboard';
import type { Group } from 'three';
import type { Trail } from './effects';

// Shuffleboard in 3D. A place (x, y) on the table is (x, height, -y) in the picture: x goes across the board from its
// middle, and the thrower looks along -z towards the far end.

export const TEAM_COLORS = ['#FF7A0F', '#1E86F5'] as const;
// Where a new weight is put
export const START = 1.9;
export const GUTTER = { wide: 0.62, end: 0.72, deep: -0.62 } as const;
// The top of the walls around the gutter, and how far they are
export const RIM = 0.22;
export const FAR = -(TABLE.end + GUTTER.end + 0.275);
export const EDGE = TABLE.side + GUTTER.wide + 0.275;

// A weight in the picture. The count moves the same object that is drawn.
export interface Piece extends Stone {
  mesh: Group;
  trail: Trail | null;
  // When it began to hop (its points are counted) or to rock (it hangs over the end)
  hopAt: number | null;
  rockAt: number | null;
}

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const between = (a: number, b: number) => a + Math.random() * (b - a);
// From 0 to 1 with a soft start and a soft end
export const soft = (k: number) => { const c = clamp(k, 0, 1); return c * c * (3 - 2 * c); };
