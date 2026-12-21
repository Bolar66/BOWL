import { useState, type ReactNode } from 'react';
import Icon from './Icon';
import Modal from './Modal';
import RulesList from './RulesList';
import type { GameMode } from '../constants/symbols';

interface PauseMenuProps {
  visible: boolean;
  iAmReady: boolean;
  // The names of those the game is waiting for
  waitingFor: string[];
  pausedByName: string | null;
  pausedByMe?: boolean;
  // The rules of rock-paper-scissors for the game mode, or another game's own rules text
  mode?: GameMode;
  rules?: ReactNode;
  // Chat and the description of leaving are for multiplayer
  showChat?: boolean;
  exitText?: string;
  resumeNote?: string;
  onToggleReady: () => void;
  onOpenAudio: () => void;
  onOpenChat: () => void;
  unread: number;
  lastMessage: { name: string; text: string } | null;
  onExit: () => void;
}

// A pause stops the game for everyone; it goes on when each player has confirmed being ready
export default function PauseMenu({
  visible, iAmReady, waitingFor, pausedByName, pausedByMe = false, mode = 'classic', rules, showChat = true, exitText, resumeNote = 'Kesken jäänyt kierros alkaa alusta.', onToggleReady, onOpenAudio, onOpenChat, unread, lastMessage, onExit,
}: PauseMenuProps) {
  const [view, setView] = useState<'menu' | 'rules' | 'confirm-exit'>('menu');

  // The menu always opens in its main view
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setView('menu');
  }

  const title = pausedByMe ? 'Pysäytit pelin' : pausedByName ? `${pausedByName} pysäytti pelin` : 'Peli pysäytetty';

  return (
    <Modal open={visible} label={title}>
      {view === 'rules' && (
        <>
          <h2 className="sheet-title">Säännöt</h2>
          {rules ?? <RulesList mode={mode} />}
          <button className="btn btn-secondary btn-block" onClick={() => setView('menu')}>Takaisin</button>
        </>
      )}

      {view === 'confirm-exit' && (
        <>
          <h2 className="sheet-title">Poistutaanko pelistä?</h2>
          <p className="sheet-sub">{exitText ?? 'Muut jatkavat ilman sinua. Et voi palata kesken käynnissä olevan pelin.'}</p>
          <div className="sheet-actions">
            <button className="btn btn-danger btn-block" onClick={onExit}>Poistu pelistä</button>
            <button className="btn btn-secondary btn-block" onClick={() => setView('menu')}>Peruuta</button>
          </div>
        </>
      )}

      {view === 'menu' && (
        <>
          <h2 className="sheet-title">{title}</h2>
          <p className="sheet-sub">
            {iAmReady && waitingFor.length > 0 ? `Odotetaan vielä: ${waitingFor.join(', ')}. ` : ''}{resumeNote}
          </p>
          {/* During a pause the speech bubbles on the table are under the menu, so the latest message is
              shown here */}
          {lastMessage && (
            <button className="pause-last-msg" onClick={onOpenChat}>
              <b>{lastMessage.name}:</b> {lastMessage.text}
            </button>
          )}
          <div className="sheet-actions">
            <button className={`btn btn-block btn-lg ${iAmReady ? 'btn-secondary' : 'btn-primary'}`} onClick={onToggleReady}>
              {iAmReady ? 'En olekaan valmis' : 'Jatketaan'}
            </button>
            <div className="pause-tools">
              {showChat && (
                <button className="btn btn-secondary" onClick={onOpenChat}>
                  <Icon name="chat" size={24} />Chat{unread > 0 && <span className="unread">{unread > 9 ? '9+' : unread}</span>}
                </button>
              )}
              <button className="btn btn-secondary" onClick={() => setView('rules')}><Icon name="book" size={24} />Säännöt</button>
              <button className="btn btn-secondary" onClick={onOpenAudio}><Icon name="sound" size={24} />Äänet</button>
            </div>
            <button className="btn btn-ghost btn-block" onClick={() => setView('confirm-exit')}>Poistu pelistä</button>
          </div>
        </>
      )}
    </Modal>
  );
}
