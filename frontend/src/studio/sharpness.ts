// Phones differ a lot: the picture gets a little coarser if the device cannot keep up

const PICTURES = 90;
const SLOW_MS = 24;
const STEP = 0.3;
const COARSEST = 0.8;

export function createSharpness() {
  let ratio = Math.min(window.devicePixelRatio, 2);
  let slow = { ms: 0, pictures: 0 };
  // The latest cut. If it did not help, the phone only limits the pictures (an iPhone that saves its battery shows 30 a
  // second), and the picture is made sharp again for good.
  let cut: { mean: number; from: number } | null = null;
  let settled = false;
  return {
    get ratio() { return ratio; },
    // Told how long every picture took. Returns true when the picture has to be made again with another ratio.
    keepUp(ms: number): boolean {
      // The page was in the background
      if (ms > 250 || settled) return false;
      slow.ms += ms;
      if (++slow.pictures < PICTURES) return false;
      const mean = slow.ms / slow.pictures;
      slow = { ms: 0, pictures: 0 };
      if (mean <= SLOW_MS) return false;
      if (cut && mean > cut.mean * 0.92) {
        ratio = cut.from;
        settled = true;
      } else if (ratio > COARSEST) {
        cut = { mean, from: ratio };
        ratio = Math.max(COARSEST, ratio - STEP);
      } else return false;
      return true;
    },
  };
}
