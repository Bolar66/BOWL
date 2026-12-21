import { SERVER_URL } from '../config';
import { writeStored } from '../context/authStorage';
import { markMovedGuidePending } from './movedGuide';

// A one-time move of the login from the old address (the backend's address, where the game used to be). A
// browser keeps a login per address, so the old address sends it here in the # part of the URL, which is
// never sent to a server. The move is accepted only when the visitor came from the old address: another site
// cannot log the user in to someone else's account. A mark for AuthContext: fetch the profile picture once
// after the move
export const HANDOFF_SYNC_KEY = 'bowl-handoff-sync';

function receiveLoginHandoff() {
  const match = /^#handoff=([A-Za-z0-9_-]+)$/.exec(window.location.hash);
  if (!match) return;
  // The one-time data is removed from the address bar and the browser history at once, whether it was used or
  // not
  history.replaceState(history.state, '', window.location.pathname + window.location.search);

  if (!SERVER_URL || !document.referrer) return;
  try {
    if (new URL(document.referrer).origin !== new URL(SERVER_URL).origin) return;
    const json = new TextDecoder().decode(
      Uint8Array.from(atob(match[1]!.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    );
    const data: unknown = JSON.parse(json);
    if (!isHandoff(data)) return;
    writeStored('token', data.token);
    writeStored('user', JSON.stringify(data.user));
    sessionStorage.setItem(HANDOFF_SYNC_KEY, '1');
    markMovedGuidePending();
    // Of the settings only known keys are accepted (the same list as on the backend's handoff page)
    for (const key of PREF_KEYS) {
      const value = data.prefs?.[key];
      if (typeof value === 'string' && value.length <= 2000) localStorage.setItem(key, value);
    }
  } catch {
    // An invalid handoff: the user logs in the usual way
  }
}

const PREF_KEYS = ['bowl-theme', 'kpsl-audio', 'bowl-whats-new', 'bowl-flag-solo-settings'];

function isHandoff(data: unknown): data is { token: string; user: { id: number; username: string }; prefs?: Record<string, unknown> } {
  if (typeof data !== 'object' || data === null) return false;
  const { token, user } = data as { token?: unknown; user?: unknown };
  if (typeof token !== 'string' || token.length > 2000 || typeof user !== 'object' || user === null) return false;
  const { id, username } = user as { id?: unknown; username?: unknown };
  return typeof id === 'number' && typeof username === 'string';
}

receiveLoginHandoff();
