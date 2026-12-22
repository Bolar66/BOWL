import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, AnimatePresence, type Transition } from 'framer-motion';
import Avatar, { type AvatarData } from './Avatar';
import CountdownRing from './CountdownRing';
import Hearts from './Hearts';
import Icon from './Icon';
import { pileSpots, type PileSpot } from './roundPile';
import { computeLayout, type Point } from './tableLayout';
import ChatBubble, { type BubbleData } from './ChatBubble';
import { colorOf } from '../constants/players';
import { REVEAL } from '../constants/reveal';
import { SYMBOL_INFO } from '../constants/symbols';

export interface TablePlayer extends AvatarData {
  hearts: number;
  wins: number;
  isMe: boolean;
  isBot: boolean;
  isConnected: boolean;
  hasPicked: boolean;
  isDnf: boolean;
  // Sits out because the round decides the game between others, not because the hearts ran out
  outOfDecider: boolean;
  isWinner: boolean;
  revealedSymbol: string | null;
  streak: number;
  matchWins: number;
  leaf: boolean;
  bubble: BubbleData | null;
}

interface GameTableProps {
  players: TablePlayer[];
  winsRequired: number;
  countdown: number | null;
  endsAt: number | null;
  totalMs: number;
  paused: boolean;
  isRevealPhase: boolean;
  // The winning hand has hit the table: from now on the result may be shown
  landed: boolean;
  isDraw: boolean;
  // A round ended in a draw a moment ago, and the same round is being played again
  drawNotice: boolean;
}

// The size of the field is tracked, so that the layout updates e.g. when a phone is turned
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setSize({ w: Math.round(width), h: Math.round(height) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
}

// The ring around an avatar: one segment per win needed, with the won segments filled
function WinsRing({ wins, required, size }: { wins: number; required: number; size: number }) {
  const r = size / 2 - 2;
  const c = 2 * Math.PI * r;
  const gap = required > 1 ? Math.min(8, c / required / 3) : 0;
  const seg = c / required - gap;
  return (
    <svg className="wins-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {Array.from({ length: required }).map((_, i) => (
        <circle
          key={i}
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={4}
          strokeLinecap="round"
          className={i < wins ? 'won' : ''}
          strokeDasharray={`${seg} ${c - seg}`}
          strokeDashoffset={-(i * (seg + gap)) + c / 4}
        />
      ))}
    </svg>
  );
}

// The way of a card from its player to the pile. The beaten hand is pushed to the middle, the winning one is
// lifted and slammed on it, and the hit throws the beaten one out from under. The times are parts of the whole.
const AT = [0, REVEAL.leave, (REVEAL.leave + REVEAL.hit) / 2, REVEAL.hit, REVEAL.settle].map(t => t / REVEAL.settle);

function pilePath(way: Point, spot: PileSpot, winner: boolean) {
  const x = way.x + spot.x, y = way.y + spot.y;
  return winner
    ? { x: [0, 0, x * 0.72, x, x], y: [0, 0, y * 0.72, y, y], rotate: [0, 0, 5, spot.rotate, spot.rotate], scale: [1, 1, spot.scale * 1.3, spot.scale * 0.95, spot.scale] }
    : { x: [0, 0, way.x * 0.6, way.x + spot.x * 0.4, x], y: [0, 0, way.y * 0.6, way.y + spot.y * 0.4, y], rotate: [0, 0, 0, 0, spot.rotate], scale: [1, 1, spot.scale, spot.scale, spot.scale] };
}

