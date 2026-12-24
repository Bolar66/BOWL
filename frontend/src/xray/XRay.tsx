import { useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../components/Icon';
import { clearMessages, findAnswer, lockedSeal, secretField, useMessages, type Message } from './log';
import './XRay.css';

const LONG = 90;
const SHOWN = 80;
const sizes = new WeakMap<Message, number>();
function sizeOf(m: Message) {
  let size = sizes.get(m);
  if (size === undefined) { size = new Blob([JSON.stringify(m.data) ?? '']).size; sizes.set(m, size); }
  return size;
}
const written = (bytes: number) => (bytes < 1000 ? `${bytes} B` : `${(bytes / 1000).toFixed(1)} kB`);
const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB');
// Pictures are long texts, which would hide everything else
const pretty = (data: unknown) => JSON.stringify(data, (_, value) => (typeof value === 'string' && value.length > LONG ? `${value.slice(0, 40)}… (${written(value.length)})` : value), 2) ?? 'no content';

function Body({ message }: { message: Message }) {
  const field = secretField(message.channel);
  return (
    <pre className="xray-body">
      {pretty(message.data).split('\n').map((line, i) => <span key={i} className={field && line.trimStart().startsWith(`"${field}":`) ? 'found' : ''}>{line}{'\n'}</span>)}
    </pre>
  );
}

function Finding({ list }: { list: readonly Message[] }) {
  const last = list.at(-1);
  if (!last) return <p className="xray-finding">Open a game, and the messages between your browser and the server appear here.</p>;
  if (last.channel === '/shuffleboard') return <p className="xray-finding"><b>Nothing is secret at this table.</b> The server checks a throw and tells it to both. Every device calculates the same path from it.</p>;
  if (last.channel === '/practice') {
    const seal = lockedSeal(list);
    return seal
      ? <p className="xray-finding"><b>The bowl has already picked its next hand.</b> You have only the seal: <code>{seal.slice(0, 16)}…</code></p>
      : <p className="xray-finding">No hand is locked right now.</p>;
  }
  const found = findAnswer(list);
  if (!found) return <p className="xray-finding">Nothing has been asked yet.</p>;
  if (found.brought) {
    return (
      <p className="xray-finding open" role="status">
        <b>{found.what} came {(found.afterMs / 1000).toFixed(1)} s after {found.thing.toLowerCase()} opened,</b> in <code>{found.brought.name}</code>. The {found.since} {found.since === 1 ? 'message' : 'messages'} before it did not have it.
      </p>
    );
  }
  return (
    <p className="xray-finding" role="status">
      <b>{found.thing} is open. {found.what} has not been sent.</b> {found.since} {found.since === 1 ? 'message' : 'messages'} since it opened, none with the field <code>{found.field}</code>.
    </p>
  );
}

// The X-ray: what the server really sends during a game. A cheater sees the same messages, so whatever is not here cannot be
// peeked at.
export default function XRay({ onClose }: { onClose: () => void }) {
  const live = useMessages();
  // While a message is being read, the new ones wait
  const [reading, setReading] = useState<{ id: number; list: readonly Message[] } | null>(null);
  const list = reading?.list ?? live;
  const waiting = reading ? live.filter(m => m.id > (reading.list.at(-1)?.id ?? 0)).length : 0;
  const shown = useMemo(() => list.slice(-SHOWN).reverse(), [list]);

  // On a wide screen the game moves aside and stays whole
  useLayoutEffect(() => {
    document.body.classList.add('xrayed');
    window.dispatchEvent(new Event('resize'));
    return () => { document.body.classList.remove('xrayed'); window.dispatchEvent(new Event('resize')); };
  }, []);

  return createPortal(
    <aside className="xray" aria-label="X-ray: the messages of the server">
      <header>
        <h2>X-ray</h2>
        <button className="text-btn" onClick={() => { setReading(null); clearMessages(); }}>Clear</button>
        <button className="icon-btn" onClick={onClose} aria-label="Close the X-ray" title="Close (X)"><Icon name="cross" size={20} /></button>
      </header>
      <Finding list={live} />
      {waiting > 0 && <button className="xray-more" onClick={() => setReading(null)}>{waiting} new {waiting === 1 ? 'message' : 'messages'}</button>}
      <ol>
        {shown.map(m => {
          const open = reading?.id === m.id;
          return (
            <li key={m.id} className={m.out ? 'out' : ''}>
              <button aria-expanded={open} onClick={() => setReading(open ? null : { id: m.id, list })}>
                <span className="xray-way">{m.out ? 'you' : 'server'}</span>
                <code>{m.name}</code>
                <small>{written(sizeOf(m))}</small>
                <time>{clock(m.at)}</time>
              </button>
              {open && <Body message={m} />}
            </li>
          );
        })}
      </ol>
    </aside>,
    document.body,
  );
}
