import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { SPINS, type ShuffleboardResult, type Shot } from '../../../../shared/shuffleboard';
import { createHud } from '../../table/hud';
import type { Stage } from '../../table/stage';
import type { BubbleData } from '../ChatBubble';
import Icon from '../Icon';
import ScoreCard from './ScoreCard';
import { playerOf, teamOf, type TableEventListener, type TableRoomView } from './types';

const GRAPHICS_BACK_MS = 4_000;
const SPIN_WORDS = ['A little', 'Some', 'Much'];
const spinText = (spin: number) => (spin ? `${SPIN_WORDS[Math.abs(spin) - 1]} spin, bends ${spin > 0 ? 'right' : 'left'}` : 'No spin');

export interface TableActions {
  thrown: (index: number, shot: Shot) => void;
  shown: (index: number) => void;
  aimed: (x: number, y: number) => void;
  // The table has celebrated the end of this game
  finished: (result: ShuffleboardResult) => void;
  // The device cannot show the table
  failed: () => void;
  pause: () => void;
}

// The table in 3D and everything on top of it. It is loaded here when a room is opened, so the rest of the app does not
// carry it, and it is ready before the game starts.
export default function TableView({ view, myId, playing, connected, subscribe, actions, tools, bubbles, over }: {
  view: TableRoomView; myId: number;
  // False in the lobby: the table waits out of sight
  playing: boolean;
  connected: boolean;
  subscribe: (listener: TableEventListener) => () => void;
  actions: TableActions;
  tools: ReactNode;
  bubbles: Record<number, BubbleData>;
  // The results, when they are shown
  over: ReactNode;
}) {
  const { room, table, turn } = view;
  const paused = !!room.paused;
  const [hud] = useState(createHud);
  const state = useSyncExternalStore(hud.subscribe, hud.get);
  const [stage, setStage] = useState<Stage | null>(null);
  const area = useRef<HTMLElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const above = useRef<HTMLDivElement>(null);
  const gauge = useRef<HTMLElement>(null);
  const demo = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  // The table lives longer than one drawing of the page, so it reads the newest state from here
  const now = useRef({ actions, connected, paused, turn });
  useEffect(() => { now.current = { actions, connected, paused, turn }; });

  useEffect(() => {
    let cancelled = false;
    let made: Stage | null = null;
    let leave: (() => void) | undefined;
    // The numbers are painted on the wood, so their font has to be there first
    const font = document.fonts?.load('700 165px "Space Grotesk"').catch(() => null);
    Promise.all([import('../../table/stage'), font])
      .then(([{ createStage }]) => {
        if (cancelled || !area.current) return;
        const parts = {
          area: area.current, labels: labels.current!, above: above.current!, gauge: gauge.current!, demo: demo.current!, controls: controls.current!,
        };
        made = createStage(parts, hud, {
          thrown: (index, shot) => now.current.actions.thrown(index, shot),
          shown: index => now.current.actions.shown(index),
          aimed: (x, y) => now.current.actions.aimed(x, y),
          finished: result => now.current.actions.finished(result),
        }, () => now.current.connected && !now.current.paused && (!now.current.turn || performance.now() < now.current.turn.endsAt));
        leave = subscribe(show(made, myId));
        setStage(made);
      })
      .catch((err: unknown) => {
        console.warn('The table cannot be shown on this device:', err);
        if (!cancelled) now.current.actions.failed();
      });
    return () => {
      cancelled = true;
      leave?.();
      made?.dispose();
      setStage(null);
    };
  }, [hud, subscribe, myId]);

  // A phone may take the graphics away while the app is in the background. They usually come back soon after the player does.
  useEffect(() => {
    const element = area.current!;
    let lost = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      if (lost && !document.hidden) timer = setTimeout(() => now.current.actions.failed(), GRAPHICS_BACK_MS);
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
  }, []);

  const active = playing && !paused;
  useEffect(() => { stage?.setActive(active); }, [stage, active]);
  useEffect(() => { if (!connected) stage?.letGo(); }, [stage, connected]);

  const me = teamOf(room, myId);
  const order = me === 0 ? [0, 1] as const : [1, 0] as const;
  const { sign } = state;
  const classes = ['table-view', !playing && 'resting', state.tense && 'tense', state.replay && 'replay', state.near && 'near'].filter(Boolean).join(' ');

  return (
    <section ref={area} className={classes} aria-label="The table">
      <div ref={above} className={`table-above ${state.above && !over ? '' : 'off'}`} aria-hidden="true" />
      <div className={`table-gauge ${state.throwing ? '' : 'off'}`} aria-hidden="true"><u /><u /><u /><b>1</b><b>2</b><b>3</b><i ref={gauge} /></div>
      <header className="table-top">
        <button className="icon-btn" onClick={actions.pause} disabled={!!over} aria-label="Pause" title="Pause"><Icon name="pause" size={22} /></button>
        <div className="table-scores">
          {order.map(team => {
            const player = playerOf(room, team);
            const mine = team === me;
            return (
              <ScoreCard
                key={team} team={team} player={player} name={mine ? 'You' : player.username} hud={state} bubble={bubbles[player.userId] ?? null}
                away={!mine && !room.solo && !room.players.some(p => p.userId === player.userId && p.connected)}
                time={turn?.index === table.index && table.team === team ? turn : null} mine={mine} frozen={paused || !connected} onTimeUp={() => stage?.letGo()}
              />
            );
          })}
        </div>
        {tools}
      </header>
      <div ref={demo} className="table-demo" aria-hidden="true" hidden><u /><Hand /></div>
      <div ref={labels} className="table-labels" aria-hidden="true" />
      <p className={`table-sign ${state.middle ? 'middle' : ''}`} aria-live="polite">
        {sign && <span key={sign.id} className={sign.look}>{sign.text}{sign.small && <small>{sign.small}</small>}</span>}
      </p>
      <div className="table-bars" aria-hidden="true"><span>Replay</span></div>
      <div ref={controls} className={`table-controls ${state.throwing ? '' : 'wait'}`}>
        <label>
          <span>{spinText(state.spin)}</span>
          <input type="range" min={-SPINS} max={SPINS} step={1} value={state.spin} disabled={!state.throwing} aria-valuetext={spinText(state.spin)} onChange={e => stage?.setSpin(Number(e.target.value))} />
          <SpinMarks />
        </label>
      </div>
      {over}
    </section>
  );
}

