import { useEffect, useEffectEvent, useState, type CSSProperties } from 'react';
import type { OwnHand } from '../../../../shared/fiftyTwo';
import { cardName, handTop as topOf, placeHand } from '../../cards/fiftyTwoHand';
import { layoutOf, RISE } from '../../cards/hand';
import type { Mood } from '../../cards/kitchen';
import type { LiveCardRoom } from '../../hooks/useCardRoom';
import { useKitchen, useTurnLight, type TableSet } from '../../hooks/useKitchen';
import ChatBubble from '../ChatBubble';
import type { TableProps } from '../cards/CardRoomPage';
import HandButtons from '../cards/HandButtons';
import Seats from '../cards/Seats';
import TurnTip from '../cards/TurnTip';
import { othersAround, playerIn, withFace } from '../cards/types';
import type { FiftyTwoRoomInfo } from './types';
import { hintFor, noteOf, pickingFor, resultOf, saidBy, stateOf, suitToFollow, taskOf, tellNews, wholeHand, worth } from './words';

type Kitchen = typeof import('../../cards/fiftyTwoStage');
// If the server does not answer to a move, the cards can be pressed again
const ANSWER_MS = 1_500;
const WHY_MS = 2_600;
// The last seconds of the own time are counted
const COUNT_FROM = 9;

export interface FiftyTwoActions { pick: (cards: string[]) => void; swap: (cards: string[]) => void; tell: (aloud: boolean) => void; play: (card: string) => void; back: () => void }

