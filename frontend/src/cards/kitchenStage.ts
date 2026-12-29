import { createKitchen, type Mood } from './kitchen';
import { drawLastCard, drawLastCardBack } from './lastCardFaces';
import { createStage } from './stage';

export { buildLastCard, moodOf, type LastCardTable } from './lastCardScene';

// Everything that the page needs of the kitchen in 3D, in one piece that is loaded when a room is opened
export const createKitchenStage = (parts: { area: HTMLElement; labels: HTMLElement }, mood: Mood) => createStage(parts, {
  place: (scene, renderer, places, calm) => createKitchen(scene, renderer, places, calm, mood),
  pictures: { face: drawLastCard, back: drawLastCardBack, bright: 0.6 },
  chairs: 'wood',
});
