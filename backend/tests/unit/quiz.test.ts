import { describe, expect, it } from 'vitest';
import {
  checkAnswer, countryByCode, fiftyFiftyHint, FULL_POINTS, generateQuestions, letterHint, MAX_SPEED_BONUS,
  normalizeName, scoreAnswer, type QuizLevel,
} from '../../src/games/flags/quiz';
import { COUNTRIES, LOOKALIKES } from '../../src/games/flags/countries';

const TIMES = { choiceSeconds: 10, writeSeconds: 20 };
const LEVELS: QuizLevel[] = ['tourist', 'backpacker', 'globetrotter', 'lottery'];

describe('normalizeName', () => {
  it('ohittaa kirjainkoon, välimerkit, välilyönnit ja aksentit', () => {
    expect(normalizeName("Côte d’Ivoire")).toBe('cotedivoire');
    expect(normalizeName('  Itävalta ')).toBe('itavalta');
    expect(normalizeName('Yhdistynyt kuningaskunta')).toBe('yhdistynytkuningaskunta');
    expect(normalizeName('Straße')).toBe('strasse');
  });
});

describe('checkAnswer', () => {
  it('hyväksyy suomen- ja englanninkielisen nimen sekä vaihtoehtoiset nimet', () => {
    expect(checkAnswer('fi', 'Suomi')).toBe('full');
    expect(checkAnswer('fi', 'finland')).toBe('full');
    expect(checkAnswer('se', 'Sverige')).toBe('full');
    expect(checkAnswer('us', 'USA')).toBe('full');
    expect(checkAnswer('gb', 'iso-britannia')).toBe('full');
    expect(checkAnswer('ci', "cote d'ivoire")).toBe('full');
    expect(checkAnswer('at', 'Itavalta')).toBe('full');
  });

  it('antaa puolet pisteistä pienestä kirjoitusvirheestä', () => {
    expect(checkAnswer('se', 'Ruotis')).toBe('half'); // vierekkäisten kirjainten vaihto = yksi virhe
    expect(checkAnswer('fi', 'Suom')).toBe('half');
    expect(checkAnswer('ci', 'Norsunluranikko')).toBe('half'); // pitkässä nimessä sallitaan kaksi
  });

  it('hylkää liian monta virhettä, tyhjän vastauksen ja toisen maan nimen', () => {
    expect(checkAnswer('fi', 'Sumoiii')).toBe('wrong');
    expect(checkAnswer('fi', '')).toBe('wrong');
    expect(checkAnswer('fi', '   ')).toBe('wrong');
    expect(checkAnswer('fi', 'Ruotsi')).toBe('wrong');
    expect(checkAnswer('ro', 'Tšad')).toBe('wrong');
  });

  it('jokaisen maan omat nimet tunnistetaan täysin oikeiksi', () => {
    for (const c of COUNTRIES) {
      expect(checkAnswer(c.code, c.fi), c.code).toBe('full');
      expect(checkAnswer(c.code, c.en), c.code).toBe('full');
    }
  });
});

describe('scoreAnswer', () => {
  it('väärä vastaus on aina 0', () => {
    expect(scoreAnswer('wrong', 0, 10_000)).toBe(0);
  });
  it('heti vastattu saa koko nopeusbonuksen, viime hetkellä ei bonusta', () => {
    expect(scoreAnswer('full', 0, 10_000)).toBe(FULL_POINTS + MAX_SPEED_BONUS);
    expect(scoreAnswer('full', 10_000, 10_000)).toBe(FULL_POINTS);
    expect(scoreAnswer('full', 5_000, 10_000)).toBe(FULL_POINTS + MAX_SPEED_BONUS / 2);
  });
  it('puolikas on puolet täysistä pisteistä', () => {
    expect(scoreAnswer('half', 0, 10_000)).toBe(Math.round((FULL_POINTS + MAX_SPEED_BONUS) / 2));
  });
  it('aikarajan ylitys ei anna negatiivista bonusta', () => {
    expect(scoreAnswer('full', 15_000, 10_000)).toBe(FULL_POINTS);
  });
});

