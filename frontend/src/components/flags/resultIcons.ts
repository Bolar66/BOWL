import type { Correctness } from './types';

export const RESULT_ICON: Record<Correctness, string> = { full: '✓', half: '½', wrong: '✗', none: '–' };
export const SHARE_SQUARE: Record<Correctness, string> = { full: '🟩', half: '🟨', wrong: '🟥', none: '⬜' };
