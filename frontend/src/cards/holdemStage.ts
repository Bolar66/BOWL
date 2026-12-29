import { createArena } from './arena';
import { drawBack, drawFace } from './faces';
import { createStage } from './stage';

export { buildHoldem, type HoldemTableState } from './holdemScene';

// The hall of the BOWL Open with an ordinary pack of cards, in one piece that is loaded when a room is opened
export const createHoldemStage = (parts: { area: HTMLElement; labels: HTMLElement }) => createStage(parts, {
  place: createArena,
  pictures: { face: drawFace, back: g => drawBack(g), glow: 0.17 },
});