describe('generateQuestions', () => {
  const lookalikeOf = (code: string) => new Set(LOOKALIKES.filter(g => g.includes(code)).flat().filter(c => c !== code));

  it.each(LEVELS)('%s: oikea määrä kysymyksiä, ei samaa lippua kahdesti', (level) => {
    for (const count of [10, 15, 20]) {
      const qs = generateQuestions(level, count, ['flagChoice', 'reveal', 'piece', 'mirror', 'trueFalse'], TIMES);
      expect(qs).toHaveLength(count);
      expect(new Set(qs.map(q => q.code)).size).toBe(count);
    }
  });

  it('monivalinnassa on 4 eri vaihtoehtoa ja oikea vastaus on mukana', () => {
    for (let i = 0; i < 30; i++) {
      for (const q of generateQuestions('lottery', 20, ['flagChoice'], TIMES)) {
        if (q.kind !== 'choice' && q.kind !== 'flagChoice') continue;
        expect(q.options).toHaveLength(4);
        expect(new Set(q.options).size).toBe(4);
        expect(q.options).toContain(q.code);
      }
    }
  });

  it('Turisti: vain tunnetuimmat liput ja pelkkää monivalintaa', () => {
    for (let i = 0; i < 20; i++) {
      for (const q of generateQuestions('tourist', 20, [], TIMES)) {
        expect(countryByCode(q.code).tier).toBe(1);
        expect(q.kind).toBe('choice');
      }
    }
  });

  it('vaikeutukset: peilikuva saa lyhyemmän lisäajan eikä vaikeutuksia tule lipun valintaan', () => {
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

  it('Maailmanmatkaaja: vastaus kirjoitetaan aina', () => {
    for (let i = 0; i < 20; i++) {
      for (const q of generateQuestions('globetrotter', 20, ['flagChoice', 'trueFalse', 'reveal', 'piece', 'mirror'], TIMES)) {
        expect(q.kind).toBe('write');
      }
    }
  });

  it('helpoilla tasoilla väärät vaihtoehdot eivät ole samannäköisiä lippuja', () => {
    for (let i = 0; i < 40; i++) {
      for (const level of ['tourist', 'backpacker'] as const) {
        for (const q of generateQuestions(level, 20, [], TIMES)) {
          const similar = lookalikeOf(q.code);
          for (const o of q.options ?? []) expect(similar.has(o), `${q.code} vs ${o}`).toBe(false);
        }
      }
    }
  });

  it('vaikeita lippuja (taso 3–4) ei tule kolmea peräkkäin', () => {
    for (let i = 0; i < 200; i++) {
      const tiers = generateQuestions('lottery', 20, [], TIMES).map(q => countryByCode(q.code).tier);
      let run = 0;
      for (const t of tiers) {
        run = t >= 3 ? run + 1 : 0;
        expect(run).toBeLessThan(3);
      }
    }
  });

  it('vastausaika seuraa hostin asetuksia', () => {
    const times = { choiceSeconds: 5, writeSeconds: 30 };
    for (const q of generateQuestions('backpacker', 20, [], times)) {
      if (q.display !== 'normal') continue;
      expect(q.timeMs).toBe(q.kind === 'write' ? 30_000 : 5_000);
    }
  });

  it('harjoitus käyttää vain annettuja lippuja', () => {
    const qs = generateQuestions('tourist', 10, [], TIMES, ['fi', 'se', 'no']);
    expect(qs.map(q => q.code).sort()).toEqual(['fi', 'no', 'se']);
  });
});

describe('vinkit', () => {
  it('kirjainvinkki näyttää alkukirjaimen ja pituuden, välilyönnit ja väliviivat säilyvät', () => {
    expect(letterHint('fi')).toBe('S _ _ _ _');
    expect(letterHint('gb')).toBe(`Y${' _'.repeat(9)}   _${' _'.repeat(12)}`);
    expect(letterHint('gw')).toContain('-'); // Guinea-Bissau
  });

  it('50/50 poistaa kaksi väärää vaihtoehtoa, ei koskaan oikeaa', () => {
    for (let i = 0; i < 50; i++) {
      const q = { code: 'fi', kind: 'choice' as const, display: 'normal' as const, options: ['fi', 'ar', 'au', 'us'], timeMs: 10_000 };
      const removed = fiftyFiftyHint(q);
      expect(removed).toHaveLength(2);
      expect(removed).not.toContain('fi');
    }
  });
});

describe('maatiedot', () => {
  it('maakoodit ovat yksilöllisiä ja jokaisella on taso 1–4', () => {
    expect(new Set(COUNTRIES.map(c => c.code)).size).toBe(COUNTRIES.length);
    for (const c of COUNTRIES) expect([1, 2, 3, 4]).toContain(c.tier);
  });
  it('samannäköisten ryhmissä on vain tunnettuja maita', () => {
    const codes = new Set(COUNTRIES.map(c => c.code));
    for (const code of LOOKALIKES.flat()) expect(codes.has(code), code).toBe(true);
  });
});
