import { describe, expect, it } from 'vitest';
import { flagSchemas, kpslSchemas, parsePayload, triviaSchemas } from '../../src/realtime/schemas';
import { beats, RULES, SETTING_LIMITS, SYMBOLS_BY_MODE } from '../../../shared/kpsl';
import { sanitizeSettings } from '../../src/games/kpsl/rules';

// Schemas for socket messages: messages of the right shape (as the frontend sends them) pass, messages of the
// wrong shape are dropped, and in settings a wrong field is left out without dropping the whole message.

describe('rock-paper-scissors messages', () => {
  it('accepts the messages sent by the frontend', () => {
    expect(parsePayload(kpslSchemas['pick:submit'], { roomCode: 'ABC123', symbol: 'rock' })).toEqual({ roomCode: 'ABC123', symbol: 'rock' });
    expect(parsePayload(kpslSchemas['game:replay'], { roomCode: 'ABC123', autoStart: true, mode: 'extended', winsRequired: 5 }))
      .toEqual({ roomCode: 'ABC123', autoStart: true, mode: 'extended', winsRequired: 5 });
    expect(parsePayload(kpslSchemas['chat:send'], { roomCode: 'ABC123', emote: '👍' })).toMatchObject({ emote: '👍' });
  });

  it('drops messages of the wrong shape', () => {
    expect(parsePayload(kpslSchemas['pick:submit'], { roomCode: 'ABC123', symbol: 42 })).toBeNull();
    expect(parsePayload(kpslSchemas['pick:submit'], { symbol: 'rock' })).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], 'ABC123')).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], null)).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], [{ roomCode: 'ABC123' }])).toBeNull();
    expect(parsePayload(kpslSchemas['room:removeBot'], { roomCode: 'ABC123', userId: '-1' })).toBeNull();
    expect(parsePayload(kpslSchemas['room:join'], { roomCode: 'x'.repeat(1000) })).toBeNull();
  });

  it('in settings a wrong field is left out and the others are kept', () => {
    const data = parsePayload(kpslSchemas['settings:update'], {
      roomCode: 'ABC123', settings: { mode: 'tuntematon', winsRequired: '5', roundGap: 4 },
    });
    expect(data?.settings).toEqual({ roundGap: 4 });
    // Missing settings do not drop the message
    expect(parsePayload(kpslSchemas['settings:update'], { roomCode: 'ABC123', settings: 'roskaa' })?.settings).toEqual({});
  });

  it('extra fields do not reach the handler', () => {
    const data = parsePayload(kpslSchemas['room:join'], { roomCode: 'ABC123', __proto__: { admin: true }, isHost: true });
    expect(data).toEqual({ roomCode: 'ABC123' });
  });
});

describe('flag quiz messages', () => {
  it('accepts an answer as text, a number or a boolean', () => {
    for (const value of ['Suomi', 2, true]) {
      expect(parsePayload(flagSchemas['fq:answer'], { index: 0, value })).toEqual({ index: 0, value });
    }
    expect(parsePayload(flagSchemas['fq:answer'], { index: 0, value: { olio: 1 } })).toBeNull();
    expect(parsePayload(flagSchemas['fq:answer'], { index: '0', value: 'Suomi' })).toBeNull();
  });

  it('unknown extras are left out and known ones kept', () => {
    const data = parsePayload(flagSchemas['fq:settings'], { settings: { level: 'backpacker', extras: ['mirror', 'huijaus', 'reveal'] } });
    expect(data?.settings).toEqual({ level: 'backpacker', extras: ['reveal', 'mirror'] });
  });

  it('the type of hint is limited', () => {
    expect(parsePayload(flagSchemas['fq:hint'], { index: 1, type: 'fifty' })).toEqual({ index: 1, type: 'fifty' });
    expect(parsePayload(flagSchemas['fq:hint'], { index: 1, type: 'answer' })).toBeNull();
  });

  it('the ready message is read as before (only false takes readiness back)', () => {
    expect(parsePayload(flagSchemas['fq:ready'], { ready: false })).toEqual({ ready: false });
    expect(parsePayload(flagSchemas['fq:ready'], {})).toEqual({ ready: true });
  });
});

describe('trivia quiz messages', () => {
  it('an answer is a number, a list of options or true or false, and a topic one of the seven', () => {
    for (const value of [1992, [3, 0, 1, 2], true]) expect(parsePayload(triviaSchemas['tv:answer'], { index: 0, value })).toEqual({ index: 0, value });
    for (const value of ['1992', null, NaN, Infinity, { $gt: 0 }, ['0'], [0.5], Array(7).fill(0)]) {
      expect(parsePayload(triviaSchemas['tv:answer'], { index: 0, value })).toBeNull();
    }
    expect(parsePayload(triviaSchemas['tv:pickTopic'], { topic: 'history' })).toEqual({ topic: 'history' });
    expect(parsePayload(triviaSchemas['tv:pickTopic'], { topic: '__proto__' })).toBeNull();
    expect(parsePayload(triviaSchemas['tv:pickTopic'], { topic: 'food', boost: true })).toEqual({ topic: 'food', boost: true });
  });

  it('chips and the answers of the opening contest are whole numbers', () => {
    expect(parsePayload(triviaSchemas['tv:chip'], { topic: 'food', value: 40, secret: true })).toEqual({ topic: 'food', value: 40, secret: true });
    for (const chip of [{ topic: 'food', value: 40 }, { topic: 'food', value: '40', secret: true }, { topic: 'x', value: 40, secret: false }, { topic: 'food', value: 0.5, secret: false }]) {
      expect(parsePayload(triviaSchemas['tv:chip'], chip)).toBeNull();
    }
    expect(parsePayload(triviaSchemas['tv:openingAnswer'], { value: -1 })).toEqual({ value: -1 });
    for (const value of [-2, 60_001, 1.5, NaN, '5']) expect(parsePayload(triviaSchemas['tv:openingAnswer'], { value })).toBeNull();
  });
});

describe('shared rules (shared/kpsl.ts)', () => {
  it('every hand beats exactly half of the others and every pair has a result', () => {
    for (const mode of ['classic', 'extended'] as const) {
      const symbols = SYMBOLS_BY_MODE[mode];
      for (const a of symbols) {
        expect(symbols.filter(b => beats(mode, a, b))).toHaveLength((symbols.length - 1) / 2);
        for (const b of symbols) if (a !== b) expect(beats(mode, a, b)).not.toBe(beats(mode, b, a));
      }
    }
    expect(RULES.every(r => SYMBOLS_BY_MODE.extended.includes(r.from) && SYMBOLS_BY_MODE.extended.includes(r.to))).toBe(true);
  });

  it('the server limits the settings to the same range as the lobby', () => {
    const low = sanitizeSettings({ winsRequired: -5, firstRoundSeconds: 0, laterRoundSeconds: 0, roundGap: 0 });
    const high = sanitizeSettings({ winsRequired: 99, firstRoundSeconds: 99, laterRoundSeconds: 99, roundGap: 99 });
    for (const key of ['winsRequired', 'firstRoundSeconds', 'laterRoundSeconds', 'roundGap'] as const) {
      expect(low[key]).toBe(SETTING_LIMITS[key].min);
      expect(high[key]).toBe(SETTING_LIMITS[key].max);
    }
  });
});
