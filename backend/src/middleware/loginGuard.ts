// Login limit per account. A limit per IP address (rateLimit) is not enough alone, because an attacker can
// change IP address (e.g. a VPN or a botnet) and guess one account's password. This counts failed attempts
// per account.
//
// Trade-off: the limit can lock the account for its real owner too for a while, if someone is guessing the
// password. That is why the lock is short and not permanent.
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map<string, { count: number; resetAt: number }>();

const keyFor = (username: string) => username.normalize('NFKC').toLowerCase();

// Returns the waiting time in seconds if the account is locked
export function loginLockedFor(username: string): number | null {
  const entry = failures.get(keyFor(username));
  if (!entry || entry.resetAt <= Date.now() || entry.count < MAX_FAILURES) return null;
  return Math.ceil((entry.resetAt - Date.now()) / 1000);
}

// Returns true when this attempt locked the account (for the security log)
export function recordLoginFailure(username: string): boolean {
  const key = keyFor(username);
  const now = Date.now();
  let entry = failures.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + WINDOW_MS };
    failures.set(key, entry);
  }
  entry.count += 1;
  if (failures.size > 10_000) {
    for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  }
  return entry.count === MAX_FAILURES;
}

export function clearLoginFailures(username: string) {
  failures.delete(keyFor(username));
}
