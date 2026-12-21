import { useEffect, useRef, useState } from 'react';

// Reaktiotesti palvelimen herätessä: nukkuva palvelin avaa silmänsä satunnaisella hetkellä, ja se
// pitää napauttaa mahdollisimman nopeasti. Toimii kokonaan selaimessa, koska palvelin vielä nukkuu.
// Paras aika tallentuu vain tälle laitteelle.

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
  // Kerrotaan näkymälle, että käyttäjä pelaa: silloin näkymä ei sulkeudu kesken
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
      // Liian aikaisin: kierros päättyy ilman tulosta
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
        // Kosketus rekisteröidään heti painalluksesta, ei vasta sormen nostosta (reilumpi ajanotto)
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
      {/* Rivi on aina paikallaan, ettei nappi siirry pelin aikana */}
      <p className="faint wake-best">{best !== null ? `Ennätyksesi: ${best} ms` : '\u00a0'}</p>
    </div>
  );
}
