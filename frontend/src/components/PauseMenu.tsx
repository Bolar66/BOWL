import { useState, type ReactNode } from 'react';
import Icon from './Icon';
import Modal from './Modal';
import RulesList from './RulesList';
import type { GameMode } from '../constants/symbols';
import { listNames } from '../constants/names';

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
  // Given when the ones who are ready have waited long enough for the rest
  onGoOn?: () => void;
  onOpenAudio: () => void;
  onOpenChat: () => void;
  unread: number;
  lastMessage: { name: string; text: string } | null;
  onExit: () => void;
}

// A pause stops the game for everyone; it goes on when each player has confirmed being ready
export default function PauseMenu({
  visible, iAmReady, waitingFor, pausedByName, pausedByMe = false, mode = 'classic', rules, showChat = true, exitText, resumeNote = 'The round that was interrupted starts again.', onToggleReady, onGoOn, onOpenAudio, onOpenChat, unread, lastMessage, onExit,
}: PauseMenuProps) {
  const [view, setView] = useState<'menu' | 'rules' | 'confirm-exit'>('menu');

  // The menu always opens in its main view
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setView('menu');
  }

  const stuck = iAmReady && waitingFor.length > 0;
  const missing = listNames(waitingFor);
  const title = pausedByMe ? 'You paused the game' : pausedByName ? `${pausedByName} paused the game` : 'Game paused';

  return (
    <Modal open={visible} label={title}>
      {view === 'rules' && (
        <>
          <h2 className="sheet-title">Rules</h2>
          {rules ?? <RulesList mode={mode} />}
          <button className="btn btn-secondary btn-block" onClick={() => setView('menu')}>Back</button>
        </>
      )}

      {view === 'confirm-exit' && (
        <>
          <h2 className="sheet-title">Leave the game?</h2>
          <p className="sheet-sub">{exitText ?? 'The others go on without you. You can’t come back while the game is running.'}</p>
          <div className="sheet-actions">
            <button className="btn btn-danger btn-block" onClick={onExit}>Leave the game</button>
            <button className="btn btn-secondary btn-block" onClick={() => setView('menu')}>Cancel</button>
          </div>
        </>
      )}

      {view === 'menu' && (
        <>
          <h2 className="sheet-title">{title}</h2>
          <p className="sheet-sub">
            {stuck && onGoOn
              ? `You can go on without ${missing}. They keep their place and can come back at any time.`
              : <>{stuck && `Still waiting for ${missing}. `}{resumeNote}</>}
          </p>
          {/* During a pause the speech bubbles on the table are under the menu, so the latest message is
              shown here */}
          {lastMessage && (
            <button className="pause-last-msg" onClick={onOpenChat}>
              <b>{lastMessage.name}:</b> {lastMessage.text}
            </button>
          )}
          <div className="sheet-actions">
            {stuck && onGoOn && <button className="btn btn-block btn-lg btn-primary" onClick={onGoOn}>Go on without {missing}</button>}
            <button className={`btn btn-block btn-lg ${iAmReady ? 'btn-secondary' : 'btn-primary'}`} onClick={onToggleReady}>
              {iAmReady ? 'I’m not ready after all' : 'Continue'}
            </button>
            <div className="pause-tools">
              {showChat && (
                <button className="btn btn-secondary" onClick={onOpenChat}>
                  <Icon name="chat" size={24} />Chat{unread > 0 && <span className="unread">{unread > 9 ? '9+' : unread}</span>}
                </button>
              )}
              <button className="btn btn-secondary" onClick={() => setView('rules')}><Icon name="book" size={24} />Rules</button>
              <button className="btn btn-secondary" onClick={onOpenAudio}><Icon name="sound" size={24} />Sound</button>
            </div>
            <button className="btn btn-ghost btn-block" onClick={() => setView('confirm-exit')}>Leave the game</button>
          </div>
        </>
      )}
    </Modal>
  );
}
