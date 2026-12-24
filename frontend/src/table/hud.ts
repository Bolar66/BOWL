import type { Team } from '../../../shared/shuffleboard';

// What is in front of the table: the score cards, the signs and the controls. The table changes these values, and React
// draws them (components/shuffleboard/TableHud.tsx). What moves in every picture is moved by the table itself.

export interface Sign {
  id: number;
  text: string;
  small?: string;
  // The big moments get a sign of their own, in lime when they are good for the player
  look: 'plain' | 'mine' | 'theirs';
}
export type Mood = 'glad' | 'hurt';

export interface HudState {
  turn: Team | null;
  score: readonly [number, number];
  // The weights that each side has not thrown yet
  left: readonly [number, number];
  sign: Sign | null;
  // What Otto says
  words: { id: number; text: string } | null;
  moods: readonly [{ id: number; mood: Mood } | null, { id: number; mood: Mood } | null];
  // The player may throw now
  throwing: boolean;
  spin: number;
  // The view of the camera: the small picture from above, the sign in the middle, and the weight seen from near
  above: boolean;
  middle: boolean;
  near: boolean;
  tense: boolean;
  replay: boolean;
}

const START: HudState = {
  turn: null, score: [0, 0], left: [0, 0], sign: null, words: null, moods: [null, null], throwing: false, spin: 0,
  above: false, middle: false, near: false, tense: false, replay: false,
};

export interface Hud {
  get: () => HudState;
  set: (change: Partial<HudState>) => void;
  reset: () => void;
  subscribe: (listener: () => void) => () => void;
}

export function createHud(): Hud {
  let state = START;
  const listeners = new Set<() => void>();
  const set = (change: Partial<HudState>) => {
    if ((Object.keys(change) as (keyof HudState)[]).every(key => state[key] === change[key])) return;
    state = { ...state, ...change };
    listeners.forEach(tell => tell());
  };
  return {
    get: () => state,
    set,
    reset: () => set(START),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
