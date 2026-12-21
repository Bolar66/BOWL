import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Avatar, { type AvatarData } from './Avatar';
import CountdownRing from './CountdownRing';
import Hearts from './Hearts';
import Icon from './Icon';
import { computeLayout, type Point } from './tableLayout';
import ChatBubble, { type BubbleData } from './ChatBubble';
import { colorOf } from '../constants/players';
import { SYMBOL_INFO } from '../constants/symbols';

export interface TablePlayer extends AvatarData {
  hearts: number;
  wins: number;
  isMe: boolean;
  isBot: boolean;
  isConnected: boolean;
  hasPicked: boolean;
  isDnf: boolean;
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
  isDraw: boolean;
  // A round ended in a draw a moment ago, and the same round is being played again
  drawNotice: boolean;
}

// The winning hand rises to the middle of the bowl when the cards have turned
const RISE_DELAY = 0.7;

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

function PlayCard({ player, isRevealPhase, isDraw, index, toCenter }: {
  player: TablePlayer; isRevealPhase: boolean; isDraw: boolean; index: number;
  // The way from the place of the card to the middle of the bowl, for the only winner of the round
  toCenter: Point | null;
}) {
  const revealed = isRevealPhase && !player.isDnf;
  const lost = revealed && !isDraw && !player.isWinner;
  // The latest revealed hand is remembered, so that the card still shows it while turning back face down
  const [lastSymbol, setLastSymbol] = useState(player.revealedSymbol);
  if (player.revealedSymbol && player.revealedSymbol !== lastSymbol) setLastSymbol(player.revealedSymbol);
  const symbolKey = player.revealedSymbol ?? lastSymbol;
  const symbol = symbolKey ? SYMBOL_INFO[symbolKey] : null;

  let state = 'thinking';
  if (player.isDnf) state = 'dnf';
  else if (revealed) state = player.isWinner ? 'winner' : lost ? 'lost' : 'draw';
  else if (player.hasPicked) state = 'locked';

  const rise = state === 'winner' && toCenter;
  return (
    <motion.div
      className={`play-card ${state}`}
      animate={{
        x: rise ? toCenter.x : 0,
        y: rise ? toCenter.y : 0,
        scale: rise ? 1.65 : state === 'winner' ? 1.18 : state === 'lost' ? 0.9 : 1,
      }}
      transition={{ type: 'spring', stiffness: 260, damping: 22, delay: revealed ? RISE_DELAY : 0 }}
    >
      <motion.div
        className="play-card-inner"
        initial={false}
        animate={{ rotateY: revealed ? 180 : 0 }}
        transition={{ duration: 0.5, delay: revealed ? index * 0.08 : 0, ease: [0.3, 0.7, 0.2, 1] }}
      >
        <div className="play-card-face back">
          {player.isDnf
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
  players, winsRequired, countdown, endsAt, totalMs, paused, isRevealPhase, isDraw, drawNotice,
}: GameTableProps) {
  const meIndex = Math.max(players.findIndex(p => p.isMe), 0);
  const ordered = [...players.slice(meIndex), ...players.slice(0, meIndex)];
  const { ref, w, h } = useElementSize<HTMLDivElement>();
  const layout = computeLayout(w, h, Math.min(ordered.length, 4));
  const { center } = layout;
  // The last seconds always get a red glow, even when everyone has already picked (atmosphere)
  const urgent = countdown !== null && countdown <= 3 && !paused && !isRevealPhase;
  const onlyWinner = isRevealPhase && !isDraw && ordered.filter(p => p.isWinner).length === 1;

  return (
    <div
      ref={ref}
      style={{ '--s': layout.scale, '--ps': layout.plateScale, '--cx': `${center.x}px`, '--cy': `${center.y}px`, '--field': `${w}px` } as CSSProperties}
      data-urgency={urgent ? countdown : undefined}
      className={`table-field ${urgent && !drawNotice ? 'urgent' : ''} ${isRevealPhase ? 'revealing' : ''} ${drawNotice ? 'noticing' : ''}`}
    >
      <div className="table-bowl" style={layout.bowl} aria-hidden="true">
        <div className="table-basin"><div className="table-glow" /></div>
      </div>

      <AnimatePresence>
        {w > 0 && onlyWinner && (
          <motion.div
            key="disc"
            className="winner-disc"
            initial={{ opacity: 0, scale: 0.2 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.2 } }}
            transition={{ type: 'spring', stiffness: 240, damping: 20, delay: RISE_DELAY }}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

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
        const rises = onlyWinner && player.isWinner;
        const s = layout.scale;
        return (
          <div key={player.userId} style={{ '--player': colorOf(player) } as CSSProperties}>
            <div className={`card-slot ${rises ? 'rising' : ''}`} style={{ left: card.x, top: card.y }} aria-hidden="true">
              <PlayCard
                player={player} isRevealPhase={isRevealPhase} isDraw={isDraw} index={i}
                toCenter={rises ? { x: (center.x - card.x) / s, y: (center.y - card.y) / s } : null}
              />
            </div>

            <div
              className={[
                'seat',
                upright ? 'upright' : 'row',
                player.isMe ? 'me' : '',
                player.isDnf ? 'dnf' : '',
                isRevealPhase && !isDraw ? (player.isWinner ? 'winner' : 'loser') : '',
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
                      transition={{ type: 'spring', stiffness: 500, damping: 15, delay: 0.6 }}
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
                        {player.wins}<small>/{winsRequired}</small>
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
