import type * as THREE from 'three';
import type { Contestant } from './contestants';

// What the show wants the studio to do right now. The show (show.ts and scenes/) changes these, and every part of the studio reads
// them once in a picture.

export type View = 'studio' | 'desk' | 'screen' | 'board' | 'host' | 'peek' | 'juggle' | 'player';

export interface Cue {
  // Where the player looks
  view: View;
  // The contestant that is looked at closely, and the one in the spotlight
  focus: Contestant | null;
  lit: Contestant | null;
  // What the host looks at; null = the player
  gaze: THREE.Vector3 | null;
  // The lights are down before something is revealed
  tense: boolean;
  talking: boolean;
  // The others are thinking
  answering: boolean;
  // How fast the balls go around
  whirl: number;
  // The camera shakes, and jumps closer
  shake: number;
  kick: number;
  // How loudly the audience cheers, and the place of the wave that goes through it
  cheer: number;
  wave: number;
}

export const createCue = (): Cue => ({
  view: 'studio', focus: null, lit: null, gaze: null, tense: false, talking: false, answering: false, whirl: 0.8, shake: 0, kick: 0, cheer: 0, wave: 99,
});

// What every part needs to know for the next picture
export interface Frame {
  now: number;
  // Seconds
  t: number;
  dt: number;
  // The beat of the music: 1 on the beat, then fading
  pulse: number;
  // Wider than high; low = a phone on its side
  wide: boolean;
  low: boolean;
  // The device asks for less movement
  calm: boolean;
  cue: Cue;
}
