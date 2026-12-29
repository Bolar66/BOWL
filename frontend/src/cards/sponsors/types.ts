import type { Pen } from './pen';

export interface Sponsor {
  id: string;
  name: string;
  line: string;
  // The colour of the board between its pictures
  back: string;
  // The logo in the middle of the pen, with letters of this size. Returns how wide it is.
  logo: (g: Pen, size: number, color: string) => number;
  // The whole picture on the big screen, this many seconds after it came. It comes to rest in about three seconds.
  scene: (g: Pen, w: number, h: number, t: number) => void;
}
