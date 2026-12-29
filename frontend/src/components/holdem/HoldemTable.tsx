import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { OwnCards } from '../../../../shared/holdem';
import type { Term } from '../../cards/coach';
import { layoutOf } from '../../cards/hand';
import { placeOwn } from '../../cards/holdemHand';
import { seatAngles } from '../../cards/places';
import { shownPots } from '../../cards/pots';
import { seenOnce } from '../../constants/seenOnce';
import { useChoice } from '../../hooks/useChoice';
import type { LiveCardRoom } from '../../hooks/useCardRoom';
import { useKitchen, useTurnLight, type TableSet } from '../../hooks/useKitchen';
import { useOuterHeight } from '../../hooks/useOuterHeight';
import ChatBubble from '../ChatBubble';
import type { TableProps } from '../cards/CardRoomPage';
import TurnTip from '../cards/TurnTip';
import { othersAround, playerIn, withFace } from '../cards/types';
import CoachBall from './CoachBall';
import { adviceFor, buttonFor, partNow, situationKey } from './coaching';
import HintTip from './HintTip';
import HoldemHelp from './HoldemHelp';
import HoldemSeats from './HoldemSeats';
import Nudge from './Nudge';
import Puck from './Puck';
import RaiseControl from './RaiseControl';
import type { HoldemRoomInfo } from './types';
import { callText, chips, HINTS, isShowing, markersOf, NAMED, noteOf, ownHand, raiseWord, restingText, resultOf, statusOf, tellNews } from './words';

type Arena = typeof import('../../cards/holdemStage');
const ARENA: TableSet<Arena> = {
  fonts: ['600 80px "Space Grotesk"', '500 80px "Space Grotesk"', '500 40px Inter', '600 40px Inter'],
  load: () => import('../../cards/holdemStage'), create: (made, parts) => made.createHoldemStage(parts),
};
// If the server does not answer to a move, the buttons can be pressed again
const ANSWER_MS = 1_500;
// A move that was chosen ahead is still seen for a moment
const AHEAD_MS = 450;
// The last seconds of the own time are counted
const COUNT_FROM = 9;
const LOOK_MS = 12_000;
// Where the ball of the bowl is above the buttons on an upright phone, and its bubble (Holdem.css)
const BALL = 144;
const TIP = 154;
// Between the lowest names and the buttons on a computer and on a phone on its side
const UNDER = 26;
const MET = seenOnce('bowl-holdem-coach');
const LOOKED = seenOnce('bowl-holdem-look');

export interface HoldemActions { fold: () => void; call: () => void; raise: (to: number) => void; back: () => void }

