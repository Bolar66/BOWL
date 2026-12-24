import { useEffect, useState } from 'react';

// Whole seconds until a moment (in Date.now() time). Calculated from the end, so it does not drift from the timer of the server.
export function useSecondsLeft(endsAt: number | null): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (endsAt === null) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [endsAt]);
  // The time above is up to a tenth of a second old
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now - 100) / 1000));
}
