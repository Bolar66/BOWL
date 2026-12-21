import { useCallback, useSyncExternalStore } from 'react';

// Phones and narrow windows: the same limit as in the style sheets
export const COMPACT = '(max-width: 959px)';
// A device that is used with a finger, so typing opens a keyboard on the screen
export const TOUCH = '(pointer: coarse)';

// Whether a media query matches now. For views whose content differs; if only the look differs, the style
// sheet does it.
export function useMedia(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const media = window.matchMedia?.(query);
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(query).matches ?? false);
}
