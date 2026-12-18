import { describe, expect, it } from 'vitest';
import { isAllowedPushEndpoint } from '../../src/utils/pushEndpoint';
import { parseUserId, validateUsername } from '../../src/utils/validation';
import { clearLoginFailures, loginLockedFor, recordLoginFailure } from '../../src/middleware/loginGuard';
import { generateRoomCode } from '../../src/utils/roomCode';

describe('isAllowedPushEndpoint', () => {
  it('hyväksyy selainvalmistajien ilmoituspalvelut', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://wns2-db5p.notify.windows.com/w/?token=abc',
      'https://web.push.apple.com/abc',
    ]) expect(isAllowedPushEndpoint(ok), ok).toBe(true);
  });

  it('hylkää muut osoitteet ja huijausyritykset', () => {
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

describe('validateUsername: esiintyminen toisena', () => {
  it('sallii eri kielten nimet', () => {
    for (const name of ['Ville', 'Väinö Ääkkönen', 'Иван', 'Ολυμπος', '田中さん', 'Bob_99']) {
      expect(validateUsername(name).ok, name).toBe(true);
    }
  });

  it('estää kirjoitusjärjestelmien sekoittamisen', () => {
    expect(validateUsername('V\u0456lle').ok).toBe(false); // kyrillinen і
    expect(validateUsername('P\u03bfp').ok).toBe(false); // kreikkalainen ο
  });

  it('normalisoi samannäköiset merkkimuodot', () => {
    expect(validateUsername('\uff36\uff49\uff4c\uff4c\uff45')).toEqual({ ok: true, username: 'Ville' }); // leveät merkit
    expect(validateUsername('ta\u0308ti')).toEqual({ ok: true, username: 't\u00e4ti' }); // erillinen pistemerkki
  });

  it('estää näkymättömät ja suunnanvaihtomerkit', () => {
    expect(validateUsername('Vil\u200ble').ok).toBe(false);
    expect(validateUsername('\u202eelliV').ok).toBe(false);
  });
});

describe('parseUserId', () => {
  it('hyväksyy vain tietokantaan mahtuvat positiiviset kokonaisluvut', () => {
    expect(parseUserId('42')).toBe(42);
    for (const bad of ['0', '-1', '1.5', '1e3', '99999999999', '2147483648', 'abc', '', undefined]) {
      expect(parseUserId(bad), String(bad)).toBeNull();
    }
  });
});

describe('loginGuard', () => {
  it('lukitsee tunnuksen 10 väärän yrityksen jälkeen, kirjainkoosta riippumatta', () => {
    for (let i = 0; i < 9; i++) recordLoginFailure('Testi');
    expect(loginLockedFor('testi')).toBeNull();
    recordLoginFailure('TESTI');
    expect(loginLockedFor('Testi')).toBeGreaterThan(0);
    clearLoginFailures('testi');
    expect(loginLockedFor('Testi')).toBeNull();
  });
});

describe('generateRoomCode', () => {
  it('käyttää vain selkeitä merkkejä', () => {
    for (let i = 0; i < 200; i++) expect(generateRoomCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  });
});
