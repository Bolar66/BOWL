import type { Desk } from '../components/trivia/TriviaStage';
import type { ShowListener } from '../components/trivia/types';
import type { Topic } from '../../../shared/trivia';
import { createShow } from './show';
import { createStudio } from './studio';

// The door between the page and the studio. The page loads this module only for a trivia game, because three.js is as big
// as the rest of the app.

export interface Stage {
  listener: ShowListener;
  // Behind the lobby and the results the studio rests
  setActive: (active: boolean) => void;
  setDesk: (desk: Desk) => void;
  setCatch: (handler: ((topic: Topic) => void) | null) => void;
  dispose: () => void;
}

// Throws an error if the device cannot show 3D graphics
export function createStage(container: HTMLElement, bubble: HTMLElement, myId: number): Stage {
  const studio = createStudio(container, bubble);
  const show = createShow(studio, bubble, myId);
  // The canvases are drawn again when the font has arrived
  document.fonts?.load('700 40px "Space Grotesk"').then(show.redraw).catch(() => {});
  return {
    listener: show.listener,
    setActive: studio.setActive,
    setDesk: show.setDesk,
    setCatch: handler => { show.onCatch = handler; },
    dispose() {
      show.stop();
      studio.dispose();
    },
  };
}
