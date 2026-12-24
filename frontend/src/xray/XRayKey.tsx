import { lazy, Suspense, useEffect, useState } from 'react';
import { XRAY_EVENT } from './open';

const XRay = lazy(() => import('./XRay'));

// X opens the X-ray and closes it. On a phone it opens from the page “About and terms”, or with ?xray in the address.
export default function XRayKey() {
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).has('xray'));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'x' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if ((e.target as Element).closest?.('input:not([type="range"]), textarea, [contenteditable="true"]')) return;
      setOpen(o => !o);
    };
    const onAsk = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(XRAY_EVENT, onAsk);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(XRAY_EVENT, onAsk); };
  }, []);
  return open ? <Suspense fallback={null}><XRay onClose={() => setOpen(false)} /></Suspense> : null;
}
