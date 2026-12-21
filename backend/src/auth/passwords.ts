import bcrypt from 'bcrypt';

// Password hashes (bcrypt). Cost factor 12: one check takes about 0.2 s, which a person logging in does not
// notice but which makes cracking a leaked database about 4 times slower than a cost of 10.
const COST = 12;

// A guest account has no password; this marker takes the place of the hash and never matches anything
export const GUEST_PASSWORD_MARKER = 'guest';

// The check when no user is found: the same amount of work as a real check, so the response time does not
// reveal whether the account exists
const DUMMY_HASH = bcrypt.hashSync('ei-kenenkaan-salasana', COST);

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  if (!hash || hash === GUEST_PASSWORD_MARKER) {
    await bcrypt.compare(password, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(password, hash);
}

// A hash made with an older cost is updated the next time the user logs in
export function needsRehash(hash: string): boolean {
  return hash !== GUEST_PASSWORD_MARKER && bcrypt.getRounds(hash) < COST;
}
