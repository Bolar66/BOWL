import { useEffect, useRef, useState } from 'react';
import type { Topic } from '../../../../shared/trivia';
import type { Stage } from '../../studio/stage';
import type { ShowListener } from './types';

// The panel over the picture: is the player looking down at it, and how many pixels does it cover at the bottom, or from the
// left edge when a card lies in the corner of a wide screen
// table: the panel of Ten Bowls, which is there for the whole round
export interface Desk { open: boolean; covered: number; left: number; table?: boolean }

const GRAPHICS_BACK_MS = 4_000;

// The 3D studio behind the panels. It is loaded here when a room is opened, so the rest of the app does not carry it, and
// it is ready before the game starts. On a device that cannot show it, the page is told and shows the game without it.
export default function TriviaStage({ myId, active, subscribe, desk, catchRef, onFail }: {
  myId: number; active: boolean; subscribe: (listener: ShowListener) => () => void; desk: Desk;
  catchRef: React.RefObject<((topic: Topic) => void) | null>; onFail: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const failed = useRef(onFail);
  useEffect(() => { failed.current = onFail; });

  useEffect(() => {
    let cancelled = false;
    let made: Stage | null = null;
    let leave: (() => void) | undefined;
    import('../../studio/stage')
      .then(({ createStage }) => {
        if (cancelled || !container.current || !bubble.current) return;
        made = createStage(container.current, bubble.current, myId);
        made.setCatch(topic => catchRef.current?.(topic));
        leave = subscribe(made.listener);
        setStage(made);
      })
      .catch((err: unknown) => {
        console.warn('The studio cannot be shown on this device:', err);
        if (!cancelled) failed.current();
      });
    return () => {
      cancelled = true;
      leave?.();
      made?.dispose();
      setStage(null);
    };
  }, [myId, subscribe, catchRef]);

  // A phone may take the graphics away while the app is in the background. They usually come back soon after the player does,
  // and the studio goes on. If they do not, the picture would stay black, so the game is shown without the studio.
  useEffect(() => {
    const studio = container.current!;
    let lost = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      if (lost && !document.hidden) timer = setTimeout(() => failed.current(), GRAPHICS_BACK_MS);
    };
    const change = (e: Event) => { lost = e.type === 'webglcontextlost'; wait(); };
    // These events of the canvas do not bubble
    studio.addEventListener('webglcontextlost', change, true);
    studio.addEventListener('webglcontextrestored', change, true);
    document.addEventListener('visibilitychange', wait);
    return () => {
      clearTimeout(timer);
      studio.removeEventListener('webglcontextlost', change, true);
      studio.removeEventListener('webglcontextrestored', change, true);
      document.removeEventListener('visibilitychange', wait);
    };
  }, []);

  useEffect(() => { stage?.setActive(active); }, [stage, active]);
  useEffect(() => { stage?.setDesk(desk); }, [stage, desk]);

  return (
    <div className={`tv-studio ${active ? '' : 'resting'}`} ref={container}>
      <div className="tv-say" ref={bubble} role="status" />
    </div>
  );
}
