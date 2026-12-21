import { isWeakPassword } from '../../src/auth/commonPasswords';
import { describe, expect, it } from 'vitest';
import { clampNumber, parseRoomCode, validateEmail, validatePassword, validateUsername } from '../../src/utils/validation';
import { cleanChatText, CHAT_MAX_LENGTH } from '../../src/utils/chat';
import { normalizeFriendCode } from '../../src/utils/friendCode';
import { generateRoomCode } from '../../src/utils/roomCode';

describe('clampNumber', () => {
  it('rajaa välille ja pyöristää', () => {
    expect(clampNumber(50, 1, 10, 3)).toBe(10);
    expect(clampNumber(-5, 1, 10, 3)).toBe(1);
    expect(clampNumber(4.6, 1, 10, 3)).toBe(5);
  });
  it('korvaa kelvottoman syötteen oletuksella', () => {
    expect(clampNumber('7', 1, 10, 3)).toBe(3);
    expect(clampNumber(NaN, 1, 10, 3)).toBe(3);
    expect(clampNumber({}, 1, 10, 3)).toBe(3);
  });
});

describe('parseRoomCode', () => {
  it('normalisoi kelvollisen koodin', () => {
    expect(parseRoomCode(' ab2c ')).toBe('AB2C');
  });
  it('hylkää väärän pituiset ja muut tyypit', () => {
    expect(parseRoomCode('ABC')).toBeNull();
    expect(parseRoomCode('ABCDE')).toBeNull();
    expect(parseRoomCode('AB-C')).toBeNull();
    expect(parseRoomCode(1234)).toBeNull();
    expect(parseRoomCode(undefined)).toBeNull();
  });
  it('generoitu huonekoodi kelpaa aina', () => {
    for (let i = 0; i < 200; i++) expect(parseRoomCode(generateRoomCode())).not.toBeNull();
  });
});

describe('validateUsername', () => {
  it('hyväksyy ääkköset ja tiivistää välilyönnit', () => {
    expect(validateUsername('  Äijä   Öhö ')).toEqual({ ok: true, username: 'Äijä Öhö' });
  });
  it('hylkää liian lyhyen, liian pitkän ja näkymättömät merkit', () => {
    expect(validateUsername('a').ok).toBe(false);
    expect(validateUsername('x'.repeat(21)).ok).toBe(false);
    expect(validateUsername('Ville\u202E').ok).toBe(false);
    expect(validateUsername('<script>').ok).toBe(false);
    expect(validateUsername(42).ok).toBe(false);
  });
});

describe('validatePassword', () => {
  it('vaatii 8–72 tavua', () => {
    expect(validatePassword('kuusi7m')).not.toBeNull();
    expect(validatePassword('kuusi7mr')).toBeNull();
    expect(validatePassword('ä'.repeat(37))).not.toBeNull(); // 74 tavua
  });

  it('hylkää yleiset vuotaneet ja triviaalit salasanat', () => {
    for (const weak of ['12345678', 'Salasana123', 'QWERTY2026!', 'password1', 'aaaaaaaaa', '98765432', 'iloveyou']) {
      expect(validatePassword(weak), weak).not.toBeNull();
    }
  });

  it('hylkää oman nimimerkin, myös numeroilla jatkettuna', () => {
    expect(validatePassword('VilleKoo', 'villekoo')).not.toBeNull();
    expect(validatePassword('villekoo2026', 'VilleKoo')).not.toBeNull();
    expect(validatePassword('villekoo2026', 'Matti')).toBeNull();
  });

  it('heikkouden tarkistus pysyy nopeana pitkälläkin syötteellä (ei ReDoS)', () => {
    const started = performance.now();
    expect(isWeakPassword(`a${'0'.repeat(100_000)}x`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('ei vaadi koostumussääntöjä: pitkä tavallinen lause kelpaa', () => {
    expect(validatePassword('punainen polkupyörä')).toBeNull();
  });
});

describe('validateEmail', () => {
  it('sähköposti on valinnainen ja normalisoidaan', () => {
    expect(validateEmail('')).toEqual({ ok: true, email: null });
    expect(validateEmail(' Matti@Example.COM ')).toEqual({ ok: true, email: 'matti@example.com' });
    expect(validateEmail('ei-sahkoposti').ok).toBe(false);
  });
});

describe('cleanChatText', () => {
  it('poistaa ohjaus- ja suunnanvaihtomerkit ja tiivistää välit', () => {
    expect(cleanChatText('moi\u202E  kaikki\n')).toBe('moi kaikki');
  });
  it('tyhjä tai muu kuin teksti hylätään', () => {
    expect(cleanChatText('   ')).toBeNull();
    expect(cleanChatText(123)).toBeNull();
  });
  it('katkaisee pituuden merkkeinä, ei katkaise emojia kesken', () => {
    const text = cleanChatText('😀'.repeat(CHAT_MAX_LENGTH + 10))!;
    expect(Array.from(text)).toHaveLength(CHAT_MAX_LENGTH);
  });
});

describe('normalizeFriendCode', () => {
  it('hyväksyy näyttömuodon ja pienet kirjaimet', () => {
    expect(normalizeFriendCode('k7m-4qx')).toBe('K7M4QX');
  });
  it('hylkää sekoittuvat merkit ja väärän pituuden', () => {
    expect(normalizeFriendCode('K7M-4Q0')).toBeNull(); // 0 ei ole aakkostossa
    expect(normalizeFriendCode('K7M4Q')).toBeNull();
    expect(normalizeFriendCode(null)).toBeNull();
  });
});
