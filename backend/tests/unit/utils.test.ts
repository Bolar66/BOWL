import { isWeakPassword } from '../../src/auth/commonPasswords';
import { describe, expect, it } from 'vitest';
import { clampNumber, parseRoomCode, validateEmail, validatePassword, validateUsername } from '../../src/utils/validation';
import { cleanChatText, CHAT_MAX_LENGTH } from '../../src/utils/chat';
import { normalizeFriendCode } from '../../src/utils/friendCode';
import { generateRoomCode } from '../../src/utils/roomCode';

describe('clampNumber', () => {
  it('limits to the range and rounds', () => {
    expect(clampNumber(50, 1, 10, 3)).toBe(10);
    expect(clampNumber(-5, 1, 10, 3)).toBe(1);
    expect(clampNumber(4.6, 1, 10, 3)).toBe(5);
  });
  it('replaces invalid input with the default', () => {
    expect(clampNumber('7', 1, 10, 3)).toBe(3);
    expect(clampNumber(NaN, 1, 10, 3)).toBe(3);
    expect(clampNumber({}, 1, 10, 3)).toBe(3);
  });
});

describe('parseRoomCode', () => {
  it('normalises a valid code', () => {
    expect(parseRoomCode(' ab2c ')).toBe('AB2C');
  });
  it('rejects the wrong length and other types', () => {
    expect(parseRoomCode('ABC')).toBeNull();
    expect(parseRoomCode('ABCDE')).toBeNull();
    expect(parseRoomCode('AB-C')).toBeNull();
    expect(parseRoomCode(1234)).toBeNull();
    expect(parseRoomCode(undefined)).toBeNull();
  });
  it('a generated room code is always valid', () => {
    for (let i = 0; i < 200; i++) expect(parseRoomCode(generateRoomCode())).not.toBeNull();
  });
});

describe('validateUsername', () => {
  it('accepts ä and ö and collapses spaces', () => {
    expect(validateUsername('  Äijä   Öhö ')).toEqual({ ok: true, username: 'Äijä Öhö' });
  });
  it('rejects a name that is too short, too long or has invisible characters', () => {
    expect(validateUsername('a').ok).toBe(false);
    expect(validateUsername('x'.repeat(21)).ok).toBe(false);
    expect(validateUsername('Ville\u202E').ok).toBe(false);
    expect(validateUsername('<script>').ok).toBe(false);
    expect(validateUsername(42).ok).toBe(false);
  });
});

describe('validatePassword', () => {
  it('requires 8–72 bytes', () => {
    expect(validatePassword('kuusi7m')).not.toBeNull();
    expect(validatePassword('kuusi7mr')).toBeNull();
    expect(validatePassword('ä'.repeat(37))).not.toBeNull(); // 74 bytes
  });

  it('rejects common leaked and trivial passwords', () => {
    for (const weak of ['12345678', 'Salasana123', 'QWERTY2026!', 'password1', 'aaaaaaaaa', '98765432', 'iloveyou']) {
      expect(validatePassword(weak), weak).not.toBeNull();
    }
  });

  it('rejects the own username, also with digits added', () => {
    expect(validatePassword('VilleKoo', 'villekoo')).not.toBeNull();
    expect(validatePassword('villekoo2026', 'VilleKoo')).not.toBeNull();
    expect(validatePassword('villekoo2026', 'Matti')).toBeNull();
  });

  it('the weakness check stays fast with long input (no ReDoS)', () => {
    const started = performance.now();
    expect(isWeakPassword(`a${'0'.repeat(100_000)}x`)).toBe(false);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('has no composition rules: a long ordinary sentence is fine', () => {
    expect(validatePassword('punainen polkupyörä')).toBeNull();
  });
});

describe('validateEmail', () => {
  it('the e-mail address is optional and gets normalised', () => {
    expect(validateEmail('')).toEqual({ ok: true, email: null });
    expect(validateEmail(' Matti@Example.COM ')).toEqual({ ok: true, email: 'matti@example.com' });
    expect(validateEmail('ei-sahkoposti').ok).toBe(false);
  });
});

describe('cleanChatText', () => {
  it('removes control characters and direction marks, and collapses spaces', () => {
    expect(cleanChatText('moi\u202E  kaikki\n')).toBe('moi kaikki');
  });
  it('drops an empty message or anything other than text', () => {
    expect(cleanChatText('   ')).toBeNull();
    expect(cleanChatText(123)).toBeNull();
  });
  it('drops a message with no visible character', () => {
    for (const blank of ['\u3164', '\u3164 \uffa0\u115f', '\u200d', '\ufe0f\u2060', '\u00ad', '\u2800\u2800']) {
      expect(cleanChatText(blank), JSON.stringify(blank)).toBeNull();
    }
    // The visible part is left outside the maximum length
    expect(cleanChatText('\u3164'.repeat(CHAT_MAX_LENGTH) + 'moi')).toBeNull();
  });
  it('keeps the invisible characters that emoji are made of', () => {
    // A family (joiner U+200D), a red heart (variation selector U+FE0F), a keycap and the flag of Scotland (tags)
    for (const emoji of [
      '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}', '\u2764\ufe0f', '1\ufe0f\u20e3',
      '\u{1f3f4}\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}',
    ]) {
      expect(cleanChatText(emoji), JSON.stringify(emoji)).toBe(emoji);
      expect(cleanChatText(`moi ${emoji}`)).toBe(`moi ${emoji}`);
    }
  });
  it('cuts the length in characters and never in the middle of an emoji', () => {
    const text = cleanChatText('😀'.repeat(CHAT_MAX_LENGTH + 10))!;
    expect(Array.from(text)).toHaveLength(CHAT_MAX_LENGTH);
  });
});

describe('normalizeFriendCode', () => {
  it('accepts the display form and lower case', () => {
    expect(normalizeFriendCode('k7m-4qx')).toBe('K7M4QX');
  });
  it('rejects easily confused characters and the wrong length', () => {
    expect(normalizeFriendCode('K7M-4Q0')).toBeNull(); // 0 is not in the alphabet
    expect(normalizeFriendCode('K7M4Q')).toBeNull();
    expect(normalizeFriendCode(null)).toBeNull();
  });
});
