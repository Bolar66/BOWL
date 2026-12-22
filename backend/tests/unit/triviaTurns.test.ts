import { describe, expect, it } from 'vitest';
import { nextTurn, thereAndBack, turnsToCome } from '../../src/games/trivia/turns';
import { roundsFor, TRIVIA_COUNTS, TRIVIA_MAX_PLAYERS } from '../../../shared/trivia';

// Plays all the turns. away tells who is away on a round.
function choosers(turns: number[], away: (round: number) => number[] = () => []) {
  const all = new Set(turns);
  const chosen: number[] = [];
  let left = turns;
  for (;;) {
    const gone = away(chosen.length);
    const turn = nextTurn(left, new Set([...all].filter(id => !gone.includes(id))));
    if (!turn) return chosen;
    chosen.push(turn.chooserId);
    left = turn.rest;
  }
}
const times = (chosen: number[], id: number) => chosen.filter(c => c === id).length;

describe('turns to choose the topic', () => {
  it('go there and back', () => {
    expect(thereAndBack([7, 3, 9], 3)).toEqual([7, 3, 9, 9, 3, 7, 7, 3, 9]);
  });

  it('everyone chooses equally often in every length and with any number of players', () => {
    for (const count of TRIVIA_COUNTS) for (let players = 1; players <= TRIVIA_MAX_PLAYERS; players++) {
      const rounds = roundsFor(count, players);
      expect(rounds).toBeGreaterThanOrEqual(count);
      expect(rounds - count).toBeLessThan(players);
      const order = Array.from({ length: players }, (_, i) => i + 1);
      const chosen = choosers(thereAndBack(order, rounds / players));
      expect(chosen).toHaveLength(rounds);
      expect(new Set(order.map(id => times(chosen, id)))).toEqual(new Set([rounds / players]));
    }
    expect(TRIVIA_COUNTS.map(count => roundsFor(count, 4))).toEqual([12, 16, 20]);
  });

  it('a player who is away for a while gets the missed turns later', () => {
    const chosen = choosers(thereAndBack([1, 2, 3], 4), round => (round < 6 ? [2] : []));
    expect(chosen.slice(0, 6)).not.toContain(2);
    expect([1, 2, 3].map(id => times(chosen, id))).toEqual([4, 4, 4]);
  });

  it('the turns of a player who has left for good drop out, and the others still have equally many', () => {
    const chosen = choosers(thereAndBack([1, 2, 3], 4), round => (round >= 2 ? [2] : []));
    expect([1, 2, 3].map(id => times(chosen, id))).toEqual([4, 1, 4]);
    expect(turnsToCome([1, 2, 3, 3, 2, 1], new Set([1, 3]))).toBe(4);
  });

  it('when nobody is there for a moment, the game keeps its place', () => {
    expect(nextTurn([2, 1], new Set())).toEqual({ chooserId: 2, rest: [1] });
    expect(turnsToCome([2, 1], new Set())).toBe(2);
    expect(nextTurn([], new Set())).toBeNull();
  });
});
