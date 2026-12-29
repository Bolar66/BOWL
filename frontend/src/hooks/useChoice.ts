import { useCallback, useSyncExternalStore } from 'react';

// Something that a player has chosen for this device only, such as the hints of Texas hold'em. It is on until it is turned off.
const listeners = new Set<() => void>();
const read = (key: string) => { try { return localStorage.getItem(key) !== 'off'; } catch { return true; } };
const watch = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };

export function useChoice(key: string): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(watch, () => read(key));
  const choose = useCallback((value: boolean) => {
    try { localStorage.setItem(key, value ? 'on' : 'off'); } catch { /* private browsing */ }
    for (const tell of listeners) tell();
  }, [key]);
  return [on, choose];
}
