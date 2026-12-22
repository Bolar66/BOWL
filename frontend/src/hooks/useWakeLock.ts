import { useEffect } from 'react';

// Keeps the screen of a phone on during a game, where the browser allows it
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const ask = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(got => { if (over) void got.release(); else lock = got; }).catch(() => { /* e.g. the battery is low */ });
    };
    ask();
    // The browser lets the lock go when the page is hidden
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
