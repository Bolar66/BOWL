import { useEffect, useState } from 'react';

// The course of a decided round, in seconds from the moment the server tells the result. The cards turn, they
// meet in the middle of the bowl, and the winning hand is slammed on top of the beaten ones. Everything that
// tells the result (the score, the colours, the sound, the text) waits for that hit, so nothing gives it away
// beforehand.
export const REVEAL = { turn: 0.34, leave: 0.5, hit: 1, settle: 1.22 } as const;
export const HIT_MS = REVEAL.hit * 1000;

// True from the hit until the next round
export function useLanded(isReveal: boolean): boolean {
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!isReveal) return;
    const id = setTimeout(() => setLanded(true), HIT_MS);
    return () => {
      clearTimeout(id);
      setLanded(false);
    };
  }, [isReveal]);
  return isReveal && landed;
}
