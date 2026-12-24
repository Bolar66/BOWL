import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../../src/games/flags/countries';
import { arguableOf, codesOf, neighbourCount, neighbourOptions, neighboursOf } from '../../src/games/flags/neighbours';
import { fiftyFiftyHint, generateQuestions, hasOptions, rightOption } from '../../src/games/flags/quiz';

const TIMES = { choiceSeconds: 10, writeSeconds: 20 };
const easy = COUNTRIES.filter(c => c.tier <= 2);

describe('neighbours by land', () => {
  it('are neighbours both ways, and countries of the game', () => {
    const codes = new Set(COUNTRIES.map(c => c.code));
    for (const { code } of COUNTRIES) {
      const list = neighboursOf(code);
      expect(new Set(list).size, code).toBe(list.length);
      for (const other of list) {
        expect(codes.has(other), other).toBe(true);
        expect(neighboursOf(other), `${other} next to ${code}`).toContain(code);
        expect(arguableOf(code), `${code} and ${other}`).not.toContain(other);
      }
    }
    expect(neighboursOf('fi').sort()).toEqual(['no', 'ru', 'se']);
    expect(neighboursOf('jp')).toEqual([]);
  });

  it('are counted only when everybody counts them in the same way', () => {
    expect(neighbourCount('de')).toBe(9);
    expect(neighbourCount('br')).toBeNull(); // France is there too, in French Guiana
    expect(neighbourCount('cn')).toBeNull(); // Hong Kong and Macau
  });
});

describe('the options of a neighbour question', () => {
  it.each(['far', 'mixed', 'similar'] as const)('%s: one right option, and no neighbour in the others', (nearness) => {
    for (const { code } of COUNTRIES) {
      const own = neighboursOf(code);
      const question = neighbourOptions(code, COUNTRIES, nearness);
      if (own.length === 0) { expect(question).toBeNull(); continue; }
      const { right, options } = question!;
      expect(options).toHaveLength(4);
      expect(options).toContain(right);
      expect(codesOf(right).every(c => own.includes(c))).toBe(true);
      for (const option of options) {
        expect(codesOf(option)).toHaveLength(Math.min(2, own.length));
        if (option === right) continue;
        for (const c of codesOf(option)) expect([code, ...own, ...arguableOf(code)], `${code}: ${option}`).not.toContain(c);
      }
      // No country is in two options
      const all = options.flatMap(codesOf);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('names only countries that the level knows', () => {
    const known = new Set(easy.map(c => c.code));
    for (const { code } of easy) for (const c of neighbourOptions(code, easy, 'mixed')?.options.flatMap(codesOf) ?? []) expect(known.has(c)).toBe(true);
  });
});

describe('neighbour questions in a game', () => {
  it('come up on the levels with options, with time to read, and the hint leaves the right one', () => {
    let found = 0;
    for (const level of ['tourist', 'backpacker', 'lottery', 'globetrotter'] as const) {
      const questions = Array.from({ length: 20 }, () => generateQuestions(level, 20, ['neighbours', 'mirror'], TIMES)).flat().filter(q => q.kind === 'neighbours');
      if (level === 'globetrotter') { expect(questions).toEqual([]); continue; }
      expect(questions.length, level).toBeGreaterThan(20);
      for (const q of questions) {
        found++;
        expect(hasOptions(q)).toBe(true);
        expect(q.display).toBe('normal');
        expect(q.timeMs).toBe(15_000);
        expect(q.options).toContain(rightOption(q));
        const removed = fiftyFiftyHint(q);
        expect(removed).toHaveLength(2);
        expect(removed).not.toContain(rightOption(q));
      }
    }
    expect(found).toBeGreaterThan(60);
    expect(generateQuestions('lottery', 20, [], TIMES).some(q => q.kind === 'neighbours')).toBe(false);
  });
});
