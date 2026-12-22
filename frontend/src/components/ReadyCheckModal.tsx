import { useState } from 'react';
import Hearts from './Hearts';
import Icon from './Icon';
import Modal from './Modal';
import RulesList from './RulesList';
import { MODE_LABEL, type GameMode } from '../constants/symbols';
import Avatar, { type AvatarData } from './Avatar';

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
  onExit: () => void;
}

// Everyone confirms being ready before the game (and before every round in the relaxed speed)
export default function ReadyCheckModal({
  visible, reason, readyNames, players, myUsername, mode, winsRequired, decider, onReady, onExit,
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
  const title = isStart ? 'Peli alkaa' : deciding ? 'Ratkaisukierros' : 'Seuraava kierros';
  const tied = [...decider.filter(n => n === myUsername).map(() => 'sinä'), ...decider.filter(n => n !== myUsername)];
  const waiting = players.filter(p => !readyNames.includes(p.username)).map(p => p.username);

  return (
    <Modal open={visible} label={title}>
      {view === 'rules' ? (
        <>
          <h2 className="sheet-title">Säännöt</h2>
          <RulesList mode={mode} />
          <button className="btn btn-secondary btn-block" onClick={() => setView('ready')}>Takaisin</button>
        </>
      ) : (
        <>
          <h2 className="sheet-title">{title}</h2>
          <p className="sheet-sub">
            {deciding
              ? `Tavoitteessa yhtä aikaa: ${tied.slice(0, -1).join(', ')} ja ${tied.at(-1)}. Voittaja ratkeaa nyt.`
              : `${MODE_LABEL[mode]}: ${winsRequired} ${winsRequired === 1 ? 'kierrosvoitto' : 'kierrosvoittoa'} ratkaisee pelin.`}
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
                  <span className="ready-name">{p.username === myUsername ? 'Sinä' : p.username}</span>
                  <span className="sr-only">{ready ? 'valmis' : 'ei vielä valmis'}</span>
                </li>
              );
            })}
          </ul>

          {isStart && (
            <p className="hearts-explainer">
              <Hearts left={3} size={18} />
              <span>Jos et ehdi valita, menetät sydämen. Ilman sydämiä häviät kierroksen, jolla myöhästyt.</span>
            </p>
          )}

          <button className="btn btn-primary btn-block btn-lg" onClick={onReady} disabled={iAmReady}>
            {iAmReady ? `Odotetaan: ${waiting.join(', ') || 'muita'}` : 'Olen valmis'}
          </button>
          {/* Only before the first round: in the middle of a game leaving is a forfeit, and the pause menu asks first */}
          {isStart && (
            <div className="sheet-links">
              <button className="text-btn" onClick={() => setView('rules')}>Säännöt</button>
              <button className="text-btn" onClick={onExit}>Poistu huoneesta</button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
