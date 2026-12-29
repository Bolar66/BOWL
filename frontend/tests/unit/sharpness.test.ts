import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSharpness } from '../../src/studio/sharpness';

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
