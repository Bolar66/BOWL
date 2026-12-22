import { describe, expect, it } from 'vitest';
import { shareText } from '../../src/components/flags/shareText';
import type { Correctness, FlagOver } from '../../src/components/flags/types';
import { LEVEL_BY_VALUE, LEVELS } from '../../src/constants/flags';

const level = LEVELS[0]!.value;
const over = (results: Correctness[]): FlagOver => ({
  standings: [{ userId: 1, username: 'Ville', avatarEmoji: null, avatarColor: null, avatarImage: null, score: 420, correct: 3, half: 1, placement: 1 }],
  summary: results.map((correctness, index) => ({ index, code: 'fi', name: 'Finland', image: '', kind: 'choice', results: [{ userId: 1, correctness, label: null }] })),
  fact: null, level, levelLabel: '', count: results.length, newRecord: false, previousBest: null, practice: false,
});

describe('shareText', () => {
  it('tells the level, the points and the squares in rows of ten flags', () => {
    const lines = shareText(over(['full', 'half', 'wrong', 'none', ...Array<Correctness>(8).fill('full')]), 1).split('\n');
    expect(lines).toEqual([
      `BOWL Flag Quiz ${LEVEL_BY_VALUE[level].emoji} ${LEVEL_BY_VALUE[level].label}`,
      '420 points, 3/12 right',
      '🟩🟨🟥⬜🟩🟩🟩🟩🟩🟩',
      '🟩🟩',
      `${window.location.origin}/flag-quiz`,
    ]);
  });
});
