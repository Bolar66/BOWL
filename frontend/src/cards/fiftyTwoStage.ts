import { drawBack, drawFace, RED } from './faces';
import { createKitchen, type Mood } from './kitchen';
import { createStage } from './stage';

export { buildFiftyTwo, thrillsOf, type FiftyTwoTable } from './fiftyTwoScene';

// The same kitchen with an ordinary pack of cards, in one piece that is loaded when a room is opened
export const createFiftyTwoStage = (parts: { area: HTMLElement; labels: HTMLElement }, mood: Mood) => createStage(parts, {
  place: (scene, renderer, places, calm) => createKitchen(scene, renderer, places, calm, mood, 'pack'),
  pictures: { face: drawFace, back: g => drawBack(g, RED), bright: 0.72 },
  chairs: 'wood',
});
