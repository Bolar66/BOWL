import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Cue, Frame } from '../../src/studio/cue';
import { createSeason, seasonNow, seasonOf, SEASONS } from '../../src/studio/seasons';

describe('the time of the year in the studio', () => {
  it.each([
    ['2026-11-30', null], ['2026-12-01', 'christmas'], ['2026-12-27', 'christmas'], ['2026-12-28', 'newyear'], ['2027-01-06', 'newyear'],
    ['2027-01-07', 'winter'], ['2028-02-29', 'winter'], ['2027-03-01', null], ['2027-05-31', null], ['2027-06-01', 'summer'], ['2027-08-15', 'summer'], ['2027-08-16', null],
  ])('%s is %s', (day, season) => {
    const [y, m, d] = day.split('-').map(Number);
    expect(seasonOf(new Date(y!, m! - 1, d, 12))).toBe(season);
  });

  afterEach(() => window.history.replaceState(null, '', '/'));
  it('another one can be asked for in the address, but only one that exists', () => {
    window.history.replaceState(null, '', '/trivia/AAAA?season=summer');
    expect(seasonNow()).toBe('summer');
    window.history.replaceState(null, '', '/trivia/AAAA?season=doomsday');
    expect(seasonNow()).toBe(seasonOf(new Date()));
  });
});

describe('what is seen behind the studio', () => {
  afterEach(() => vi.restoreAllMocks());
  it.each(SEASONS)('every dot of %s has a place from the first moment', season => {
    // The pictures are not drawn here
    const pen: unknown = new Proxy(() => {}, { get: () => pen, set: () => true, apply: () => pen });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
    const scene = new THREE.Scene();
    const update = createSeason(scene, season, false);
    const places = () => scene.children.filter(o => o instanceof THREE.Points).flatMap(o => [...(o.geometry as THREE.BufferGeometry).getAttribute('position').array]);
    for (let i = 0; i < 200; i++) {
      update({ t: i / 20, dt: 0.05, pulse: 0, cue: { cheer: 0, tense: false, answering: false, view: 'stage' } as unknown as Cue } as Frame);
      expect(places().length).toBeGreaterThan(0);
      expect(places().every(Number.isFinite)).toBe(true);
    }
  });
});
