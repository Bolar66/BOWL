import { afterEach, describe, expect, it } from 'vitest';
import { seasonNow, seasonOf } from '../../src/studio/seasons';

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
