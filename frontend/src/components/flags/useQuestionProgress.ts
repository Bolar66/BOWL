import { useEffect, useRef } from 'react';
import type { FlagQuestion } from './types';

// Kysymyksen ajan kuluminen ajastimelle ja lipun efekteille.
// Päivitetään JavaScriptillä eikä CSS-animaatioilla: "vähennä liikettä" -asetus nopeuttaa CSS-animaatiot
// välittömiksi, jolloin ajastin ja lipun vaikeutukset eivät toimisi.
export function useQuestionProgress(question: FlagQuestion, stopped: boolean, apply: (progress: number, remainingMs: number) => void) {
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; });
  useEffect(() => {
    const startElapsed = question.timeMs - question.remainingMs;
    let frame = 0;
    const tick = () => {
      const elapsed = startElapsed + (Date.now() - question.receivedAt);
      applyRef.current(Math.min(1, Math.max(0, elapsed / question.timeMs)), Math.max(0, question.timeMs - elapsed));
      if (!stopped && elapsed < question.timeMs) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [question, stopped]);
}
