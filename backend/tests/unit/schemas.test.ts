import { describe, expect, it } from 'vitest';
import { flagSchemas, kpslSchemas, parsePayload } from '../../src/realtime/schemas';
import { beats, RULES, SETTING_LIMITS, SYMBOLS_BY_MODE } from '../../../shared/kpsl';
import { sanitizeSettings } from '../../src/games/kpsl/rules';

// Socket-viestien skeemat: oikean muotoiset viestit (sellaisina kuin frontend ne lähettää) menevät
// läpi, väärän muotoiset hylätään, ja asetuksissa väärä kenttä jätetään pois hylkäämättä koko viestiä.

describe('kivi-paperi-sakset-viestit', () => {
  it('hyväksyy frontendin lähettämät viestit', () => {
    expect(parsePayload(kpslSchemas['pick:submit'], { roomCode: 'ABC123', symbol: 'rock' })).toEqual({ roomCode: 'ABC123', symbol: 'rock' });
    expect(parsePayload(kpslSchemas['game:replay'], { roomCode: 'ABC123', autoStart: true, mode: 'extended', winsRequired: 5 }))
      .toEqual({ roomCode: 'ABC123', autoStart: true, mode: 'extended', winsRequired: 5 });
    expect(parsePayload(kpslSchemas['chat:send'], { roomCode: 'ABC123', emote: '👍' })).toMatchObject({ emote: '👍' });
  });

  it('hylkää väärän muotoiset viestit', () => {
    expect(parsePayload(kpslSchemas['pick:submit'], { roomCode: 'ABC123', symbol: 42 })).toBeNull();
    expect(parsePayload(kpslSchemas['pick:submit'], { symbol: 'rock' })).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], 'ABC123')).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], null)).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], [{ roomCode: 'ABC123' }])).toBeNull();
    expect(parsePayload(kpslSchemas['room:removeBot'], { roomCode: 'ABC123', userId: '-1' })).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], { roomCode: 'x'.repeat(1000) })).toBeNull();
  });

  it('asetuksissa väärä kenttä jätetään pois, muut säilyvät', () => {
    const data = parsePayload(kpslSchemas['settings:update'], {
      roomCode: 'ABC123', settings: { mode: 'tuntematon', winsRequired: '5', roundGap: 4 },
    });
    expect(data?.settings).toEqual({ roundGap: 4 });
    // Puuttuvat asetukset eivät hylkää viestiä
    expect(parsePayload(kpslSchemas['settings:update'], { roomCode: 'ABC123', settings: 'roskaa' })?.settings).toEqual({});
  });

  it('ylimääräiset kentät eivät päädy käsittelijälle', () => {
    const data = parsePayload(kpslSchemas['room:join'], { roomCode: 'ABC123', __proto__: { admin: true }, isHost: true });
    expect(data).toEqual({ roomCode: 'ABC123' });
  });
});

describe('lippuvisan viestit', () => {
  it('hyväksyy vastauksen tekstinä, numerona tai totuusarvona', () => {
    for (const value of ['Suomi', 2, true]) {
      expect(parsePayload(flagSchemas['fq:answer'], { index: 0, value })).toEqual({ index: 0, value });
    }
    expect(parsePayload(flagSchemas['fq:answer'], { index: 0, value: { olio: 1 } })).toBeNull();
    expect(parsePayload(flagSchemas['fq:answer'], { index: '0', value: 'Suomi' })).toBeNull();
  });

  it('tuntemattomat lisätavat jätetään pois ja tunnetut säilyvät', () => {
    const data = parsePayload(flagSchemas['fq:settings'], { settings: { level: 'backpacker', extras: ['mirror', 'huijaus', 'reveal'] } });
    expect(data?.settings).toEqual({ level: 'backpacker', extras: ['reveal', 'mirror'] });
  });

  it('vinkin tyyppi on rajattu', () => {
    expect(parsePayload(flagSchemas['fq:hint'], { index: 1, type: 'fifty' })).toEqual({ index: 1, type: 'fifty' });
    expect(parsePayload(flagSchemas['fq:hint'], { index: 1, type: 'answer' })).toBeNull();
  });

  it('valmis-viesti tulkitaan kuten ennenkin (vain false perii valmiuden)', () => {
    expect(parsePayload(flagSchemas['fq:ready'], { ready: false })).toEqual({ ready: false });
    expect(parsePayload(flagSchemas['fq:ready'], {})).toEqual({ ready: true });
  });
});

describe('jaetut säännöt (shared/kpsl.ts)', () => {
  it('jokainen käsi voittaa täsmälleen puolet muista ja jokainen pari ratkeaa', () => {
    for (const mode of ['classic', 'extended'] as const) {
      const symbols = SYMBOLS_BY_MODE[mode];
      for (const a of symbols) {
        expect(symbols.filter(b => beats(mode, a, b))).toHaveLength((symbols.length - 1) / 2);
        for (const b of symbols) if (a !== b) expect(beats(mode, a, b)).not.toBe(beats(mode, b, a));
      }
    }
    expect(RULES.every(r => SYMBOLS_BY_MODE.extended.includes(r.from) && SYMBOLS_BY_MODE.extended.includes(r.to))).toBe(true);
  });

  it('palvelin rajaa asetukset samoihin rajoihin, joita aula käyttää', () => {
    const low = sanitizeSettings({ winsRequired: -5, firstRoundSeconds: 0, laterRoundSeconds: 0, roundGap: 0 });
    const high = sanitizeSettings({ winsRequired: 99, firstRoundSeconds: 99, laterRoundSeconds: 99, roundGap: 99 });
    for (const key of ['winsRequired', 'firstRoundSeconds', 'laterRoundSeconds', 'roundGap'] as const) {
      expect(low[key]).toBe(SETTING_LIMITS[key].min);
      expect(high[key]).toBe(SETTING_LIMITS[key].max);
    }
  });
});
