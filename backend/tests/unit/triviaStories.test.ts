import { describe, expect, it } from 'vitest';
import { closingStory, openingStory, storyKey, type PastGame } from '../../src/games/trivia/stories';

const [AINO, OTSO, NOORA] = [1, 2, 3];
// The points of the players in one game, the best first
const game = (...scores: [number, number][]): PastGame => ({
  solo: scores.length === 1, players: new Map(scores.map(([id, score]) => [id, { score, placement: 1 + scores.filter(([, other]) => other > score).length }])),
});
const wins = (n: number, winner: number, loser: number) => Array.from({ length: n }, () => game([winner, 500], [loser, 200]));

describe('what the host remembers at the start', () => {
  it('a win three times in a row or more, counted from the latest game', () => {
    expect(openingStory([...wins(3, AINO, OTSO), ...wins(5, OTSO, AINO)], [OTSO, AINO])).toEqual({ kind: 'streak', winnerId: AINO, loserId: OTSO, count: 3 });
    expect(openingStory(wins(2, AINO, OTSO), [AINO, OTSO])).toBeNull();
    // The longest one of the room
    expect(openingStory([...wins(3, AINO, OTSO), ...wins(6, NOORA, OTSO)], [AINO, OTSO, NOORA])).toMatchObject({ winnerId: NOORA, loserId: OTSO, count: 6 });
  });

  it('games alone and games without the other player do not count', () => {
    expect(openingStory([game([AINO, 900]), ...wins(4, AINO, NOORA)], [AINO, OTSO])).toEqual({ kind: 'new', userId: OTSO });
    expect(openingStory([game([AINO, 900]), game([OTSO, 100])], [AINO, OTSO])).toBeNull();
  });

  it('one new player among others, but not a room where everyone is new', () => {
    expect(openingStory(wins(1, AINO, OTSO), [AINO, OTSO, NOORA])).toEqual({ kind: 'new', userId: NOORA });
    expect(openingStory([], [AINO, OTSO, NOORA])).toBeNull();
    expect(openingStory([], [AINO])).toBeNull();
  });

  it('a close game, and as many wins for both', () => {
    expect(openingStory([game([AINO, 305], [OTSO, 300]), ...wins(1, OTSO, AINO)], [AINO, OTSO])).toEqual({ kind: 'close', winnerId: AINO, loserId: OTSO, points: 5 });
    expect(openingStory([...wins(1, AINO, OTSO), ...wins(2, OTSO, AINO), ...wins(1, AINO, OTSO)], [AINO, OTSO])).toEqual({ kind: 'even', winnerId: AINO, loserId: OTSO, count: 2 });
    // A tie is not a win for anybody
    expect(openingStory([game([AINO, 300], [OTSO, 300]), ...wins(4, AINO, OTSO)], [AINO, OTSO])).toBeNull();
  });

  it('is not told again in the same room, although the number has grown', () => {
    const told = new Set([storyKey(openingStory(wins(3, AINO, OTSO), [AINO, OTSO])!)]);
    expect(openingStory(wins(4, AINO, OTSO), [AINO, OTSO], told)).toBeNull();
    expect(openingStory(wins(4, OTSO, AINO), [AINO, OTSO], told)).toMatchObject({ winnerId: OTSO });
  });
});

describe('what the win means', () => {
  it('the third in a row, this game included', () => {
    expect(closingStory(wins(2, AINO, OTSO), AINO, [OTSO])).toEqual({ kind: 'streak', winnerId: AINO, loserId: OTSO, count: 3 });
    expect(closingStory(wins(1, AINO, OTSO), AINO, [OTSO])).toBeNull();
    expect(closingStory([], AINO, [OTSO])).toBeNull();
  });
  it('the first win after many defeats comes before anything else', () => {
    expect(closingStory([...wins(4, OTSO, AINO), ...wins(7, AINO, NOORA)], AINO, [OTSO, NOORA])).toEqual({ kind: 'revenge', winnerId: AINO, loserId: OTSO, count: 4 });
    expect(closingStory(wins(2, OTSO, AINO), AINO, [OTSO])).toBeNull();
  });
});
