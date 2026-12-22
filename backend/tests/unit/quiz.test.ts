import { describe, expect, it } from 'vitest';
import {
  checkAnswer, countryByCode, fiftyFiftyHint, FULL_POINTS, generateQuestions, letterHint, MAX_SPEED_BONUS,
  normalizeName, scoreAnswer, type QuizLevel,
} from '../../src/games/flags/quiz';
import { COUNTRIES, LOOKALIKES } from '../../src/games/flags/countries';

const TIMES = { choiceSeconds: 10, writeSeconds: 20 };
const LEVELS: QuizLevel[] = ['tourist', 'backpacker', 'globetrotter', 'lottery'];

describe('normalizeName', () => {
  it('ignores case, punctuation, spaces and accents', () => {
    expect(normalizeName("Côte d’Ivoire")).toBe('cotedivoire');
    expect(normalizeName('  Itävalta ')).toBe('itavalta');
    expect(normalizeName('Yhdistynyt kuningaskunta')).toBe('yhdistynytkuningaskunta');
    expect(normalizeName('Straße')).toBe('strasse');
  });

  it('ignores a "the" at the start and reads "&" as "and" and "St" as "Saint"', () => {
    expect(normalizeName('The Gambia')).toBe('gambia');
    expect(normalizeName('Trinidad & Tobago')).toBe('trinidadandtobago');
    expect(normalizeName('St. Lucia')).toBe('saintlucia');
    expect(normalizeName('Estonia')).toBe('estonia');
  });
});

describe('checkAnswer', () => {
  it('accepts the English and Finnish names and the alternative names', () => {
    expect(checkAnswer('fi', 'finland')).toBe('full');
    expect(checkAnswer('fi', 'Suomi')).toBe('full');
    expect(checkAnswer('se', 'Sverige')).toBe('full');
    expect(checkAnswer('us', 'USA')).toBe('full');
    expect(checkAnswer('gb', 'iso-britannia')).toBe('full');
    expect(checkAnswer('ci', "cote d'ivoire")).toBe('full');
    expect(checkAnswer('at', 'Itavalta')).toBe('full');
  });

  it('gives half the points for a small typo', () => {
    expect(checkAnswer('se', 'Swedne')).toBe('half'); // swapping two adjacent letters = one mistake
    expect(checkAnswer('fi', 'Finlnd')).toBe('half');
    expect(checkAnswer('fi', 'Suom')).toBe('half');
    expect(checkAnswer('kg', 'Kirgyzstan')).toBe('half'); // a long name allows two
  });

  it('rejects too many mistakes, an empty answer and the name of another country', () => {
    expect(checkAnswer('fi', 'Sumoiii')).toBe('wrong');
    expect(checkAnswer('fi', '')).toBe('wrong');
    expect(checkAnswer('fi', '   ')).toBe('wrong');
    expect(checkAnswer('fi', 'Sweden')).toBe('wrong');
    expect(checkAnswer('se', 'Suomi')).toBe('wrong');
    expect(checkAnswer('ro', 'Tšad')).toBe('wrong');
  });

  it('every country\'s own names are recognised as fully correct', () => {
    for (const c of COUNTRIES) {
      expect(checkAnswer(c.code, c.fi), c.code).toBe('full');
      expect(checkAnswer(c.code, c.en), c.code).toBe('full');
    }
  });
});

describe('scoreAnswer', () => {
  it('a wrong answer is always 0', () => {
    expect(scoreAnswer('wrong', 0, 10_000)).toBe(0);
  });
  it('an instant answer gets the full speed bonus, one at the last moment gets none', () => {
    expect(scoreAnswer('full', 0, 10_000)).toBe(FULL_POINTS + MAX_SPEED_BONUS);
    expect(scoreAnswer('full', 10_000, 10_000)).toBe(FULL_POINTS);
    expect(scoreAnswer('full', 5_000, 10_000)).toBe(FULL_POINTS + MAX_SPEED_BONUS / 2);
  });
  it('half is half of the full points', () => {
    expect(scoreAnswer('half', 0, 10_000)).toBe(Math.round((FULL_POINTS + MAX_SPEED_BONUS) / 2));
  });
  it('going over the time limit does not give a negative bonus', () => {
    expect(scoreAnswer('full', 15_000, 10_000)).toBe(FULL_POINTS);
  });
});

