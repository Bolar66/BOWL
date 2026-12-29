import { useEffect, useRef, useState } from 'react';
import { layoutOf } from '../cards/hand';
import { seatAngles } from '../cards/places';
import type { Stage } from '../cards/stage';
import type { CardTable } from '../components/cards/types';
import { useElementSize } from './useElementSize';

const GRAPHICS_BACK_MS = 4_000;
const TURN_MS = 250;

export interface TableSet<Made> {
  // The weights that are painted into the picture, besides the numbers of the cards
  fonts?: readonly string[];
  // The code of the 3D table, which is loaded only when a room is opened
  load: () => Promise<Made>;
  create: (made: Made, parts: { area: HTMLElement; labels: HTMLElement }) => Stage;
}

// The kitchen table in 3D: loading it, its size, and what happens when the device loses its graphics. set is the same object on
// every render.
export function useKitchen<Made>(set: TableSet<Made>, onFail: () => void) {
  const { ref: area, w, h } = useElementSize<HTMLElement>();
  const labels = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const [kitchen, setKitchen] = useState<{ made: Made; stage: Stage } | null>(null);
  const [bottom, setBottom] = useState(0);
  const failed = useRef(onFail);
  useEffect(() => { failed.current = onFail; });

  useEffect(() => {
    let cancelled = false;
    let stage: Stage | null = null;
    // The numbers and the texts are painted, so their fonts have to be there first
    const font = Promise.allSettled(['700 80px "Space Grotesk"', ...(set.fonts ?? [])].map(name => document.fonts?.load(name)));
    Promise.all([set.load(), font])
      .then(([made]) => {
        if (cancelled || !area.current || !labels.current) return;
        stage = set.create(made, { area: area.current, labels: labels.current });
        setKitchen({ made, stage });
      })
      .catch((err: unknown) => {
        console.warn('The kitchen cannot be shown on this device:', err);
        if (!cancelled) failed.current();
      });
    return () => {
      cancelled = true;
      stage?.dispose();
      setKitchen(null);
    };
  }, [area, set]);

  // A phone may take the graphics away while the app is in the background. They usually come back soon after the player does.
  useEffect(() => {
    const element = area.current!;
    let lost = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      if (lost && !document.hidden) timer = setTimeout(() => failed.current(), GRAPHICS_BACK_MS);
    };
    const change = (e: Event) => { lost = e.type === 'webglcontextlost'; wait(); };
    // These events of the canvas do not bubble
    element.addEventListener('webglcontextlost', change, true);
    element.addEventListener('webglcontextrestored', change, true);
    document.addEventListener('visibilitychange', wait);
    return () => {
      clearTimeout(timer);
      element.removeEventListener('webglcontextlost', change, true);
      element.removeEventListener('webglcontextrestored', change, true);
      document.removeEventListener('visibilitychange', wait);
    };
  }, [area]);
  // The part at the bottom that belongs to the phone itself
  useEffect(() => { setBottom(edge.current!.offsetHeight); }, [w, h]);

  return { area, labels, edge, kitchen, w, h, bottom };
}

// The light on the edge of the table is in front of the one whose turn it is, and gets shorter with the time
export function useTurnLight(stage: Stage | null, game: CardTable | null, myId: number, endsAt: number | null, { w, h }: { w: number; h: number }, arena = false) {
  useEffect(() => {
    const total = game?.clock?.totalMs;
    if (!stage || !endsAt || !total || game.turn === null) return;
    const start = Math.max(0, game.seats.indexOf(myId));
    const angles = seatAngles(game.seats.length - 1, layoutOf({ w, h }) === 'tall', arena);
    const place = (game.seats.indexOf(game.turn) - start + game.seats.length) % game.seats.length;
    const angle = place === 0 ? 180 : angles[place - 1]!;
    const tell = () => stage.setTurn({ angle, left: Math.min(1, Math.max(0, (endsAt - Date.now()) / total)) });
    tell();
    const timer = setInterval(tell, TURN_MS);
    return () => clearInterval(timer);
  }, [stage, endsAt, game, myId, w, h, arena]);
}
