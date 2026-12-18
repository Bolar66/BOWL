import { randomInt } from 'crypto';

// Ei sekoittuvia merkkejä: ei O, 0, I, 1.
// Koodi arvotaan kryptografisella satunnaisluvulla: Math.random() on ennustettavissa aiemmista
// tuloksista, jolloin seuraavat huonekoodit voisi arvata ja liittyä vieraisiin huoneisiin.
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CHARS[randomInt(CHARS.length)];
  }
  return code;
}
