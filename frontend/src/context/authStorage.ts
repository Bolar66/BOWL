// The login is stored both per tab (sessionStorage) and permanently (localStorage). The tab's own login wins,
// so different tabs can have different users (handy when testing). A new tab starts as the user who logged in
// last.
export function readStored(key: string): string | null {
  try {
    return sessionStorage.getItem(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Socket connections always read the token from here when they connect, so a token renewed in the background
// is taken into use without breaking an open game connection
export function currentToken(): string | null {
  return readStored('token');
}

export function writeStored(key: string, value: string | null) {
  try {
    for (const storage of [sessionStorage, localStorage]) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    }
  } catch {
    // No browser storage (e.g. private mode): the login is kept only in memory
  }
}
