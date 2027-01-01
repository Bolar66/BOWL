import { useSyncExternalStore } from 'react';

// Is a new version of the server taking over? The old server tells it before it closes the connections, and it is over when
// there is a connection again.

// If nothing has answered for this long, it is no longer only an update
const LONGEST_MS = 3 * 60_000;
let over: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(listener => listener());

export function updateEnds() {
  if (!over) return;
  clearTimeout(over);
  over = null;
  tell();
}
export function updateBegins() {
  if (over) clearTimeout(over);
  over = setTimeout(updateEnds, LONGEST_MS);
  tell();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useServerUpdate = () => useSyncExternalStore(subscribe, () => over !== null);
