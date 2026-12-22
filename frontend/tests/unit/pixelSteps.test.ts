import { describe, expect, test } from 'vitest';
import { PIXEL_STEPS } from '../../src/components/flags/pixelSteps';

// The smallest distance from the edge of a stripe to a line of the grid, as a share of one pixel
function distanceToGrid(edge: number, pixels: number): number {
  const at = edge * pixels;
  return Math.abs(at - Math.round(at));
}

describe('pixel grids of the flag', () => {
  test.each([
    ['Germany and other flags with three equal stripes', [1 / 3, 2 / 3]],
    ['Poland and other flags with two equal stripes', [1 / 2]],
    ['Latvia', [2 / 5, 3 / 5]],
  ])('never show the horizontal stripes of %s as they are', (_name, edges) => {
    for (const [, rows] of PIXEL_STEPS) for (const edge of edges) expect(distanceToGrid(edge, rows)).toBeGreaterThan(0.1);
  });

  test.each([
    ['Italy and other flags with three equal stripes', [1 / 3, 2 / 3]],
    ['two equal halves', [1 / 2]],
  ])('never show the vertical stripes of %s as they are', (_name, edges) => {
    for (const [cols] of PIXEL_STEPS) for (const edge of edges) expect(distanceToGrid(edge, cols)).toBeGreaterThan(0.1);
  });

  test('get sharper on every step', () => {
    const pixels = PIXEL_STEPS.map(([cols, rows]) => cols * rows);
    expect(pixels).toEqual([...new Set(pixels)].sort((a, b) => a - b));
  });
});
