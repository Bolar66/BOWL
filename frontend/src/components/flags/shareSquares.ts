import type { Correctness } from './types';

// The results as coloured squares for the shared text
export const SHARE_SQUARE: Record<Correctness, string> = { full: '🟩', half: '🟨', wrong: '🟥', none: '⬜' };
