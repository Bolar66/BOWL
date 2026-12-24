import { useState } from 'react';
import { KNOCKOUT_PLAYERS, KNOCKOUT_WINS, type KnockoutSettings } from '../../../../shared/knockout';
import type { BubbleData } from '../ChatBubble';
import Modal from '../Modal';
import PlayerBowl from '../PlayerBowl';
import RoomInvite from '../RoomInvite';
import RulesList from '../RulesList';
import { MODE_LABEL, type GameMode } from '../../constants/symbols';
import type { CupRoomInfo } from './types';

const LENGTHS = ['Quick', 'Classic', 'Long'];
const MODES: GameMode[] = ['classic', 'extended'];

export function CupRules({ settings }: { settings: KnockoutSettings }) {
  return (
    <>
      <ol className="how-to ko-how">
        <li><span>1</span>Two play at a time. The first to win {settings.wins} {settings.wins === 1 ? 'round' : 'rounds'} goes through, and the other one is out</li>
        <li><span>2</span>The others watch and guess who goes through</li>
        <li><span>3</span>Too late means a lost round. Whoever is away when their match starts is out</li>
      </ol>
      <RulesList mode={settings.mode} tiebreaker={false} />
    </>
  );
}

// The waiting room of a cup
export default function CupLobby({ room, myId, bubbles, onSettings, onStart, onAddBot, onRemoveBot }: {
  room: CupRoomInfo; myId: number | undefined; bubbles: Record<number, BubbleData>;
  onSettings: (settings: Partial<KnockoutSettings>) => void; onStart: () => void; onAddBot: () => void; onRemoveBot: (userId: number) => void;
}) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const { players, settings, hostId } = room;
  const isHost = hostId === myId;
  const hostName = players.find(p => p.userId === hostId)?.username ?? 'the host';
  const missing = KNOCKOUT_PLAYERS.min - players.length;
  // The bowl shows one free place more than there are players, so that eight places do not crowd it from the start
  const places = Math.min(KNOCKOUT_PLAYERS.max, Math.max(4, players.length + 1));
  return (
    <main className="room-lobby ko-lobby">
      <h1 className="sr-only">Knockout</h1>
      <div className="lobby-people">
        <RoomInvite roomCode={room.roomCode} path={`/knockout/${room.roomCode}`} message="Come and play a Rock Paper Scissors knockout cup!" memberIds={players.map(p => p.userId)} />
        <PlayerBowl
          players={players.map(p => ({ ...p, away: !p.connected }))} capacity={places} hostId={hostId} myUserId={myId} bubbles={bubbles} matchWins={room.cups} showFree
          onAddBot={isHost ? onAddBot : undefined} onRemoveBot={isHost ? onRemoveBot : undefined}
        />
      </div>
      <div className="lobby-setup">
        <section className={`card lobby-section ${isHost ? '' : 'readonly'}`}>
          <div className="section-head">
            <h2>First to</h2>
            <button className="text-btn" onClick={() => setRulesOpen(true)}>How to play</button>
          </div>
          <div className="big-choices" role="radiogroup" aria-label="First to">
            {KNOCKOUT_WINS.map((wins, i) => (
              <button key={wins} type="button" role="radio" aria-checked={settings.wins === wins} aria-label={`${LENGTHS[i]}, first to ${wins}`} className={settings.wins === wins ? 'active' : ''} disabled={!isHost} onClick={() => onSettings({ wins })}>
                <b>{wins}</b><span>{LENGTHS[i]}</span>
              </button>
            ))}
          </div>
          <div className={`seg ${isHost ? '' : 'readonly'}`} role="radiogroup" aria-label="Hands">
            {MODES.map(mode => (
              <button key={mode} type="button" role="radio" aria-checked={settings.mode === mode} className={settings.mode === mode ? 'active' : ''} disabled={!isHost} onClick={() => onSettings({ mode })}>{MODE_LABEL[mode]}</button>
            ))}
          </div>
        </section>
        <div className="lobby-cta">
          {isHost ? (
            <button className="btn btn-primary btn-block btn-lg" onClick={onStart} disabled={missing > 0}>
              {missing > 0 ? `${missing} more ${missing === 1 ? 'player' : 'players'} needed` : 'Draw the bracket'}
            </button>
          ) : (
            <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start the cup</p>
          )}
        </div>
      </div>
      <Modal open={rulesOpen} label="How to play" onBackdrop={() => setRulesOpen(false)}>
        <h2 className="sheet-title">How to play</h2>
        <CupRules settings={settings} />
        <button className="btn btn-secondary btn-block" onClick={() => setRulesOpen(false)}>Close</button>
      </Modal>
    </main>
  );
}