// The kitchen in 3D with an ordinary pack, and everything on top of it
export default function FiftyTwoTable({ room, fresh, recent, myId, playing, connected, left, bubbles, actions, top, over, onFail }: TableProps<LiveCardRoom<never, FiftyTwoRoomInfo, OwnHand>> & { actions: FiftyTwoActions }) {
  const { game, mine, phase, endsAt, live, paused } = room;
  const [mood] = useState((): Mood => ({ colour: 'jade', direction: 1, thrills: 0, turns: 0 }));
  const [set] = useState((): TableSet<Kitchen> => ({ load: () => import('../../cards/fiftyTwoStage'), create: (made, parts) => made.createFiftyTwoStage(parts, mood) }));
  const { area, labels, edge, kitchen, w, h, bottom } = useKitchen(set, onFail);

  const helped = !!game?.helped.includes(myId) && (phase === 'swap' || phase === 'call' || phase === 'trick');
  const task = taskOf(room, myId);
  // The cards that the player has picked to change, now or already before the next change
  const thisRound = game ? `${game.deal}-${game.round}` : '';
  const [picked, setPicked] = useState<{ round: string; cards: readonly string[] }>({ round: '', cards: [] });
  const picking = pickingFor(room);
  // While the others tell their hands, the server still remembers the change before
  const chosen = picking && !picking.ahead ? mine?.swap ?? null : null;
  const swap = picking ? chosen ?? (picked.round === picking.round ? picked.cards : []) : null;
  const mayPick = !!swap && !chosen;
  const up = swap ?? (task?.kind === 'play' ? task.cards : null);

  const active = playing && !paused;
  const upKey = up?.join() ?? null;
  useEffect(() => { kitchen?.stage.setActive(active); }, [kitchen, active]);
  useEffect(() => {
    if (!kitchen || !game || phase === 'lobby') return;
    const { made: { buildFiftyTwo, thrillsOf }, stage } = kitchen;
    // The mood is read by the kitchen in every picture
    Object.assign(mood, { thrills: thrillsOf(game) });
    stage.show(buildFiftyTwo({ phase, view: game, mine, myId, who: id => withFace(playerIn(room, id)), up: upKey === null ? null : upKey.split(','), only: phase === 'trick', bottom }), !live);
  }, [kitchen, room, game, mine, phase, myId, live, bottom, upKey, mood]);
  useTurnLight(active && (phase === 'call' || phase === 'trick') ? kitchen?.stage ?? null : null, game, myId, endsAt, { w, h });

  // The server is told what is picked, so that those cards are changed if the time runs out. It is told again after every news
  // from the server, which may have just been joined again.
  const pickKey = phase === 'swap' && mayPick ? swap.join() : null;
  const tellPicked = useEffectEvent(actions.pick);
  useEffect(() => {
    if (active && connected && pickKey !== null) tellPicked(pickKey ? pickKey.split(',') : []);
  }, [active, connected, pickKey, game]);

  // A move has been sent, and the server has not answered yet. A new state of the game is the answer.
  const [sent, setSent] = useState<object | null>(null);
  const busy = !connected || (sent !== null && sent === game);
  const move = (run: () => void) => {
    if (busy || paused) return;
    setSent(game);
    setWhy(null);
    setTimeout(() => setSent(now => (now === game ? null : now)), ANSWER_MS);
    run();
  };
  const [why, setWhy] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!why) return;
    const timer = setTimeout(() => setWhy(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [why]);
  const press = (card: string) => {
    if (picking && mayPick) {
      if (swap.includes(card)) setPicked({ round: picking.round, cards: swap.filter(c => c !== card) });
      else if (swap.length < picking.most) setPicked({ round: picking.round, cards: [...swap, card] });
      else setWhy({ text: `You may change ${picking.most} at most in ${picking.ahead ? 'the next' : 'this'} round` });
    } else if (task?.kind === 'play') {
      if (task.cards.includes(card)) move(() => actions.play(card));
      else setWhy({ text: `You have ${suitToFollow(game!)}, so you must play one` });
    }
  };

  const view = { w, h };
  const layout = layoutOf({ w: w || 1, h: h || 1 });
  const hand = mine && w > 0 && mine.hand.length > 0 ? placeHand(mine.hand, view, bottom) : null;
  const notes = recent.flatMap(({ item }) => noteOf(item, myId) ?? []);
  const noteFor = (id: number) => notes.filter(note => note.who === id).pop() ?? null;
  const result = resultOf(room, myId);
  const hint = why ? { text: why.text, urgent: true } : hintFor(room, myId, task, swap?.length);
  const myNote = noteFor(myId);
  const mySaying = saidBy(room, myId);
  const own = game && mine && phase !== 'deal' ? worth(wholeHand(game, mine, myId), game.round < 3 || phase === 'swap') : null;
  const handTop = mine && w > 0 ? topOf(view, bottom) * (1 + RISE) - (h - bottom) * RISE : h - bottom - 60;
  const winners = result ? game!.results[game!.results.length - 1]!.winners : [];
  const myTurn = !!task && !helped;

  return (
    <section
      ref={area} className={`lc-view ft-view ${layout} ${playing ? '' : 'resting'} ${myTurn && task.kind !== 'swap' ? 'my-turn' : ''}`} aria-label="The table"
      style={{ '--hand': `${handTop}px` } as CSSProperties}
    >
      <div ref={labels} className="lc-labels">
        {game && (
          <Seats
            room={room} others={othersAround(game.seats, myId)} acting={phase === 'call' || phase === 'trick' ? game.turn : null} wonBy={winners} bubbles={bubbles} dealer={game.dealer} scored noteFor={noteFor}
            tell={id => stateOf(room, id)} stays={id => { const said = saidBy(room, id); return said && { text: said.text, look: said.pass ? 'passed' : 'told' }; }}
          />
        )}
      </div>

      {top}
      {hand && phase !== 'best' && phase !== 'over' && (
        <HandButtons
          hand={hand} nameOf={cardName} isUp={card => !!up?.includes(card)} disabled={!mayPick && task?.kind !== 'play'} onPress={press}
          can={card => mayPick || !!up?.includes(card)} pressed={mayPick ? card => swap.includes(card) : undefined}
        />
      )}

      {myNote && <em key={myNote.n} className={`lc-note mine ${myNote.loud ? 'loud' : ''}`}>{myNote.text}</em>}
      <div className="lc-bubble"><ChatBubble bubble={bubbles[myId] ?? null} side="up-start" /></div>

      {mine && !over && (
        <>
          <div className="lc-acts left">
            {task?.kind === 'tell' && !helped
              ? <button className="lc-btn" disabled={busy} onClick={() => move(() => actions.tell(false))}>Stay silent</button>
              : own && !result && !(myNote && layout === 'tall') && <p key={`${thisRound}${own.name}`} className={`ft-own ${phase === 'call' && !mySaying ? 'fresh' : ''}`}><b>{own.name}</b><span>{mySaying ? `You said “${mySaying.text}”` : own.points}</span></p>}
          </div>
          <div className="lc-acts right">
            {helped ? <button className="lc-btn hot" onClick={actions.back}>I’m here</button>
              : task?.kind === 'tell' ? <button className="lc-btn hot" disabled={busy} onClick={() => move(() => actions.tell(true))}>Tell: {task.name}</button>
                : phase === 'swap' && swap && (
                  <button className={`lc-btn ${task ? 'hot' : 'done'}`} disabled={!task || busy} onClick={() => move(() => actions.swap([...swap]))}>{swap.length > 0 ? `Change ${swap.length}` : 'Keep all'}</button>
                )}
          </div>
        </>
      )}

      {result && !over && <div className="lc-round"><b>{result.title}</b><span>{result.text}</span>{result.deal && <small>{result.deal}</small>}</div>}
      <p className={`lc-hint ${hint.urgent ? 'urgent' : ''}`}>
        {myTurn && task.kind !== 'swap' && <strong>Your turn</strong>}{helped ? 'The game plays for you' : hint.text}{myTurn && left !== null && left <= COUNT_FROM && <b>{left}</b>}
      </p>
      <p className="sr-only" aria-live="polite">{fresh.map(item => tellNews(item, room, myId)).join(' ')} {myTurn ? 'Your turn.' : ''}</p>
      {playing && !over && <TurnTip tall={layout === 'tall'} />}
      <div ref={edge} className="lc-edge" />
      {over}
    </section>
  );
}
