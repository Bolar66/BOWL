import { useEffect, useRef } from 'react';

// Pelien näppäinkomennot: numero 1–9 valitsee vaihtoehdon samassa järjestyksessä kuin painikkeet.
// actions[0] on näppäin 1; null tarkoittaa, ettei vaihtoehtoa voi juuri nyt valita.
// Komennot eivät laukea tekstikentässä kirjoitettaessa eivätkä silloin, kun jokin ikkuna on auki
// (esim. taukovalikko), jottei taustalla oleva peli reagoi.
export function useNumberKeys(actions: readonly ((() => void) | null)[], enabled = true) {
  const latest = useRef(actions);
  useEffect(() => { latest.current = actions; });

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!/^[1-9]$/.test(e.key)) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const action = latest.current[Number(e.key) - 1];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
