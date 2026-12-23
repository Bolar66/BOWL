import { useRef } from 'react';
import { motion } from 'framer-motion';
import type { AvatarData } from './Avatar';
import BowlArt from './BowlArt';
import Icon from './Icon';
import Modal from './Modal';
import ResultList from './ResultList';

interface GameOverModalProps {
  open: boolean;
  winner: string | null;
  subtitle: string | null;
  standings: { player: AvatarData; wins: number; left: boolean }[];
  myUserId: number | undefined;
  myUsername: string;
  // Full games won in this room, keyed by player id
  matchWins: Record<number, number>;
  hostName: string | null;
  isHost: boolean;
  // Everyone else has left, so there is nobody to play the next game with
  alone: boolean;
  onReplay: () => void;
  onBackToLobby: () => void;
  onExit: () => void;
  // Hidden surprise: the winner taps the bowl three times
  onSecret: () => void;
  secretActive: boolean;
}

// The confetti is drawn once, so that a re-render does not change the animation
const CONFETTI_COLORS = ['#D4FF3A', '#7DD3FC', '#F9A8D4', '#FDBA74', '#C4B5FD'];
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: Math.random() * 100,
  delay: Math.random() * 0.6,
  duration: 1.8 + Math.random() * 1.4,
  drift: (Math.random() - 0.5) * 120,
  rotate: (Math.random() - 0.5) * 720,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
  wide: Math.random() > 0.5,
}));

function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {CONFETTI.map((c, i) => (
        <motion.span
          key={i}
          style={{ left: `${c.left}%`, background: c.color, width: c.wide ? 10 : 6, height: c.wide ? 6 : 10 }}
          initial={{ y: -20, x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: '105vh', x: c.drift, rotate: c.rotate, opacity: [1, 1, 0.8] }}
          transition={{ duration: c.duration, delay: c.delay, ease: [0.25, 0.4, 0.6, 1] }}
        />
      ))}
    </div>
  );
}

// The result of the game: the bowl is the trophy, and the winner rises from it
export default function GameOverModal({
  open, winner, subtitle, standings, myUserId, myUsername, matchWins, hostName, isHost, alone, onReplay, onBackToLobby, onExit,
  onSecret, secretActive,
}: GameOverModalProps) {
  const iWon = open && winner !== null && winner === myUsername;
  const taps = useRef<number[]>([]);

  function handleTrophyTap() {
    if (!iWon) return;
    const now = Date.now();
    taps.current = [...taps.current.filter(t => now - t < 1500), now];
    if (taps.current.length >= 3) {
      taps.current = [];
      onSecret();
    }
  }
  const sorted = [...standings].sort((a, b) => b.wins - a.wins);
  const champion = standings.find(s => s.player.username === winner)?.player;

  return (
    <>
    {/* The confetti is outside the dialog, so that it falls over the whole screen */}
    {iWon && !secretActive && <Confetti />}
    <Modal open={open} label="Game over">
      <div
        className={`trophy ${iWon ? 'won' : ''} ${secretActive ? 'lit' : ''}`}
        onClick={handleTrophyTap}
        aria-hidden="true"
        key={secretActive ? 'lit' : 'trophy'}
      >
        {secretActive ? '🔥' : <BowlArt pieces="kpsl" drop heroes={champion ? [champion] : []} />}
      </div>
      <h2 className="sheet-title big">{iWon ? 'You won the game!' : winner ? `${winner} won the game` : 'The game ended without a winner'}</h2>
      {subtitle && <p className="sheet-sub">{subtitle}</p>}

      <ResultList
        myUserId={myUserId}
        rows={sorted.map(({ player, wins, left }) => ({
          player,
          left,
          // Equal wins share the same place
          place: sorted.findIndex(s => s.wins === wins) + 1,
          score: wins,
          detail: (matchWins[player.userId] ?? 0) > 0 && (
            <span className="result-match" title="Games won in this room"><Icon name="trophy" size={16} />{matchWins[player.userId]}</span>
          ),
        }))}
      />

      {isHost && alone ? (
        <div className="sheet-actions">
          <p className="alone-note">Invite friends or add a bot, and play again.</p>
          <button className="btn btn-primary btn-block btn-lg" onClick={onBackToLobby}>Back to the room</button>
          <button className="btn btn-ghost btn-block" onClick={onExit}>Leave the room</button>
        </div>
      ) : isHost ? (
        <div className="sheet-actions">
          <button className="btn btn-primary btn-block btn-lg" onClick={onReplay}>Play again</button>
          <button className="btn btn-secondary btn-block" onClick={onBackToLobby}>Change settings</button>
          <button className="btn btn-ghost btn-block" onClick={onExit}>Leave the room</button>
        </div>
      ) : (
        <div className="sheet-actions">
          <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName ?? 'the host'} to start a new game</p>
          <button className="btn btn-ghost btn-block" onClick={onExit}>Leave the room</button>
        </div>
      )}
    </Modal>
    </>
  );
}
