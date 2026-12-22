import { describe, expect, it } from 'vitest';
import { overSummary } from '../../src/components/flags/overSummary';
import type { FlagOver } from '../../src/components/flags/types';

const ME = 1;
// [id, name, points, place]
const over = (standings: [number, string, number, number][], practice = false) => ({
  practice,
  standings: standings.map(([userId, username, score, placement]) => ({ userId, username, score, placement, correct: 0, half: 0 })),
}) as unknown as FlagOver;

describe('overSummary', () => {
  it('a game with one player ends with the score and not with a win', () => {
    expect(overSummary(over([[ME, 'Ville', 250, 1]]), ME)).toMatchObject({ title: '250 pistettä', winners: [], alone: true, iWon: false });
  });

  it('practice shows the score too', () => {
    expect(overSummary(over([[ME, 'Ville', 100, 1]], true), ME)).toMatchObject({ title: '100 pistettä', alone: true });
  });

  it('names the winner', () => {
    expect(overSummary(over([[ME, 'Ville', 300, 1], [2, 'Aino', 200, 2]]), ME)).toMatchObject({ title: 'Voitit!', iWon: true });
    expect(overSummary(over([[2, 'Aino', 300, 1], [ME, 'Ville', 200, 2]]), ME)).toMatchObject({ title: 'Aino voitti', iWon: false });
  });

  it('a shared first place is not the win of one player', () => {
    const shared = over([[2, 'Aino', 300, 1], [ME, 'Ville', 300, 1], [3, 'Eero', 100, 3]]);
    expect(overSummary(shared, ME)).toMatchObject({ title: 'Jaettu voitto', iWon: true });
    expect(overSummary(shared, ME).winners.map(w => w.username)).toEqual(['Aino', 'Ville']);
    expect(overSummary(shared, 3)).toMatchObject({ title: 'Aino ja Ville jakoivat voiton', iWon: false });
    expect(overSummary(over([[2, 'Aino', 0, 1], [ME, 'Ville', 0, 1]]), ME).title).toBe('Tasapeli');
  });
});
