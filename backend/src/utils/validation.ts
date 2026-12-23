import { isWeakPassword } from '../auth/commonPasswords';

// Data from the client cannot be trusted: helpers for checking input.

// Limits a number to the allowed range; anything else (text, NaN, objects) is replaced with the default
export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(Math.max(n, min), max);
}

// A user id in an address (e.g. /api/friends/42): a positive integer that fits the database's integer type.
// Otherwise e.g. 99999999999 would cause a database error (500).
export function parseUserId(value: unknown): number | null {
  const n = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
}

// Characters that show nothing: joiners, variation selectors, direction marks and fillers. Some of them count
// as letters (the Hangul fillers U+115F, U+1160, U+3164 and U+FFA0).
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u;

// Is there anything to see in the text? An emoji may contain invisible characters (the joiner U+200D, the
// variation selector U+FE0F), so they are not removed from a text, but alone they are not enough. The blank
// Braille pattern U+2800 looks empty too, although Unicode counts it as a symbol.
export function hasVisibleText(text: string): boolean {
  return /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text);
}

// One emoji, also one that is made of several, such as a person and a skin colour or a profession. Text is not an emoji: it
// would be a second name, in the big picture of the player, past the rules of usernames.
export function isEmoji(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 16
    && value.split('\u200d').every(part => /^\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]?$/u.test(part));
}

// Room codes have 4 characters (A–Z, 2–9). Returns the normalised code or null.
export function parseRoomCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{4}$/.test(code) ? code : null;
}

// Writing systems that must not be mixed in a username. Japanese (kanji and kana) and Korean (hangul and
// hanja) naturally use more than one, so they are groups of their own.
const SCRIPT_GROUPS: [string, RegExp][] = [
  ['latin', /\p{Script=Latin}/u],
  ['cyrillic', /\p{Script=Cyrillic}/u],
  ['greek', /\p{Script=Greek}/u],
  ['cjk', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u],
  ['arabic', /\p{Script=Arabic}/u],
  ['hebrew', /\p{Script=Hebrew}/u],
  ['armenian', /\p{Script=Armenian}/u],
  ['georgian', /\p{Script=Georgian}/u],
  ['thai', /\p{Script=Thai}/u],
  ['devanagari', /\p{Script=Devanagari}/u],
];

// Many writing systems have letters that look Latin (Cyrillic "а", Greek "ο"). If they could be mixed,
// "Vіlle" would look the same as "Ville" in a friend list.
function mixesScripts(text: string): boolean {
  const groups = new Set<string>();
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    groups.add(SCRIPT_GROUPS.find(([, re]) => re.test(ch))?.[0] ?? 'other');
    if (groups.size > 1) return true;
  }
  return false;
}

// Phonetic letters belong to the Latin script, so mixesScripts does not catch them, but many look the same as
// a normal letter: "Kɑlle" (U+0251) and "Kalle". The blocks IPA Extensions, Phonetic Extensions (and its
// supplement), Latin Extended-D and Latin Extended-E are left out completely. This also leaves out a few
// letters of real languages, such as the Azerbaijani "ə" (U+0259).
const PHONETIC_LETTERS = /[\u0250-\u02af\u1d00-\u1dbf\ua720-\ua7ff\uab30-\uab6f]/;

// Username: 2–20 characters, letters (including ä and ö), digits, space, _ - . Blocks invisible characters,
// direction marks, phonetic letters and mixed writing systems, which could be used to impersonate another
// player. NFKC normalisation merges look-alike forms (e.g. full-width "Ｖ" → "V", and a separate diaeresis +
// a → ä). Login does not use this, so accounts with an older name still work.
export function validateUsername(value: unknown, min = 2): { ok: true; username: string } | { ok: false; error: string } {
  if (typeof value !== 'string') return { ok: false, error: 'A name is required' };
  const username = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (username.length < min || username.length > 20) {
    return { ok: false, error: `The name must have ${min}–20 characters` };
  }
  if (INVISIBLE.test(username)) {
    return { ok: false, error: 'The name can’t have invisible characters' };
  }
  if (PHONETIC_LETTERS.test(username)) {
    return { ok: false, error: 'The name can’t have phonetic letters' };
  }
  if (!/^[\p{L}\p{N}_.\- ]+$/u.test(username)) {
    return { ok: false, error: 'The name can only have letters, numbers, spaces and the characters _ - .' };
  }
  if (mixesScripts(username)) {
    return { ok: false, error: 'The name can’t mix letters from different writing systems' };
  }
  return { ok: true, username };
}

export const MIN_PASSWORD_LENGTH = 8;

// The rule for a new password (NIST SP 800-63B): at least 8 characters, not a known leaked or trivial
// password, and not the user's own username. No other composition rules (capital letter, symbol). Upper
// limit: bcrypt uses only the first 72 bytes, and very long passwords slow down the server. Old, shorter
// passwords still work for logging in; the rule applies only to new ones.
export function validatePassword(value: unknown, username?: string): string | null {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD_LENGTH) return `The password must have at least ${MIN_PASSWORD_LENGTH} characters`;
  if (Buffer.byteLength(value) > 72) return 'The password is too long (at most 72 characters)';
  if (isWeakPassword(value, username)) return 'The password is too easy to guess. Choose a less common one.';
  return null;
}

// The e-mail address is optional; an empty string means there is none
export function validateEmail(value: unknown): { ok: true; email: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') return { ok: true, email: null };
  if (typeof value !== 'string') return { ok: false, error: 'Invalid email address' };
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Invalid email address' };
  }
  return { ok: true, email };
}
