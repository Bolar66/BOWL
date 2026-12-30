import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { COLOURS, isWild, mayLeaveOne, type Colour, type OwnCards } from '../../../../shared/lastCard';
import { GLAZE } from '../../cards/glaze';
import { layoutOf, RISE } from '../../cards/hand';
import type { Mood } from '../../cards/kitchen';
import { cardName, placeHand } from '../../cards/lastCardHand';
import type { LiveCardRoom } from '../../hooks/useCardRoom';
import { useKitchen, useTurnLight, type TableSet } from '../../hooks/useKitchen';
import ChatBubble from '../ChatBubble';
import type { TableProps } from '../cards/CardRoomPage';
import HandButtons from '../cards/HandButtons';
import Seats from '../cards/Seats';
import TurnTip from '../cards/TurnTip';
import { many, othersAround, playerIn, withFace } from '../cards/types';
import { ColourTag, SignIcon } from './CardFace';
import type { LastCardRoomInfo } from './types';
import { hasPairs, hintFor, mayAdd, mayThrow, noteOf, roundEnd, stampOf, tellNews, wanted } from './words';

type Kitchen = typeof import('../../cards/kitchenStage');
// If the server does not answer to a move, the cards can be pressed again
const ANSWER_MS = 1_500;
const WHY_MS = 2_600;
// The last seconds of the own turn are counted
const COUNT_FROM = 9;
const NONE: readonly number[] = [];

export interface KitchenActions {
  throwCard: (card: number, colour?: Colour, more?: number[]) => void;
  draw: () => void;
  keep: () => void;
  doubt: () => void;
  say: () => void;
  catchForgetter: () => void;
  back: () => void;
}

// A player who is skipped gets a big stamp, and one who must take cards sees how many
const Stamp = ({ cards, at }: { cards: number; at?: string }) => (
  <span className={`lc-stamp ${at ? '' : 'mine'} ${cards ? 'cards' : ''}`} data-at={at} aria-hidden="true"><i>{cards ? `+${cards}` : <SignIcon sign="skip" />}</i></span>
);

