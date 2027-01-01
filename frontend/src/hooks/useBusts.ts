import { useEffect, useRef, useState } from 'react';
import type { Bust, Busts } from '../puppet/busts';

// The puppets of the name plates. The 3D part is fetched only when a game begins, and until it is ready, or if the device cannot
// show it, the plates have the ordinary profile pictures.

export type Seated = Omit<Bust, 'canvas'>;
type State = 'coming' | 'ready' | 'none';

export function useBusts(seats: readonly Seated[]) {
  const [state, setState] = useState<State>(() => ('WebGL2RenderingContext' in window ? 'coming' : 'none'));
  const [busts, setBusts] = useState<Busts | null>(null);
  const canvases = useRef(new Map<number, HTMLCanvasElement>());

  useEffect(() => {
    if (!('WebGL2RenderingContext' in window)) return;
    let gone = false;
    let made: Busts | null = null;
    const none = () => { if (!gone) { setBusts(null); setState('none'); } };
    import('../puppet/busts').then(({ createBusts }) => {
      if (gone) return;
      made = createBusts(() => setState('ready'), none);
      setBusts(made);
    }).catch(none);
    return () => { gone = true; made?.dispose(); };
  }, []);

  // Told again only when something has changed
  const told = JSON.stringify(seats);
  useEffect(() => {
    if (!busts) return;
    const here = (JSON.parse(told) as Seated[]).flatMap(seat => {
      const canvas = canvases.current.get(seat.who.userId);
      return canvas ? [{ ...seat, canvas }] : [];
    });
    busts.show(here);
  }, [busts, told]);

  const canvasOf = (id: number) => (canvas: HTMLCanvasElement | null) => {
    if (canvas) canvases.current.set(id, canvas);
    else canvases.current.delete(id);
  };
  return { state, canvasOf };
}
