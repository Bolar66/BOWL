import { useEffect, useRef, useState } from 'react';
import { HOST_ID, THROWABLES, type Throwable } from '../../../../shared/trivia';
import Avatar from '../Avatar';
import BowlFace from '../BowlFace';
import type { ShowListener, TriviaPlayer } from './types';

const LOOKS: Record<Throwable, { emoji: string; name: string }> = {
  tomato: { emoji: '🍅', name: 'a tomato' }, rose: { emoji: '🌹', name: 'a rose' }, confetti: { emoji: '🎉', name: 'confetti' },
};

// Between the questions the players can throw things at each other and at the host. The tray stays open, so that there can be more
// than one tomato. The server decides how often is too often.
export default function ThrowTray({ others, onThrow }: { others: TriviaPlayer[]; onThrow: (to: number, what: Throwable) => void }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(HOST_ID);
  const to = others.some(p => p.userId === target) ? target : HOST_ID;
  return (
    <div className="tv-throw">
      <button className="icon-btn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Throw something" title="Throw something"><span aria-hidden="true">🍅</span></button>
      {open && (
        <div className="tv-tray" role="group" aria-label="Throw something">
          {others.length > 0 && (
            <div className="tv-targets" role="radiogroup" aria-label="At whom">
              {others.map(p => (
                <button key={p.userId} role="radio" aria-checked={to === p.userId} aria-label={p.username} title={p.username} onClick={() => setTarget(p.userId)}><Avatar player={p} size={32} /></button>
              ))}
              <button role="radio" aria-checked={to === HOST_ID} aria-label="The host" title="The host" onClick={() => setTarget(HOST_ID)}><BowlFace mood="calm" /></button>
            </div>
          )}
          <div className="tv-things">
            {THROWABLES.map(what => (
              <button key={what} onClick={() => onThrow(to, what)} aria-label={`Throw ${LOOKS[what].name}`}><span aria-hidden="true">{LOOKS[what].emoji}</span></button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const NOTE_MS = 2600;

// Without the studio the throws are told in words
export function ThrownNotes({ players, myId, subscribe }: { players: TriviaPlayer[]; myId: number; subscribe: (listener: ShowListener) => () => void }) {
  const [notes, setNotes] = useState<{ id: number; from: number; to: number; what: Throwable }[]>([]);
  const count = useRef(0);
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const leave = subscribe(event => {
      if (event.type !== 'thrown') return;
      const note = { id: count.current++, from: event.from, to: event.to, what: event.what };
      setNotes(list => [...list.slice(-2), note]);
      timers.add(setTimeout(() => setNotes(list => list.filter(n => n !== note)), NOTE_MS));
    });
    return () => { leave(); timers.forEach(clearTimeout); };
  }, [subscribe]);
  const nameOf = (id: number) => (id === myId ? 'you' : players.find(p => p.userId === id)?.username ?? 'the host');
  return (
    <div className="tv-chats tv-thrown" aria-hidden="true">
      {notes.map(n => <p key={n.id}>{LOOKS[n.what].emoji} <b>{n.from === myId ? 'You' : nameOf(n.from)}</b> threw {LOOKS[n.what].name} at {nameOf(n.to)}</p>)}
    </div>
  );
}
