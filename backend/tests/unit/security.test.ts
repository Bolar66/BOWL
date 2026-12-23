import { describe, expect, it } from 'vitest';
import { isAllowedPushEndpoint } from '../../src/utils/pushEndpoint';
import { isEmoji, parseUserId, validateUsername } from '../../src/utils/validation';
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from '../../src/middleware/loginGuard';
import { generateRoomCode } from '../../src/utils/roomCode';

describe('isEmoji', () => {
  it('accepts the emoji of the app and ones that are made of several', () => {
    for (const ok of ['😎', '🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐯', '🤖', '👾', '🔥', '⚡', '🍕', '🎯', '👑', '🌵', '❤️', '👍🏽', '👩‍🚀', '🏴‍☠️']) expect(isEmoji(ok), ok).toBe(true);
  });

  it('rejects text, several emoji and other types', () => {
    for (const bad of ['', ' ', 'Ville', 'ADMIN 😎', '😎😎', '7', '#', '\ufe0f', '\u202e', '<b>', 7, ['😎'], {}]) expect(isEmoji(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('isAllowedPushEndpoint', () => {
  it('accepts the push services of browser vendors', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://wns2-db5p.notify.windows.com/w/?token=abc',
      'https://web.push.apple.com/abc',
    ]) expect(isAllowedPushEndpoint(ok), ok).toBe(true);
  });

  it('rejects other addresses and attempts to cheat', () => {
    for (const bad of [
      'https://evil.example/x',
      'https://fcm.googleapis.com.evil.example/x',
      'https://evilfcm.googleapis.com.example/x',
      'https://user:pass@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:444/x',
      'http://fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'ei osoite',
      42,
      `https://fcm.googleapis.com/${'a'.repeat(1000)}`,
    ]) expect(isAllowedPushEndpoint(bad), String(bad).slice(0, 60)).toBe(false);
  });
});

describe('validateUsername: impersonation', () => {
  it('allows names in different languages', () => {
    for (const name of [
      'Ville', 'Väinö Ääkkönen', 'Åke Öhman', 'Şükrü', 'Işık', 'Žofia', 'Nguyễn', 'Иван', 'Ολυμπος', '田中さん', 'さくら',
      '김민준', 'Bob_99',
    ]) {
      expect(validateUsername(name).ok, name).toBe(true);
    }
  });

  it('blocks mixing writing systems', () => {
    expect(validateUsername('V\u0456lle').ok).toBe(false); // Cyrillic і
    expect(validateUsername('P\u03bfp').ok).toBe(false); // Greek ο
  });

  it('normalises look-alike forms', () => {
    expect(validateUsername('\uff36\uff49\uff4c\uff4c\uff45')).toEqual({ ok: true, username: 'Ville' }); // full-width characters
    expect(validateUsername('ta\u0308ti')).toEqual({ ok: true, username: 't\u00e4ti' }); // a separate diaeresis
  });

  it('blocks invisible characters and direction marks', () => {
    expect(validateUsername('Vil\u200ble').ok).toBe(false);
    expect(validateUsername('\u202eelliV').ok).toBe(false);
  });

  it('blocks invisible characters that count as letters', () => {
    // Hangul fillers: U+3164 and U+FFA0 turn into U+1160 in the normalisation
    for (const name of ['\u3164\u3164\u3164', '\uffa0\uffa0', '\u115f\u1160', 'Vil\u3164le']) {
      expect(validateUsername(name).ok, JSON.stringify(name)).toBe(false);
    }
  });

  it('blocks phonetic letters that look like normal Latin letters', () => {
    for (const name of ['K\u0251lle', 'Ke\u0261a', '\u1d0dikko', '\ua731ami', 'V\uab35lle']) {
      expect(validateUsername(name).ok, JSON.stringify(name)).toBe(false);
    }
  });
});

describe('parseUserId', () => {
  it('accepts only positive integers that fit the database', () => {
    expect(parseUserId('42')).toBe(42);
    for (const bad of ['0', '-1', '1.5', '1e3', '99999999999', '2147483648', 'abc', '', undefined]) {
      expect(parseUserId(bad), String(bad)).toBeNull();
    }
  });
});

describe('loginGuard', () => {
  it('locks an account after 10 wrong attempts, ignoring case', () => {
    for (let i = 0; i < 9; i++) recordLoginFailure('Testi');
    expect(loginLockedFor('testi')).toBeNull();
    recordLoginFailure('TESTI');
    expect(loginLockedFor('Testi')).toBeGreaterThan(0);
    clearLoginFailures('testi');
    expect(loginLockedFor('Testi')).toBeNull();
  });
});

describe('generateRoomCode', () => {
  it('uses only clear characters', () => {
    for (let i = 0; i < 200; i++) expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  });
});
