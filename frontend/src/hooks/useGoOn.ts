import { useEffect, useState } from 'react';

// Can the players who are ready go on without the rest already? The server tells in each message how long there is to wait
// (backend/src/games/goOn.ts); null = not at all.
export function useGoOn(message: { goOnInMs: number | null } | null): boolean {
  const [reached, setReached] = useState<object | null>(null);
  useEffect(() => {
    if (message?.goOnInMs == null) return;
    const timer = setTimeout(() => setReached(message), message.goOnInMs);
    return () => clearTimeout(timer);
  }, [message]);
  return !!message && (message.goOnInMs === 0 || reached === message);
}
