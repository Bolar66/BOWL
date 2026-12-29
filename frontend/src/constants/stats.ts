export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export function sum<T>(rows: T[], value: (row: T) => number): number {
  return rows.reduce((total, row) => total + value(row), 0);
}

// "1 game", "2 games"
export function counted(count: number, word: string): string {
  return `${count} ${count === 1 ? word : `${word}s`}`;
}

// The four numbers at the top: the number, its unit and what it is
export type StatNumber = readonly [value: number | string, unit: string, label: string];
export const quizNumbers = ({ games, wins, right, seconds }: { games: number; wins: number; right: number; seconds: string | null }): StatNumber[] => [
  [games, '', 'Games'], [wins, '', 'Wins'], [right, '%', 'Right'], [seconds ?? '–', seconds ? ' s' : '', 'Answer time'],
];