// Tells the table what the server has told
const show = (stage: Stage, myId: number): TableEventListener => (event, { room, table, over }) => {
  const me = teamOf(room, myId);
  const people = { me, rival: playerOf(room, me === 0 ? 1 : 0).username, solo: room.solo, teams: [playerOf(room, 0), playerOf(room, 1)] as const };
  const target = room.settings.target;
  if (event.type === 'thrown') stage.thrown(event.thrown);
  else if (event.type === 'aim') stage.aimed(event.index, event.x, event.y);
  else if (event.type === 'over') stage.over(event.over);
  else if (event.type === 'started') stage.begin(table, people, target, { hello: true });
  else if (event.type === 'lobby' || room.phase === 'lobby') {
    stage.clear();
    if (room.solo || !room.teams.includes(null)) stage.meet(people);
  }
  else stage.begin(table, people, target, { over });
};

const Hand = () => (
  <svg viewBox="0 0 24 24"><path d="M9 11.5V4.5a2 2 0 0 1 4 0V11l4.7.9A2.9 2.9 0 0 1 20 15.2l-.7 4.4A3 3 0 0 1 16.3 22h-4.6a3.2 3.2 0 0 1-2.5-1.2L4.7 15.5a1.7 1.7 0 0 1 2.5-2.3L9 14.9Z" /></svg>
);
const SpinMarks = () => (
  <em aria-hidden="true">
    <svg viewBox="0 0 24 24"><path d="M17 20C17 11 13 7 6 6M10 2 6 6l4 4" /></svg><s /><s /><s /><s /><s /><svg viewBox="0 0 24 24"><path d="M7 20C7 11 11 7 18 6M14 2l4 4-4 4" /></svg>
  </em>
);
