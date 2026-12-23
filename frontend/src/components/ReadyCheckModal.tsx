import { useState } from 'react';
import Hearts from './Hearts';
import Icon from './Icon';
import Modal from './Modal';
import RulesList from './RulesList';
import { MODE_LABEL, type GameMode } from '../constants/symbols';
import Avatar, { type AvatarData } from './Avatar';
import { listNames } from '../constants/names';

interface ReadyCheckModalProps {
  visible: boolean;
  reason: 'game-start' | 'round-gap' | 'manual-pause' | null;
  readyNames: string[];
  players: AvatarData[];
  myUsername: string;
  mode: GameMode;
  winsRequired: number;
  // The players of a deciding round, when that is what comes next
  decider: string[];
  onReady: () => void;
  // Given when the ones who are ready have waited long enough for the rest
  onGoOn?: () => void;
  onExit: () => void;
}

// Everyone confirms being ready before the game (and before every round in the relaxed speed)
export default function ReadyCheckModal({
  visible, reason, readyNames, players, myUsername, mode, winsRequired, decider, onReady, onGoOn, onExit,
}: ReadyCheckModalProps) {
  const [view, setView] = useState<'ready' | 'rules'>('ready');
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setView('ready');
  }
  const iAmReady = readyNames.includes(myUsername);
  const isStart = reason === 'game-start';
  const deciding = !isStart && decider.length > 0;
  const title = isStart ? 'The game is about to start' : deciding ? 'Tiebreaker' : 'Next round';
  const tied = [...decider.filter(n => n === myUsername).map(() => 'you'), ...decider.filter(n => n !== myUsername)];
  const waiting = players.filter(p => !readyNames.includes(p.username)).map(p => p.username);

  return (
    <Modal open={visible} label={title}>
      {view === 'rules' ? (
        <>
          <h2 className="sheet-title">Rules</h2>
          <RulesList mode={mode} />
          <button className="btn btn-secondary btn-block" onClick={() => setView('ready')}>Back</button>
        </>
      ) : (
        <>
          <h2 className="sheet-title">{title}</h2>
          <p className="sheet-sub">
            {deciding
              ? `At the target together: ${tied.slice(0, -1).join(', ')} and ${tied.at(-1)}. This round decides the winner.`
              : `${MODE_LABEL[mode]}: first to ${winsRequired} ${winsRequired === 1 ? 'round win' : 'round wins'}.`}
          </p>

          <ul className="ready-list">
            {players.map(p => {
              const ready = readyNames.includes(p.username);
              return (
                <li key={p.userId} className={ready ? 'ready' : ''}>
                  <span className="ready-avatar">
                    <Avatar player={p} size={56} />
                    {ready && <span className="check-token"><Icon name="check" size={14} /></span>}
                  </span>
                  <span className="ready-name">{p.username === myUsername ? 'You' : p.username}</span>
                  <span className="sr-only">{ready ? 'ready' : 'not ready yet'}</span>
                </li>
              );
            })}
          </ul>

          {isStart && (
            <p className="hearts-explainer">
              <Hearts left={3} size={18} />
              <span>If you don’t pick in time, you lose a heart. With no hearts left, being late loses you the round.</span>
            </p>
          )}

          {iAmReady && onGoOn ? (
            <button className="btn btn-primary btn-block btn-lg" onClick={onGoOn}>Go on without {listNames(waiting)}</button>
          ) : (
            <button className="btn btn-primary btn-block btn-lg" onClick={onReady} disabled={iAmReady}>
              {iAmReady ? `Waiting for ${listNames(waiting) || 'the others'}` : 'I’m ready'}
            </button>
          )}
          {/* Only before the first round: in the middle of a game leaving is a forfeit, and the pause menu asks first */}
          {isStart && (
            <div className="sheet-links">
              <button className="text-btn" onClick={() => setView('rules')}>Rules</button>
              <button className="text-btn" onClick={onExit}>Leave the room</button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
