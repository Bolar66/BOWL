// Theme: 'system' follows the setting of the phone, 'dark' and 'light' force a choice. index.html sets the
// theme before React is loaded, so that the page does not flash in the wrong colour.
import { useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'dark' | 'light';

const STORAGE_KEY = 'bowl-theme';
const THEME_COLORS = { dark: '#0B0D09', light: '#ECEEE3' };
const listeners = new Set<() => void>();
const media = window.matchMedia('(prefers-color-scheme: light)');

function readPreference(): ThemePreference {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'dark' || value === 'light') return value;
  } catch { /* private browsing */ }
  return 'system';
}

let preference = readPreference();

function apply() {
  const theme = preference === 'system' ? (media.matches ? 'light' : 'dark') : preference;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}

media.addEventListener('change', () => {
  if (preference === 'system') apply();
});

export function setThemePreference(next: ThemePreference) {
  preference = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private browsing */ }
  apply();
  listeners.forEach(fn => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useThemePreference() {
  return useSyncExternalStore(subscribe, () => preference);
}

apply();