function PlayCard({ player, isRevealPhase, landed, isDraw, drawNotice, way, spot }: {
  player: TablePlayer; isRevealPhase: boolean; landed: boolean; isDraw: boolean; drawNotice: boolean;
  // The way from the place of the card to the middle of the bowl
  way: Point;
  // The place in the pile, when the round has a winner
  spot: PileSpot | null;
}) {
  const drawn = drawNotice && player.revealedSymbol !== null;
  const revealed = (isRevealPhase && !player.isDnf) || drawn;
  // The latest revealed hand is remembered, so that the card still shows it while turning back face down
  const [lastSymbol, setLastSymbol] = useState(player.revealedSymbol);
  if (player.revealedSymbol && player.revealedSymbol !== lastSymbol) setLastSymbol(player.revealedSymbol);
  const symbolKey = player.revealedSymbol ?? lastSymbol;
  const symbol = symbolKey ? SYMBOL_INFO[symbolKey] : null;

  let state = 'thinking';
  if (player.isDnf) state = 'dnf';
  else if (revealed) state = !landed || isDraw || drawn ? 'shown' : player.isWinner ? 'winner' : 'beaten';
  else if (player.hasPicked) state = 'locked';

  // Equal hands bump into each other and bounce back
  const move = spot && !player.isDnf ? pilePath(way, spot, player.isWinner)
    : drawn ? { x: [0, 0, way.x * 0.2, 0], y: [0, 0, way.y * 0.2, 0], rotate: 0, scale: 1 }
      : { x: 0, y: 0, rotate: 0, scale: 1 };
  const transition: Transition = spot && !player.isDnf
    ? { duration: REVEAL.settle, times: AT, ease: ['linear', 'easeOut', 'easeIn', 'easeOut'] }
    : drawn ? { duration: 0.9, times: [0, 0.38, 0.62, 1], ease: ['linear', 'easeIn', 'easeOut'] }
      : { type: 'spring', stiffness: 300, damping: 30 };
  return (
    <motion.div className={`play-card ${state}`} animate={move} transition={transition}>
      <motion.div
        className="play-card-inner"
        initial={false}
        animate={{ rotateY: revealed ? 180 : 0 }}
        transition={{ duration: REVEAL.turn, ease: [0.3, 0.7, 0.2, 1] }}
      >
        <div className="play-card-face back">
          {player.isDnf && !player.outOfDecider
            ? <Icon name="sleep" size={30} />
            : <svg className="card-bowl" viewBox="0 0 40 40"><path d="M4 17h32a16 15 0 0 1-32 0Z" /><path d="M14.5 34.5h11" /></svg>}
          {state === 'locked' && <span className="card-check"><Icon name="check" size={16} /></span>}
        </div>
        <div className="play-card-face front">
          {symbol && <span className="card-emoji">{symbol.emoji}</span>}
          <span className="card-label">{symbol?.label ?? 'Ei valintaa'}</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

// What the cards show, in words for a screen reader
function spokenState(player: TablePlayer, isRevealPhase: boolean) {
  const name = player.isMe ? 'Sinä' : player.username;
  if (player.isDnf) return `${name}: ei mukana tällä kierroksella`;
  if (isRevealPhase) {
    const hand = player.revealedSymbol ? SYMBOL_INFO[player.revealedSymbol]?.label : null;
    return `${name}: ${hand ?? 'ei valintaa'}${player.isWinner ? ', voitti kierroksen' : ''}`;
  }
  return `${name}: ${player.hasPicked ? 'valinnut' : 'miettii'}`;
}

export default function GameTable({
  players, winsRequired, countdown, endsAt, totalMs, paused, isRevealPhase, landed, isDraw, drawNotice,
}: GameTableProps) {
  const meIndex = Math.max(players.findIndex(p => p.isMe), 0);
  const ordered = [...players.slice(meIndex), ...players.slice(0, meIndex)];
  const { ref, w, h } = useElementSize<HTMLDivElement>();
  const layout = computeLayout(w, h, Math.min(ordered.length, 4));
  const { center } = layout;
  // The last seconds always get a red glow, even when everyone has already picked (atmosphere)
  const urgent = countdown !== null && countdown <= 3 && !paused && !isRevealPhase;
  // The places of the hands in the pile, for a round that has a winner. A player who sat out is not in it.
  const inPile = isRevealPhase && !isDraw && ordered.some(p => p.isWinner) ? ordered.filter(p => !p.isDnf) : [];
  const wayOf = (i: number): Point => {
    const { card } = layout.seats[i] ?? layout.seats[0]!;
    return { x: (center.x - card.x) / layout.scale, y: (center.y - card.y) / layout.scale };
  };
  const spots = pileSpots(inPile.map(p => {
    const way = wayOf(ordered.indexOf(p));
    return { from: { x: -way.x, y: -way.y }, winner: p.isWinner };
  }), layout.bowl.width / layout.scale);
  const spotOf = (player: TablePlayer) => spots[inPile.indexOf(player)] ?? null;

  return (
    <div
      ref={ref}
      style={{ '--s': layout.scale, '--ps': layout.plateScale, '--cx': `${center.x}px`, '--cy': `${center.y}px`, '--field': `${w}px` } as CSSProperties}
      data-urgency={urgent ? countdown : undefined}
      className={`table-field ${urgent && !drawNotice ? 'urgent' : ''} ${isRevealPhase ? 'revealing' : ''} ${drawNotice ? 'noticing' : ''}`}
    >
      {/* The hit makes the bowl nod and sends a ring from the middle to the rim */}
      <div className={`table-bowl ${landed && !isDraw ? 'hit' : ''}`} style={layout.bowl} aria-hidden="true">
        <div className="table-basin">
          <div className="table-glow" />
          {landed && !isDraw && <span className="table-ring" />}
        </div>
      </div>

      <div className="table-center">
        <AnimatePresence mode="wait" initial={false}>
          {paused ? (
            <motion.div key="paused" className="table-paused" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
              <Icon name="pause" size={40} />
            </motion.div>
          ) : drawNotice ? (
            <motion.div key="draw" className="table-word draw" initial={{ opacity: 0, scale: 1.4 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', stiffness: 380, damping: 24 }}>
              Tasapeli
            </motion.div>
          ) : countdown !== null ? (
            <motion.div key="timer" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}>
              <CountdownRing
                countdown={countdown}
                endsAt={endsAt}
                totalMs={totalMs}
                players={ordered.filter(p => !p.isDnf).map(p => ({ id: p.userId, color: colorOf(p), picked: p.hasPicked }))}
              />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {w > 0 && ordered.map((player, i) => {
        const { plate, card, upright } = layout.seats[i] ?? layout.seats[0]!;
        const connecting = !player.isConnected && !player.isBot;
        return (
          <div key={player.userId} style={{ '--player': colorOf(player) } as CSSProperties}>
            <div className="card-slot" style={{ left: card.x, top: card.y, zIndex: spotOf(player)?.layer }} aria-hidden="true">
              <PlayCard
                player={player} isRevealPhase={isRevealPhase} landed={landed} isDraw={isDraw} drawNotice={drawNotice}
                way={wayOf(i)} spot={spotOf(player)}
              />
            </div>

            <div
              className={[
                'seat',
                upright ? 'upright' : 'row',
                player.isMe ? 'me' : '',
                player.isDnf ? 'dnf' : '',
                landed && !isDraw ? (player.isWinner ? 'winner' : 'loser') : '',
              ].join(' ')}
              style={{ left: plate.x, top: plate.y }}
            >
              <span className="sr-only">{spokenState(player, isRevealPhase)}</span>
              <div className="seat-avatar">
                <WinsRing wins={player.wins} required={winsRequired} size={56} />
                <Avatar player={player} size={42} />
                <ChatBubble bubble={player.bubble} side={plate.x > w / 2 + 10 ? 'left' : 'right'} />
                {(player.matchWins > 0 || player.leaf) && (
                  <span className="match-wins" title={`${player.matchWins} pelivoittoa tässä huoneessa`}>
                    {player.matchWins > 0 && <><Icon name="trophy" size={12} />{player.matchWins}</>}{player.leaf && '🍃'}
                  </span>
                )}
                <AnimatePresence>
                  {player.streak >= 2 && (
                    <motion.span
                      key={player.streak}
                      className="streak"
                      initial={{ scale: 0, rotate: -20 }}
                      animate={{ scale: 1, rotate: 0 }}
                      exit={{ scale: 0 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.15 }}
                      title={`${player.streak} kierrosvoittoa putkeen`}
                    >
                      <Icon name="flame" size={12} />{player.streak}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
              <div className="seat-tag">
                <div className="seat-name" title={player.username}>{player.isMe ? 'Sinä' : player.username}</div>
                <div className="seat-meta">
                  {connecting ? <span className="seat-status">Yhdistää…</span> : (
                    <>
                      <Hearts left={player.hearts} />
                      <span className="seat-wins" role="img" aria-label={`${player.wins}/${winsRequired} kierrosvoittoa`} title="Kierrosvoitot">
                        {/* The win of a deciding round goes past the target */}
                        {player.wins}{player.wins <= winsRequired && <small>/{winsRequired}</small>}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