describe('generateQuestions', () => {
  const lookalikeOf = (code: string) => new Set(LOOKALIKES.filter(g => g.includes(code)).flat().filter(c => c !== code));

  it.each(LEVELS)('%s: the right number of questions, and no flag twice', (level) => {
    for (const count of [10, 15, 20]) {
      const qs = generateQuestions(level, count, ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'], TIMES);
      expect(qs).toHaveLength(count);
      expect(new Set(qs.map(q => q.code)).size).toBe(count);
    }
  });

  it('multiple choice has 4 different options and includes the correct answer', () => {
    for (let i = 0; i < 30; i++) {
      for (const q of generateQuestions('lottery', 20, ['flagChoice'], TIMES)) {
        if (q.kind !== 'choice' && q.kind !== 'flagChoice') continue;
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        expect(q.options).toContain(q.code);
      }
    }
  });

  it('Tourist: only the best known flags and only multiple choice', () => {
    for (let i = 0; i < 20; i++) {
      for (const q of generateQuestions('tourist', 20, [], TIMES)) {
        expect(countryByCode(q.code).tier).toBe(1);
        expect(q.kind).toBe('choice');
      }
    }
  });

  it('difficulties: a mirror image gets less extra time, and picking a flag has no difficulties', () => {
    for (let i = 0; i < 30; i++) {
      for (const q of generateQuestions('lottery', 20, ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'], TIMES)) {
        if (q.kind === 'flagChoice') expect(q.display).toBe('normal');
        if (q.kind === 'choice') {
          const base = TIMES.choiceSeconds * 1000;
          expect(q.timeMs).toBe(base + (q.display === 'mirror' ? 3000 : q.display === 'normal' ? 0 : 5000));
        }
      }
    }
  });

  it('World traveller: the answer is always typed', () => {
    for (let i = 0; i < 20; i++) {
      for (const q of generateQuestions('globetrotter', 20, ['flagChoice', 'trueFalse', 'reveal', 'piece', 'mirror'], TIMES)) {
        expect(q.kind).toBe('write');
      }
    }
  });

  it('on easy levels the wrong options are not look-alike flags', () => {
    for (let i = 0; i < 40; i++) {
      for (const level of ['tourist', 'backpacker'] as const) {
        for (const q of generateQuestions(level, 20, [], TIMES)) {
          const similar = lookalikeOf(q.code);
          for (const o of q.options ?? []) expect(similar.has(o), `${q.code} vs ${o}`).toBe(false);
        }
      }
    }
  });

  it('hard flags (tiers 3–4) do not come three in a row', () => {
    for (let i = 0; i < 200; i++) {
      const tiers = generateQuestions('lottery', 20, [], TIMES).map(q => countryByCode(q.code).tier);
      let run = 0;
      for (const t of tiers) {
        run = t >= 3 ? run + 1 : 0;
        expect(run).toBeLessThan(3);
      }
    }
  });

  it('the answer time follows the settings of the host', () => {
    const times = { choiceSeconds: 5, writeSeconds: 30 };
    for (const q of generateQuestions('backpacker', 20, [], times)) {
      if (q.display !== 'normal') continue;
      expect(q.timeMs).toBe(q.kind === 'write' ? 30_000 : 5_000);
    }
  });

  it('practice uses only the given flags', () => {
    const qs = generateQuestions('tourist', 10, [], TIMES, ['fi', 'se', 'no']);
    expect(qs.map(q => q.code).sort()).toEqual(['fi', 'no', 'se']);
  });
});

describe('hints', () => {
  it('the letter hint shows the first letter and the length, and keeps spaces and hyphens', () => {
    expect(letterHint('fi')).toBe('F _ _ _ _ _ _');
    expect(letterHint('gb')).toBe(`U${' _'.repeat(5)}   _${' _'.repeat(6)}`);
    expect(letterHint('gw')).toContain('-'); // Guinea-Bissau
  });

  it('50/50 removes two wrong options, never the correct one', () => {
    for (let i = 0; i < 50; i++) {
      const q = { code: 'fi', kind: 'choice' as const, display: 'normal' as const, options: ['fi', 'ar', 'au', 'us'], timeMs: 10_000 };
      const removed = fiftyFiftyHint(q);
      expect(removed).toHaveLength(2);
      expect(removed).not.toContain('fi');
    }
  });
});

describe('country data', () => {
  it('country codes are unique and each has a tier from 1 to 4', () => {
    expect(new Set(COUNTRIES.map(c => c.code)).size).toBe(COUNTRIES.length);
    for (const c of COUNTRIES) expect([1, 2, 3, 4]).toContain(c.tier);
  });
  it('groups of look-alikes contain only known countries', () => {
    const codes = new Set(COUNTRIES.map(c => c.code));
    for (const code of LOOKALIKES.flat()) expect(codes.has(code), code).toBe(true);
  });
});
