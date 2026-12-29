// Phones differ a lot: the picture gets a little coarser if the device cannot keep up

const PICTURES = 90;
const SLOW_MS = 24;
const STEP = 0.3;
const COARSEST = 0.8;
// Without a graphics card one picture can take a second, and the game could hardly be played. After this many of those in a row,
// or two that took this long, the picture is made as light as possible.
const STUCK_MS = 250;
const STUCK_PICTURES = 4;
const STUCK_LONG_MS = 3_000;
const PLAIN = 0.4;

// Whether the processor draws the picture, because the browser has no graphics card to use
export function drawnByProcessor(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  let name = String(gl.getParameter(gl.RENDERER));
  // Some browsers tell the real name only through this
  const info = name === 'WebKit WebGL' ? gl.getExtension('WEBGL_debug_renderer_info') : null;
  if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(name);
}

// light: begins with the light picture
export function createSharpness({ light = false } = {}) {
  let ratio = Math.min(window.devicePixelRatio, 2);
  let slow = { ms: 0, pictures: 0 };
  // The latest cut. If it did not help, the phone only limits the pictures (an iPhone that saves its battery shows 30 a
  // second), and the picture is made sharp again for good.
  let cut: { mean: number; from: number } | null = null;
  let settled = false;
  let stuck = { ms: 0, pictures: 0 };
  // The ratio before the light picture. The start of a game can also be slow only for a moment, and then the picture is made sharp
  // again. That is tried once.
  let plainFrom: number | null = light ? ratio : null;
  let tried = false;
  return {
    get ratio() { return plainFrom === null ? ratio : PLAIN; },
    get plain() { return plainFrom !== null; },
    // Nothing has been cut
    get full() { return plainFrom === null && cut === null; },
    // Told how long every picture took. Returns true when the picture has to be made again with another ratio.
    keepUp(ms: number): boolean {
      if (ms > STUCK_MS) {
        // One alone means that the page was in the background
        stuck = { ms: stuck.ms + ms, pictures: stuck.pictures + 1 };
        const often = stuck.pictures >= STUCK_PICTURES || (stuck.pictures > 1 && stuck.ms > STUCK_LONG_MS);
        if (!often || plainFrom !== null) return false;
        plainFrom = ratio;
        slow = { ms: 0, pictures: 0 };
        return true;
      }
      stuck = { ms: 0, pictures: 0 };
      if (plainFrom === null ? settled : tried) return false;
      slow.ms += ms;
      if (++slow.pictures < PICTURES) return false;
      const mean = slow.ms / slow.pictures;
      slow = { ms: 0, pictures: 0 };
      if (plainFrom !== null) {
        if (mean > SLOW_MS) return false;
        plainFrom = null;
        tried = true;
        return true;
      }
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
