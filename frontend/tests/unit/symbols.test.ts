import { describe, expect, it } from 'vitest';
import { explainWin, rulesForMode, SYMBOLS_BY_MODE, type GameMode } from '../../src/constants/symbols';

// The rules table drives the round explanations, so it must describe a fair game:
// every hand beats exactly half of the others and no pair is decided twice.
describe.each<GameMode>(['classic', 'extended'])('rules in %s mode', (mode) => {
  const symbols = SYMBOLS_BY_MODE[mode];
  const rules = rulesForMode(mode);

  it('lets every hand beat exactly half of the other hands', () => {
    for (const s of symbols) {
      expect(rules.filter(r => r.from === s)).toHaveLength((symbols.length - 1) / 2);
    }
  });

  it('decides every pair of different hands exactly once', () => {
    for (const a of symbols) for (const b of symbols) {
      if (a === b) continue;
      const decided = rules.filter(r => (r.from === a && r.to === b) || (r.from === b && r.to === a));
      expect(decided, `${a} vs ${b}`).toHaveLength(1);
    }
  });

  it('only uses hands of this mode', () => {
    for (const r of rules) {
      expect(symbols).toContain(r.from);
      expect(symbols).toContain(r.to);
    }
  });
});

describe('explainWin', () => {
  it('explains the winning hand in Finnish', () => {
    expect(explainWin('rock', ['scissors'])).toBe('Rock crushes scissors');
    expect(explainWin('spock', ['rock'])).toBe('Spock vaporises rock');
  });

  it('returns null without a winner or a matching rule', () => {
    expect(explainWin(null, ['rock'])).toBeNull();
    expect(explainWin('rock', ['paper'])).toBeNull();
  });
});
