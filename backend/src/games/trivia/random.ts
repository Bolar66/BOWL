import { randomInt } from 'crypto';

// The draws take the source of random numbers as a parameter, so that the tests can decide them.
// Returns a whole number from 0 up to max − 1
export type Random = (max: number) => number;
export const secureRandom: Random = max => randomInt(max);

export const pickOne = <T>(items: readonly T[], random: Random): T => items[random(items.length)]!;

export function shuffle<T>(items: readonly T[], random: Random = secureRandom): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