// The hall in 3D, and everything on top of it
export default function HoldemTable({ room, fresh, recent, myId, playing, connected, left, bubbles, actions, top, over, onFail }: TableProps<LiveCardRoom<never, HoldemRoomInfo, OwnCards>> & { actions: HoldemActions }) {
  const { game, mine, phase, endsAt, live, paused } = room;
  const { area, labels, edge, kitchen, w, h, bottom } = useKitchen(ARENA, onFail);
  const [dockRef, dockHeight] = useOuterHeight<HTMLDivElement>();
  const [tipRef, tipHeight] = useOuterHeight<HTMLElement>();
  const layout = layoutOf({ w: w || 1, h: h || 1 });
  const tall = layout === 'tall';
  const active = playing && !paused;
  const others = useMemo(() => (game ? othersAround(game.seats, myId) : []), [game, myId]);

  // ---------- The hints ----------
  const [hints] = useChoice(HINTS);
  const [named] = useChoice(NAMED);
  const [tipOpen, setTipOpen] = useState(false);
  const [met, setMet] = useState(() => MET.seen());
  const [asked, setAsked] = useState<Term | null>(null);
  const key = hints && tipOpen ? situationKey(room, myId) : null;
  const hint = useMemo(() => (key ? adviceFor(key) : null), [key]);
  const myTurn = !!mine?.can;
  const helped = !!game?.helped.includes(myId) && playing && phase !== 'over';
  const taught = hint && !isShowing(phase) ? hint.cards.join() : '';
  const meet = () => { setMet(true); MET.mark(); };
  const openTip = (open: boolean) => { setTipOpen(open); if (open) meet(); };
  useEffect(() => {
    if (!hint) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setTipOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [hint]);

  // ---------- The picture ----------
  const dock = h - (dockHeight || bottom + 60);
  const free = !tall ? dock - UNDER : hint ? dock - TIP - tipHeight : hints ? dock - BALL : dock;
  useEffect(() => { kitchen?.stage.setActive(active); }, [kitchen, active]);
  useEffect(() => {
    if (!kitchen || !game || phase === 'lobby') return;
    const { made: { buildHoldem }, stage } = kitchen;
    stage.show(buildHoldem({
      phase, view: game, mine, myId, who: id => withFace(playerIn(room, id)), taught: taught ? taught.split(',') : [], dock, free, crowded: !!hint,
    }), !live);
  }, [kitchen, room, game, mine, phase, myId, live, taught, dock, free, hint]);
  useTurnLight(active && phase === 'bet' ? kitchen?.stage ?? null : null, game, myId, endsAt, { w, h }, true);
  const look = (id: number) => { kitchen?.stage.lookTo(seatAngles(others.length, tall, true)[others.indexOf(id)] ?? 0); setLooked(true); };
  const [looked, setLooked] = useState(() => LOOKED.seen());
  const around = tall && playing && others.length > 3 && !looked;
  useEffect(() => {
    if (!around) return;
    const timer = setTimeout(() => { LOOKED.mark(); setLooked(true); }, LOOK_MS);
    return () => clearTimeout(timer);
  }, [around]);

  // ---------- The own moves ----------
  // A move has been sent, and the server has not answered yet. A new state of the game is the answer.
  const [sent, setSent] = useState<object | null>(null);
  const busy = !connected || (sent !== null && sent === game);
  const [raising, setRaising] = useState<object | null>(null);
  const move = (run: () => void) => {
    if (busy || paused) return;
    setSent(game);
    setTimeout(() => setSent(now => (now === game ? null : now)), ANSWER_MS);
    run();
  };
  // Chosen already while the others decide: a check if it is free, and otherwise a fold. It holds for one decision.
  const [ahead, setAhead] = useState(0);
  const chosen = !!game && ahead === game.hand;
  const free0 = mine?.can?.call === 0;
  const { fold, call } = actions;
  useEffect(() => {
    if (!chosen || !myTurn || !active || !connected) return;
    const timer = setTimeout(() => { setAhead(0); if (free0) call(); else fold(); }, AHEAD_MS);
    return () => clearTimeout(timer);
  }, [chosen, myTurn, active, connected, free0, call, fold]);

  const can = mine?.can;
  const raiseOpen = !!can?.raise && raising === game;
  // On a phone the own cards rise over the pot when the size of a raise is chosen, so the pot is told beside the clock
  const inPots = game && raiseOpen ? shownPots(game).reduce((sum, n) => sum + n, 0) : 0;
  const good = hint && can ? buttonFor(hint.move, !!can.raise) : null;
  const status = statusOf(room, myId);
  const resting = restingText(room, myId);
  const result = resultOf(room, myId);
  const notes = recent.flatMap(({ item }) => (game && noteOf(item, game, myId)) ?? []);
  const noteFor = (id: number) => notes.filter(note => note.who === id).pop() ?? null;
  const myNote = noteFor(myId);
  const total = game?.clock?.totalMs;
  const own = mine && w > 0 ? placeOwn(mine.cards, { w, h }, dock) : null;
  const myChips = game?.chips[myId];
  const showOwn = mine && mine.cards.length > 0;

  return (
    <section
      ref={area} className={`lc-view he-view ${layout} ${playing ? '' : 'resting'} ${myTurn && !helped ? 'my-turn' : ''} ${hint ? 'hinting' : ''} ${raiseOpen ? 'raising' : ''}`} aria-label="The table"
      style={{ '--hand': `${own && showOwn ? Math.round(own.top) : dock - 40}px`, '--dock': `${h - dock}px`, '--tip': `${tipHeight}px` } as CSSProperties}
      onPointerMove={e => { if (around && e.buttons > 0) { LOOKED.mark(); setLooked(true); } }}
    >
      <div ref={labels} className="lc-labels">
        {game && <HoldemSeats room={room} others={others} tall={tall} myId={myId} bubbles={bubbles} noteFor={noteFor} onLook={look} />}
      </div>
      {top}
      {around && <p className="he-around">Drag to look around</p>}
      {game && showOwn && <p className="sr-only">Your cards: {ownHand(mine.cards, [])}.</p>}

      {myNote && !myNote.loud && <em key={myNote.n} className="lc-note mine">{myNote.text}</em>}
      <div className="lc-bubble"><ChatBubble bubble={bubbles[myId] ?? null} side="up-start" /></div>

      {hint && !over && <HintTip ref={tipRef} room={room} myId={myId} part={partNow(room)} hint={hint} onAsk={setAsked} />}
      {hints && playing && !over && situationKey(room, myId) && (
        <>
          <CoachBall open={!!hint} ready={myTurn && !hint && met} onPress={() => openTip(!tipOpen)} />
          {myTurn && !hint && !met && <Nudge onOpen={() => openTip(true)} onSeen={meet} />}
        </>
      )}

      {game && playing && !over && (
        <div ref={dockRef} className="he-dock">
          {myChips !== undefined && !(myId in game.out) && (
            <div className="he-cash">
              <b>{chips(myChips)}</b><span>your chips</span>
              {markersOf(game, myId).map(role => <Puck key={role} role={role} />)}
            </div>
          )}
          {named && showOwn && !hint && phase !== 'deal' && <p className={`he-name ${game.in.includes(myId) ? '' : 'out'}`}>{ownHand(mine.cards, game.shared)}</p>}
          <div className={`he-status ${status.mine && !helped ? 'mine' : ''}`}>
            <span>{helped ? 'The game checks and folds for you' : status.text}</span>
            {total !== undefined && left !== null && <i><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, ((left - 1) * 1000) / total))})` }} /></i>}
            {tall && raiseOpen && inPots > 0 && <em>Pot {chips(inPots)}</em>}
            {status.mine && left !== null && left <= COUNT_FROM && <b>{left}</b>}
          </div>
          {helped ? <div className="he-acts one"><button className="he-btn main" onClick={actions.back}>I’m here</button></div>
            : result ? <div className="he-banner" key={game.hand}><b>{result.title}</b><span>{result.text}</span></div>
              : resting ? <p className="he-resting">{resting}</p>
              : can && raiseOpen ? <RaiseControl game={game} myId={myId} can={{ ...can, raise: can.raise! }} busy={busy} onRaise={to => { setRaising(null); move(() => actions.raise(to)); }} onClose={() => setRaising(null)} />
                : can && !chosen ? (
                  <div className={`he-acts ${can.raise ? '' : 'two'}`}>
                    <button className={`he-btn ${good === 'fold' ? 'good' : ''}`} disabled={busy} onClick={() => move(actions.fold)}>Fold</button>
                    <button className={`he-btn ${can.raise ? '' : 'main'} ${good === 'call' ? 'good' : ''}`} disabled={busy} onClick={() => move(actions.call)}>{callText(can.call, myChips ?? 0)}{can.call > 0 && <small>{chips(can.call)}</small>}</button>
                    {can.raise && (can.raise.from === can.raise.most
                      ? <button className={`he-btn main ${good === 'raise' ? 'good' : ''}`} disabled={busy} onClick={() => move(() => actions.raise(can.raise!.most))}>All in<small>{chips(can.raise.most)}</small></button>
                      : <button className={`he-btn main ${good === 'raise' ? 'good' : ''}`} disabled={busy} onClick={() => setRaising(game)}>{raiseWord(game)}</button>)}
                  </div>
                ) : phase === 'bet' || phase === 'board' ? (
                  <div className="he-acts one"><button className="he-btn ahead" aria-pressed={chosen} onClick={() => setAhead(chosen ? 0 : game.hand)}><span className="he-box" aria-hidden="true" />Check or fold<small>on my turn</small></button></div>
                ) : <div className="he-acts one" />}
        </div>
      )}
      <p className="sr-only" aria-live="polite">{fresh.map(item => tellNews(item, room, myId)).join(' ')} {myTurn ? 'Your turn.' : ''}</p>
      {asked && <HoldemHelp room={room} myId={myId} asked={asked} onClose={() => setAsked(null)} />}
      {playing && !over && <TurnTip tall={tall} />}
      <div ref={edge} className="lc-edge" />
      {over}
    </section>
  );
}
