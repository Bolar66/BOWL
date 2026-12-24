import { useEffect, useRef } from 'react';

// Keyboard shortcuts for the games: the numbers 1–9 choose an option in the same order as the buttons, and 0 is the tenth.
// actions[0] is key 1; null means the option cannot be chosen right now. The shortcuts do not fire while
// typing in a text field or when a dialog is open (e.g. the pause menu), so that the game behind it does not
// react.
export function useNumberKeys(actions: readonly ((() => void) | null)[], enabled = true) {
  const latest = useRef(actions);
  useEffect(() => { latest.current = actions; });

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!/^[0-9]$/.test(e.key)) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const action = latest.current[(Number(e.key) || 10) - 1];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
