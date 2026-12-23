// A look inside a login token (JWT). The signature is not checked here: the server does that. This is used only to decide
// when to renew the token, and whether two tokens belong to the same login.
function readPayload(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const payload: unknown = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return payload && typeof payload === 'object' ? payload as Record<string, unknown> : null;
  } catch {
    // A broken token: the server rejects it in any case
    return null;
  }
}

// A token over a day old is exchanged for a new one, so an active player is not logged out
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

// A renewed token is a different one, but the number of the login (sid) stays
export function isSameLogin(a: string, b: string): boolean {
  if (a === b) return true;
  const sid = readPayload(a)?.sid;
  return sid !== undefined && sid === readPayload(b)?.sid;
}

export function shouldRenew(token: string, now = Date.now()): boolean {
  const payload = readPayload(token);
  if (!payload || typeof payload.iat !== 'number') return false;
  // A token without the number of its login (sid) is from the time when logging out did not reach the server
  return payload.sid === undefined || now - payload.iat * 1000 >= RENEW_AFTER_MS;
}
