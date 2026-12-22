// Trivia quiz: whose turn it is to choose the topic, as pure functions. Everyone chooses equally often.

// The order goes there and back: 1-2-3, 3-2-1, 1-2-3, … The pots grow all the time, so a late choice is worth more than
// an early one. In the same order on every lap the last player would win clearly more often than the first one.
export function thereAndBack(order: readonly number[], laps: number): number[] {
  return Array.from({ length: laps }, (_, lap) => (lap % 2 === 0 ? [...order] : [...order].reverse())).flat();
}

// The next chooser, and the turns that are left after that. The turns of a player who is away wait until the others have
// had theirs, so a lost connection does not cost a turn, and nobody gets more turns than the others. null = no turns
// are left for those who are here.
export function nextTurn(turns: readonly number[], present: ReadonlySet<number>): { chooserId: number; rest: number[] } | null {
  // When everyone is away for a moment, the game keeps its place
  const i = present.size === 0 ? 0 : turns.findIndex(id => present.has(id));
  const chooserId = turns[i];
  return chooserId === undefined ? null : { chooserId, rest: turns.filter((_id, j) => j !== i) };
}

// The turns that will really be played, for telling how many questions the game has
export const turnsToCome = (turns: readonly number[], present: ReadonlySet<number>) =>
  (present.size === 0 ? turns.length : turns.filter(id => present.has(id)).length);
