import { isSameLogin } from './tokenAge';

// The login is stored both per tab (sessionStorage) and permanently (localStorage). The tab's own login wins,
// so different tabs can have different users (handy when testing). A new tab starts as the user who logged in
// last.
type Key = 'token' | 'user';

function read(storage: () => Storage, key: Key): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}
const tab = () => sessionStorage, browser = () => localStorage;

export function readStored(key: Key): string | null {
  return read(tab, key) ?? read(browser, key);
}

// Socket connections always read the token from here when they connect, so a token renewed in the background
// is taken into use without breaking an open game connection
export function currentToken(): string | null {
  return readStored('token');
}

function write(storages: (() => Storage)[], login: { token: string; user: object } | null) {
  try {
    for (const storage of storages) {
      if (login) {
        storage().setItem('token', login.token);
        storage().setItem('user', JSON.stringify(login.user));
      } else {
        storage().removeItem('token');
        storage().removeItem('user');
      }
    }
  } catch {
    // No browser storage (e.g. private mode): the login is kept only in memory
  }
}

// A new tab makes the login its own. Otherwise its connections would change to another user who logs in in another tab.
export function keepLoginInTab() {
  try {
    if (sessionStorage.getItem('token')) return;
    for (const key of ['token', 'user'] as const) {
      const value = localStorage.getItem(key);
      if (value !== null) sessionStorage.setItem(key, value);
    }
  } catch {
    // No browser storage
  }
}

// The player logged in in this tab
export function storeLogin(token: string, user: object) {
  write([tab, browser], { token, user });
}

// The login of this tab was renewed (login) or it ended (null). Somebody may have logged in after it in another tab: that
// login stays where a new tab finds it.
export function changeLogin(login: { token: string; user: object } | null) {
  const mine = currentToken(), latest = read(browser, 'token');
  write(!latest || (mine && isSameLogin(mine, latest)) ? [tab, browser] : [tab], login);
}
