import { expect, it } from 'vitest';
import { closingText, openingText } from '../../src/studio/story';

const names: Record<number, string> = { 2: 'Aino', 3: 'Otso' };
const nameOf = (id: number) => (id === 1 ? null : names[id]!);

it('the host speaks to the player and about the others', () => {
  const streak = (winnerId: number, loserId: number) => openingText({ kind: 'streak', winnerId, loserId, count: 12 }, nameOf);
  expect(streak(1, 2)).toBe('You have beaten Aino 12 times in a row. What about tonight?');
  expect(streak(2, 1)).toBe('Aino has beaten you 12 times in a row. What about tonight?');
  expect(streak(2, 3)).toBe('Aino has beaten Otso 12 times in a row. What about tonight?');
  expect(openingText({ kind: 'close', winnerId: 1, loserId: 3, points: 1 }, nameOf)).toBe('Last time you beat Otso by only 1 point. Shall we see that again?');
  expect(openingText({ kind: 'even', winnerId: 3, loserId: 1, count: 2 }, nameOf)).toBe('Otso and you have two wins each. Tonight we find out who is better!');
  expect(openingText({ kind: 'new', userId: 1 }, nameOf)).toContain('you! Welcome');
  expect(openingText({ kind: 'new', userId: 2 }, nameOf)).toBe('And we have a new face tonight: Aino. Be nice!');
});

it('the win is put in its place', () => {
  expect(closingText({ kind: 'streak', winnerId: 2, loserId: 1, count: 3 }, nameOf)).toBe('And the winner is Aino! That is three wins in a row against you!');
  expect(closingText({ kind: 'revenge', winnerId: 1, loserId: 3, count: 5 }, nameOf)).toBe('You win! At last, after five defeats in a row against Otso!');
});
