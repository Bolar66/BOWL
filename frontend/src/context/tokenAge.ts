// The time a login token (JWT) was issued, in milliseconds. The signature is not checked here: the server
// does that. This is used only to decide when to renew the token.
export function tokenIssuedAt(token: string): number | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const payload: unknown = JSON.parse(json);
    if (payload && typeof payload === 'object' && 'iat' in payload && typeof payload.iat === 'number') return payload.iat * 1000;
  } catch {
    // A broken token: the server rejects it in any case
  }
  return null;
}
