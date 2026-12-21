import { useCallback, useSyncExternalStore } from 'react';

// Phones and narrow windows: the same limit as in the style sheets
export const COMPACT = '(max-width: 959px)';
// The same, or a window so low that a long card would not fit beside the actions
export const COMPACT_OR_LOW = '(max-width: 959px), (max-height: 690px)';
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
