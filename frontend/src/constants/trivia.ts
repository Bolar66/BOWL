import type { NumberFormat, Topic } from '../../../shared/trivia';

// The names and pictures of the trivia topics, and how numbers and places are written. The values themselves are in
// shared/trivia.ts.

// The game is a television show, and this is its name
export const SHOW_NAME = 'Brain Bowl';

// Pictures on a 24 × 24 grid, drawn with a line. The same path is used on the page and on the canvases of the studio.
export const TOPIC_INFO: Record<Topic, { name: string; path: string }> = {
  finland: { name: 'Finland', path: 'M12 2l5 7h-3l4 6h-4v5h-4v-5H6l4-6H7z' },
  world: { name: 'World', path: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18' },
  history: { name: 'History', path: 'M4 21h16M4 8l8-5 8 5zM7 11v7M12 11v7M17 11v7' },
  science: { name: 'Science', path: 'M9 3h6M10 3v6L4 19a1.6 1.6 0 001.5 2.2h13A1.6 1.6 0 0020 19L14 9V3M7.5 15h9' },
  culture: { name: 'Culture', path: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z' },
  sport: { name: 'Sport', path: 'M7 3h10v6a5 5 0 01-10 0zM7 5H4c0 4 1 5 3.500 5.500M17 5h3c0 4-1 5-3.500 5.500M12 14v4M8 21h8' },
  food: { name: 'Food', path: 'M6 3v7a2.500 2.500 0 005 0V3M8.500 3v18M17 21v-7M17 14c-2.500 0-3-3-3-6s1.500-5 3-5z' },
};

// A pot this big is a tempting one, and it is shown in lime
export const HOT_POT = 120;

export function formatNumber(value: number, { unit, year }: NumberFormat = {}): string {
  const number = year ? String(value) : value.toLocaleString('en-GB', { maximumFractionDigits: 3 });
  return unit ? `${number} ${unit}`.replace(/ (°|%)/, '$1') : number;
}

export const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

// "Aino", "Aino and Eetu", "Aino, Eetu and Leo"
export const listNames = (names: readonly string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

// The recorded question has a name that is made from its text (FNV-1a). If a text is changed later, its old recording is
// not found, so the host never reads a wrong question.
export function voiceOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `q/${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
