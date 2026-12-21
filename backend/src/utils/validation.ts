import { isWeakPassword } from '../auth/commonPasswords';

// Asiakkaalta tulevaan dataan ei voi luottaa: apufunktiot syötteiden tarkistamiseen.

// Numero sallitulle välille; kaikki muu (teksti, NaN, objektit) korvataan oletusarvolla
export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.min(Math.max(n, min), max);
}

// Käyttäjän tunniste osoitteessa (esim. /api/friends/42): positiivinen kokonaisluku, joka mahtuu
// tietokannan integer-tyyppiin. Muuten esim. 99999999999 aiheuttaisi tietokantavirheen (500).
export function parseUserId(value: unknown): number | null {
  const n = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
}

// Huonekoodit ovat 4 merkkiä (A–Z, 2–9). Palauttaa normalisoidun koodin tai null.
export function parseRoomCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9]{4}$/.test(code) ? code : null;
}

// Kirjoitusjärjestelmät, joita nimimerkissä ei saa sekoittaa. Japani (kanjit ja kanat) ja korea
// (hangul ja kanjit) käyttävät luonnostaan useampaa, joten ne ovat omia ryhmiään.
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

// Monessa kirjoitusjärjestelmässä on latinalaisen näköisiä kirjaimia (kyrillinen "а", kreikkalainen
// "ο"). Jos niitä saisi sekoittaa, "Vіlle" näyttäisi kaverilistassa samalta kuin "Ville".
function mixesScripts(text: string): boolean {
  const groups = new Set<string>();
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    groups.add(SCRIPT_GROUPS.find(([, re]) => re.test(ch))?.[0] ?? 'other');
    if (groups.size > 1) return true;
  }
  return false;
}

// Nimimerkki: 2–20 merkkiä, kirjaimet (myös ääkköset), numerot, välilyönti, _ - .
// Estää näkymättömät ja suunnanvaihtomerkit sekä kirjoitusjärjestelmien sekoittamisen, joilla
// voisi esiintyä toisena pelaajana. NFKC-normalisointi yhdistää samannäköiset merkkimuodot
// (esim. leveä "Ｖ" → "V" ja erillinen pistemerkki + a → ä).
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

// Uuden salasanan sääntö (NIST SP 800-63B): vähintään 8 merkkiä, ei tunnettu vuotanut tai triviaali
// salasana eikä oma nimimerkki. Muita koostumussääntöjä (iso kirjain, erikoismerkki) ei vaadita.
// Yläraja: bcrypt käyttää vain 72 ensimmäistä tavua, ja hyvin pitkät salasanat hidastavat palvelinta.
// Vanhat, lyhyemmät salasanat toimivat kirjautumisessa edelleen; sääntö koskee vain uusia.
export function validatePassword(value: unknown, username?: string): string | null {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD_LENGTH) return `Salasanan pituus vähintään ${MIN_PASSWORD_LENGTH} merkkiä`;
  if (Buffer.byteLength(value) > 72) return 'Salasana on liian pitkä (enintään 72 merkkiä)';
  if (isWeakPassword(value, username)) return 'Salasana on liian helppo arvata — valitse jokin harvinaisempi';
  return null;
}

// Sähköposti on valinnainen; tyhjä merkkijono tarkoittaa ettei sähköpostia ole
export function validateEmail(value: unknown): { ok: true; email: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === '') return { ok: true, email: null };
  if (typeof value !== 'string') return { ok: false, error: 'Virheellinen sähköpostiosoite' };
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Virheellinen sähköpostiosoite' };
  }
  return { ok: true, email };
}
