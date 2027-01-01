// Phones differ a lot: the picture gets a little coarser if the device cannot keep up

const PICTURES = 90;
const SLOW_MS = 24;
const STEP = 0.3;
const COARSEST = 0.8;
// An ordinary screen gets more pixels than it has, so that the edges are smooth
const LEAST = 1.5;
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
  const own = Math.min(window.devicePixelRatio, 2);
  let ratio = Math.max(own, LEAST);
  let times: number[] = [];
  // The latest cut. If it did not help, the phone only limits the pictures (an iPhone that saves its battery shows 30 a
  // second), and the picture is made sharp again for good.
  let cut: { typical: number; from: number } | null = null;
  let settled = false;
  let stuck = { ms: 0, pictures: 0 };
  // The ratio before the light picture. The start of a game can also be slow only for a moment, and then the picture is made sharp
  // again. That is tried once.
  let plainFrom: number | null = light ? ratio : null;
  let tried = false;
  return {
    get ratio() { return plainFrom === null ? ratio : PLAIN; },
    get plain() { return plainFrom !== null; },
    // As sharp as the screen, or almost
    get full() { return plainFrom === null && ratio > own - 0.1; },
    // Told how long every picture took. Returns true when the picture has to be made again with another ratio.
    keepUp(ms: number): boolean {
      if (ms > STUCK_MS) {
        // One alone means that the page was in the background
        stuck = { ms: stuck.ms + ms, pictures: stuck.pictures + 1 };
        const often = stuck.pictures >= STUCK_PICTURES || (stuck.pictures > 1 && stuck.ms > STUCK_LONG_MS);
        if (!often || plainFrom !== null) return false;
        plainFrom = ratio;
        times = [];
        return true;
      }
      stuck = { ms: 0, pictures: 0 };
      if (plainFrom === null ? settled : tried) return false;
      times.push(ms);
      if (times.length < PICTURES) return false;
      // The one in the middle. A mean would call the device slow when only one picture took long, as at the start of a game.
      const typical = times.sort((a, b) => a - b)[PICTURES / 2]!;
      times = [];
      if (plainFrom !== null) {
        if (typical > SLOW_MS) return false;
        plainFrom = null;
        tried = true;
        return true;
      }
      if (typical <= SLOW_MS) return false;
      if (cut && typical > cut.typical * 0.92) {
        ratio = cut.from;
        settled = true;
      } else if (ratio > COARSEST) {
        cut = { typical, from: ratio };
        ratio = Math.max(COARSEST, ratio - STEP);
      } else return false;
      return true;
    },
  };
}
