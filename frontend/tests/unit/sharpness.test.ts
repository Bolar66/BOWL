import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSharpness, drawnByProcessor } from '../../src/studio/sharpness';

afterEach(() => vi.unstubAllGlobals());
const made = (devicePixelRatio = 2) => { vi.stubGlobal('devicePixelRatio', devicePixelRatio); return createSharpness(); };
// Whether the picture changed while these were drawn
const draw = (sharpness: ReturnType<typeof made>, count: number, ms: number) => Array.from({ length: count }, () => sharpness.keepUp(ms)).some(Boolean);

describe('the sharpness of the 3D pictures', () => {
  it('a device that keeps up has a sharp picture', () => {
    const sharpness = made();
    expect(draw(sharpness, 1_000, 16)).toBe(false);
    expect([sharpness.ratio, sharpness.full]).toEqual([2, true]);
  });

  it('a slow device gets a coarser one', () => {
    const sharpness = made();
    expect(draw(sharpness, 90, 40)).toBe(true);
    expect(sharpness.ratio).toBeCloseTo(1.7);
    expect([sharpness.full, sharpness.plain]).toEqual([false, false]);
  });

  it('a stop at the start of a game does not make the rest of it coarse', () => {
    const sharpness = made();
    for (const ms of [240, 200, 240, 180, 240, 240, 240, 240]) sharpness.keepUp(ms);
    expect(draw(sharpness, 200, 16)).toBe(false);
    expect(sharpness.ratio).toBe(2);
  });

  it('a phone that only limits its pictures gets the sharp picture back', () => {
    const sharpness = made();
    draw(sharpness, 90, 33);
    expect(draw(sharpness, 90, 33)).toBe(true);
    expect([sharpness.ratio, sharpness.full]).toEqual([2, true]);
    expect(draw(sharpness, 500, 33)).toBe(false);
  });

  it('an ordinary screen has smooth edges', () => {
    expect(made(1).ratio).toBe(1.5);
    expect(made(3).ratio).toBe(2);
  });

  it('coming back to the page changes nothing', () => {
    const sharpness = made();
    for (let i = 0; i < 10; i++) expect(draw(sharpness, 1, 60_000) || draw(sharpness, 5, 16)).toBe(false);
    expect(sharpness.full).toBe(true);
  });

  it('without a graphics card the picture is light, also when only two were very slow', () => {
    for (const [count, ms] of [[4, 600], [2, 4_000]] as const) {
      const sharpness = made(1);
      expect(draw(sharpness, count - 1, ms)).toBe(false);
      expect(draw(sharpness, 1, ms)).toBe(true);
      expect(sharpness.plain).toBe(true);
      expect(sharpness.ratio).toBeLessThan(0.8);
      expect(draw(sharpness, 500, 120)).toBe(false);
      expect(sharpness.plain).toBe(true);
    }
  });

  it('a known device without a graphics card begins with the light picture, and gets a sharp one if it keeps up', () => {
    vi.stubGlobal('devicePixelRatio', 2);
    const sharpness = createSharpness({ light: true });
    expect([sharpness.plain, sharpness.full]).toEqual([true, false]);
    expect(draw(sharpness, 90, 16)).toBe(true);
    expect([sharpness.ratio, sharpness.full]).toEqual([2, true]);
  });

  it('tells a graphics card from the processor', () => {
    const gl = (short: string, real?: string) => ({
      RENDERER: 1, getParameter: (what: number) => (what === 2 ? real : short), getExtension: () => (real ? { UNMASKED_RENDERER_WEBGL: 2 } : null),
    }) as unknown as WebGL2RenderingContext;
    expect(drawnByProcessor(gl('WebKit WebGL', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'))).toBe(true);
    expect(drawnByProcessor(gl('llvmpipe, or similar'))).toBe(true);
    expect(drawnByProcessor(gl('WebKit WebGL', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)'))).toBe(false);
    expect(drawnByProcessor(gl('Apple GPU'))).toBe(false);
    expect(drawnByProcessor(gl('WebKit WebGL'))).toBe(false);
  });

  it('after a slow start the picture gets sharp again, but only once', () => {
    const sharpness = made();
    draw(sharpness, 4, 600);
    expect(draw(sharpness, 90, 16)).toBe(true);
    expect([sharpness.ratio, sharpness.full]).toEqual([2, true]);
    draw(sharpness, 4, 600);
    expect(draw(sharpness, 500, 16)).toBe(false);
    expect(sharpness.plain).toBe(true);
  });
});