// The kitchen in 3D and everything on top of it. It is there when a room is opened, and it is ready before the game starts.
export default function KitchenView({ room, fresh, recent, myId, playing, connected, left, bubbles, actions, top, over, onFail }: TableProps<LiveCardRoom<never, LastCardRoomInfo, OwnCards>> & { actions: KitchenActions }) {
  const { game, mine, phase, settings, endsAt, live, paused } = room;
  const mood = useRef<Mood>({ colour: 'jade', direction: 1, thrills: 0, turns: 0 });
  // The mood is read by the kitchen in every picture
  const [set] = useState((): TableSet<Kitchen> => ({ load: () => import('../../cards/kitchenStage'), create: (made, parts) => made.createKitchenStage(parts, mood.current) }));
  const { area, labels, edge, kitchen, w, h, bottom } = useKitchen(set, onFail);

  const may = mayThrow(room, myId);
  // The cards that are thrown at once, when there are several to choose from. They belong to this hand and this card on the table.
  const [pick, setPick] = useState<{ on: string; cards: readonly number[] }>({ on: '', cards: NONE });
  const now = `${game?.round} ${game?.bowl.at(-1)} ${mine?.hand.join()}`;
  const picked = may && pick.on === now ? pick.cards : NONE;
  const active = playing && !paused;
  useEffect(() => { kitchen?.stage.setActive(active); }, [kitchen, active]);
  useEffect(() => {
    if (!kitchen || !game || phase === 'lobby') return;
    const { made: { buildLastCard, moodOf }, stage } = kitchen;
    Object.assign(mood.current, moodOf({ view: game, phase }));
    stage.show(buildLastCard({ phase, view: game, mine, myId, who: id => withFace(playerIn(room, id)), may: picked.length > 0 ? mayAdd(room, picked) : mayThrow(room, myId), left: 1, bottom }), !live);
  }, [kitchen, room, game, mine, phase, myId, live, bottom, picked]);
  useTurnLight(active && phase === 'play' ? kitchen?.stage ?? null : null, game, myId, endsAt, { w, h });

  // A move has been sent, and the server has not answered yet. A new state of the game is the answer.
  const [sent, setSent] = useState<object | null>(null);
  const busy = !connected || (sent !== null && sent === game);
  const move = (run: () => void) => {
    if (busy || paused) return;
    setSent(game);
    setWhy(null);
    setChoosing(null);
    setPick({ on: '', cards: NONE });
    setTimeout(() => setSent(now => (now === game ? null : now)), ANSWER_MS);
    run();
  };
  // The wild card whose colour is being chosen
  const [choosing, setChoosing] = useState<number | null>(null);
  const asking = choosing !== null && !!may?.includes(choosing) ? choosing : null;
  const [why, setWhy] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!why) return;
    const timer = setTimeout(() => setWhy(null), WHY_MS);
    return () => clearTimeout(timer);
  }, [why]);
  const press = (card: number) => {
    if (!may) return;
    if (picked.length > 0 && !busy) {
      setChoosing(null);
      if (picked.includes(card)) {
        const rest = picked.filter(c => c !== card);
        // The first one must fit, so without it the others start again
        setPick({ on: now, cards: card === picked[0] && !may.includes(rest[0]!) ? NONE : rest });
        return;
      }
      if (mayAdd(room, picked).includes(card)) { setPick({ on: now, cards: [...picked, card] }); return; }
      if (may.includes(card)) { setPick({ on: now, cards: [card] }); return; }
    }
    if (!may.includes(card)) {
      setWhy({ text: mine?.drawn != null ? 'Only the card you drew can be thrown now' : game!.stack > 0 ? 'That doesn’t answer it' : `Not that one. It must be ${wanted(game!)}` });
      return;
    }
    if (hasPairs(room, card)) { if (!busy) setPick({ on: now, cards: [card] }); } else if (isWild(card)) setChoosing(old => (old === card ? null : card));
    else move(() => actions.throwCard(card));
  };
  const throwPicked = () => {
    const [first, ...more] = picked as [number, ...number[]];
    if (isWild(first)) setChoosing(first);
    else move(() => actions.throwCard(first, undefined, more));
  };
  useEffect(() => {
    if (asking === null) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setChoosing(null); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [asking]);

  const layout = layoutOf({ w: w || 1, h: h || 1 });
  const hand = mine && w > 0 ? placeHand(mine.hand, { w, h }, bottom) : null;
  const notes = recent.flatMap(({ item }) => noteOf(item, myId) ?? []);
  const noteFor = (id: number) => notes.filter(note => note.who === id).pop() ?? null;
  // Only the latest thing that happened to each player
  const stamps = new Map(recent.flatMap(({ item }) => stampOf(item) ?? []).map(stamp => [stamp.who, stamp]));
  const turned = recent.filter(({ item }) => item.kind === 'reverse').pop()?.item;
  const ended = roundEnd(room, myId);
  const hint = why ? { text: why.text, urgent: true } : hintFor(room, may, picked);
  const helped = !!game?.helped.includes(myId) && phase === 'play';
  const canSay = !!mine && !mine.said && phase === 'play' && (game?.forgot === myId || (!!may && mayLeaveOne(mine.hand, may, settings.together)));
  const canCatch = !!mine && phase === 'play' && game?.forgot != null && game.forgot !== myId;
  // The cards that are raised from the others
  const up = picked.length > 0 ? mayAdd(room, picked) : may ?? NONE;
  const others = game ? othersAround(game.seats, myId) : [];
  const myNote = noteFor(myId);
  const handTop = hand ? hand.top - hand.h * RISE : h - bottom - 60;

  const myTurn = phase === 'play' && !!may && !helped;
  return (
    <section ref={area} className={`lc-view ${layout} ${playing ? '' : 'resting'} ${myTurn ? 'my-turn' : ''}`} aria-label="The table" style={{ '--hand': `${handTop}px` } as CSSProperties}>
      <div ref={labels} className="lc-labels">
        {game && (
          <Seats
            room={room} others={others} acting={phase === 'play' ? game.turn : null} wonBy={ended ? [game.result!.winner] : []} bubbles={bubbles} scored={settings.target > 0} noteFor={noteFor}
            tell={id => many(game.cards[id] ?? 0, 'card')} stays={id => (game.said.includes(id) && game.cards[id] === 1 ? { text: 'Last card!', look: 'stays' } : null)}
          />
        )}
        {game?.colour && phase !== 'deal' && (
          <p className="lc-colour" data-at="colour" style={{ '--k': GLAZE[game.colour].light, '--d': GLAZE[game.colour].dark } as CSSProperties}><ColourTag colour={game.colour} />{game.stack > 0 && <b>+{game.stack}</b>}</p>
        )}
        {[...stamps.values()].map(({ n, who, cards }) => who !== myId && <Stamp key={`stamp${n}`} cards={cards} at={`stamp${who}`} />)}
        {game && turned && phase === 'play' && (
          <p key={`way${turned.n}`} className={`lc-way ${game.direction === 1 ? '' : 'back'}`} data-at="way" aria-hidden="true"><i><SignIcon sign="turn" />Direction changed</i></p>
        )}
        {game && <span className="lc-pile" data-at="pile" aria-hidden="true">{game.pile}</span>}
      </div>

      {top}
      {hand && (
        <HandButtons
          hand={hand} nameOf={cardName} can={card => !!may?.includes(card) || up.includes(card)} isUp={card => up.includes(card)} disabled={phase !== 'play' || !may} onPress={press}
          pressed={picked.length > 0 ? card => picked.includes(card) : asking === null ? undefined : card => asking === card}
          nth={picked.length > 1 ? card => picked.indexOf(card) + 1 || undefined : undefined}
        />
      )}

      {mine && stamps.has(myId) && <Stamp key={`stamp${stamps.get(myId)!.n}`} cards={stamps.get(myId)!.cards} />}
      {myNote && <em key={myNote.n} className={`lc-note mine ${myNote.loud ? 'loud' : ''}`}>{myNote.text}</em>}
      <div className="lc-bubble"><ChatBubble bubble={bubbles[myId] ?? null} side="up-start" /></div>

      {asking !== null && (
        <div className="lc-colours" role="dialog" aria-label="Choose a colour">
          <h2>Choose a colour</h2>
          <div>
            {COLOURS.map(colour => (
              <button key={colour} style={{ '--k': GLAZE[colour].light, '--d': GLAZE[colour].dark } as CSSProperties} onClick={() => move(() => actions.throwCard(asking, colour, picked.slice(1)))}><ColourTag colour={colour} /></button>
            ))}
          </div>
          <button className="lc-no" onClick={() => setChoosing(null)}>{picked.length > 1 ? 'Not these cards' : 'Not this card'}</button>
        </div>
      )}

      {phase === 'play' && mine && (
        <>
          <div className="lc-acts left">
            {canCatch ? (
              <button className="lc-btn hot" onClick={actions.catchForgetter}>{playerIn(room, game!.forgot!).username} forgot!</button>
            ) : (canSay || (mine.said && mine.hand.length <= 2)) && (
              <button className={`lc-btn ${canSay ? 'hot' : 'done'}`} disabled={!canSay} onClick={actions.say}>{canSay ? 'Last card!' : 'Called'}</button>
            )}
          </div>
          <div className="lc-acts right">
            {helped ? <button className="lc-btn hot" onClick={actions.back}>I’m here</button> : picked.length > 0 ? (
              <button className="lc-btn hot" disabled={busy} onClick={throwPicked}>Throw {picked.length}</button>
            ) : may && (
              <>
                {game!.doubted !== null && <button className="lc-btn" disabled={busy} onClick={() => move(actions.doubt)}>Doubt it</button>}
                {mine.drawn !== null
                  ? <button className="lc-btn" disabled={busy} onClick={() => move(actions.keep)}>Pass</button>
                  : <button className={`lc-btn ${may.length === 0 && game!.doubted === null ? 'hot' : ''}`} disabled={busy} onClick={() => move(actions.draw)}>{game!.stack > 0 ? `Take ${game!.stack}` : 'Draw'}</button>}
              </>
            )}
          </div>
        </>
      )}

      {phase === 'round' && ended && <div className="lc-round"><b>{ended.title}</b><span>{ended.text}</span></div>}
      <p className={`lc-hint ${hint.urgent ? 'urgent' : ''}`}>{myTurn && <strong>Your turn</strong>}{helped ? 'The game plays for you' : hint.text}{may && !helped && left !== null && left <= COUNT_FROM && <b>{left}</b>}</p>
      <p className="sr-only" aria-live="polite">{fresh.map(item => tellNews(item, room, myId)).join(' ')} {may ? 'Your turn.' : ''}</p>
      {playing && !over && <TurnTip tall={layout === 'tall'} />}
      <div ref={edge} className="lc-edge" />
      {over}
    </section>
  );
}
