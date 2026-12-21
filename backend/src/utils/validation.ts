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

// Username: 2–20 characters, letters (including ä and ö), digits, space, _ - . Blocks invisible characters,
// direction marks and mixed writing systems, which could be used to impersonate another player. NFKC
// normalisation merges look-alike forms (e.g. full-width "Ｖ" → "V", and a separate diaeresis + a → ä).
export function validateUsername(value: unknown, min = 2): { ok: true; username: string } | { ok: false; error: string } {
  if (typeof value !== 'string') return { ok: false, error: 'Nimimerkki vaaditaan' };
  const username = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (username.length < min || username.length > 20) {
    return { ok: false, error: `Nimimerkin pituus ${min}–20 merkkiä` };
  }
  if (!/^[\p{L}\p{N}_.\- ]+$/u.test(username)) {
    return { ok: false, error: 'Nimimerkissä saa olla vain kirjaimia, numeroita, välilyöntejä ja merkit _ - .' };
  }
  if (mixesScripts(username)) {
    return { ok: false, error: 'Nimimerkissä ei voi sekoittaa eri kirjoitusjärjestelmien kirjaimia' };
  }
  return { ok: true, username };
}

export const MIN_PASSWORD_LENGTH = 8;

// The rule for a new password (NIST SP 800-63B): at least 8 characters, not a known leaked or trivial
// password, and not the user's own username. No other composition rules (capital letter, symbol). Upper
// limit: bcrypt uses only the first 72 bytes, and very long passwords slow down the server. Old, shorter
// passwords still work for logging in; the rule applies only to new ones.
export function validatePassword(value: unknown, username?: string): string | null {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD_LENGTH) return `Salasanan pituus vähintään ${MIN_PASSWORD_LENGTH} merkkiä`;
  if (Buffer.byteLength(value) > 72) return 'Salasana on liian pitkä (enintään 72 merkkiä)';
  if (isWeakPassword(value, username)) return 'Salasana on liian helppo arvata — valitse jokin harvinaisempi';
  return null;
}

// The e-mail address is optional; an empty string means there is none
export function validateEmail(value: unknown): { ok: true; email: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') return { ok: true, email: null };
  if (typeof value !== 'string') return { ok: false, error: 'Virheellinen sähköpostiosoite' };
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Virheellinen sähköpostiosoite' };
  }
  return { ok: true, email };
}
