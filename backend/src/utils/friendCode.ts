import { randomInt } from 'crypto';
import { pool } from '../db/pool';
import { isUniqueViolation } from './errors';

// Friend code: 6 characters without easily confused ones (0/O, 1/I/L). Shown as K7M-4QX.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomCode() {
  let code = '';
  for (let i = 0; i < 6; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

// Accepts forms such as "K7M-4QX" and "k7m4qx"; returns the normalised code or null
export function normalizeFriendCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== 6) return null;
  for (const ch of code) if (!ALPHABET.includes(ch)) return null;
  return code;
}

// Gives the user a new code (also when replacing one); tries again if the code happens to be in use
export async function assignFriendCode(userId: number): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    try {
      await pool.query('UPDATE users SET friend_code = $1 WHERE id = $2', [code, userId]);
      return code;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err; // something other than a uniqueness error
    }
  }
  throw new Error('Creating a friend code failed');
}
