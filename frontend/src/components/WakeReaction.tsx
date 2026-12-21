import { useEffect, useRef, useState } from 'react';

// A reaction test while the server wakes up: a sleeping server opens its eyes at a random moment and has to
// be tapped as fast as possible. Runs entirely in the browser, because the server is still asleep. The best
// time is stored on this device only.

const BEST_KEY = 'bowl-wake-best';
const MIN_WAIT_MS = 1200;
const MAX_WAIT_MS = 3500;

type Phase =
  | { name: 'idle' }
  | { name: 'waiting' }
  | { name: 'go' }
  | { name: 'result'; ms: number; record: boolean }
  | { name: 'early' };

function readBest(): number | null {
  try {
    const value = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeBest(ms: number) {
  try { localStorage.setItem(BEST_KEY, String(ms)); } catch { /* yksityinen selaus */ }
}

interface WakeReactionProps {
  // Tells the view that the user is playing: then the view does not close in the middle of it
  onPlay: () => void;
}

export default function WakeReaction({ onPlay }: WakeReactionProps) {
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [best, setBest] = useState<number | null>(readBest);
  const goAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function startRound() {
    onPlay();
    setPhase({ name: 'waiting' });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      goAt.current = performance.now();
      setPhase({ name: 'go' });
    }, MIN_WAIT_MS + Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS));
  }

  function tap() {
    if (phase.name === 'waiting') {
      // Too early: the round ends without a result
      clearTimeout(timer.current);
      setPhase({ name: 'early' });
      return;
    }
    if (phase.name === 'go') {
      const ms = Math.round(performance.now() - goAt.current);
      const record = best === null || ms < best;
      if (record) { setBest(ms); writeBest(ms); }
      setPhase({ name: 'result', ms, record });
      return;
    }
    startRound();
  }

  const face = phase.name === 'go' ? '😳' : phase.name === 'early' ? '😠' : phase.name === 'result' ? '😵‍💫' : '😴';
  const label =
    phase.name === 'idle' ? 'Herätä palvelin: napauta, kun se avaa silmänsä'
    : phase.name === 'waiting' ? 'Odota…'
    : phase.name === 'go' ? 'Nyt!'
    : phase.name === 'early' ? 'Liian aikaisin! Napauta ja yritä uudelleen'
    : 'Napauta ja yritä uudelleen';

  return (
    <div className="wake-game">
      <button
        type="button"
        className={`wake-target ${phase.name}`}
        // A touch is registered as soon as the finger goes down, not when it lifts (fairer timing)
        onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); tap(); } }}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); tap(); } }}
        aria-label={label}
      >
        <span className="wake-face" aria-hidden="true">{face}</span>
        <span className="wake-cue">{phase.name === 'go' ? 'NYT!' : phase.name === 'waiting' ? 'odota…' : phase.name === 'idle' ? 'Herätä minut' : 'Uudestaan'}</span>
      </button>
      <p className="wake-result" aria-live="polite">
        {phase.name === 'result' && <><b>{phase.ms} ms</b>{phase.record ? ' — uusi ennätys!' : ''}</>}
        {phase.name === 'early' && 'Liian aikaisin!'}
        {phase.name === 'idle' && 'Napauta, kun palvelin avaa silmänsä.'}
        {(phase.name === 'waiting' || phase.name === 'go') && '\u00a0'}
      </p>
      {/* The row is always there, so that the button does not move during the game */}
      <p className="faint wake-best">{best !== null ? `Ennätyksesi: ${best} ms` : '\u00a0'}</p>
    </div>
  );
}
