import { useEffect, useState } from 'react';

// True from the given time on (performance.now). A pause stops the waiting, and then the time is given again.
export function useReached(at: number | null, frozen: boolean): boolean {
  const [reached, setReached] = useState<number | null>(null);
  useEffect(() => {
    if (at === null || frozen) return;
    const timer = setTimeout(() => setReached(at), Math.max(0, at - performance.now()));
    return () => clearTimeout(timer);
  }, [at, frozen]);
  return at !== null && reached === at;
}
