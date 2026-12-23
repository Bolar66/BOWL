import { useState } from 'react';
import { MODE_LABEL } from '../constants/symbols';
import { MAX_PLAYERS, SETTING_LIMITS, type LobbySettings } from '../../../shared/kpsl';
import type { AvatarData } from './Avatar';
import type { BubbleData } from './ChatBubble';
import Hearts from './Hearts';
import Icon from './Icon';
import Modal from './Modal';
import PlayerBowl from './PlayerBowl';
import RoomInvite from './RoomInvite';
import RulesList from './RulesList';
import SetupRow from './SetupRow';
import { COMPACT, useMedia } from '../hooks/useMedia';

export type { LobbySettings };

interface LobbyPlayer extends AvatarData {
  isHost: boolean;
  isConnected: boolean;
  isBot: boolean;
}

interface RoomLobbyProps {
  roomCode: string;
  players: LobbyPlayer[];
  myUserId: number | undefined;
  matchWins: Record<number, number>;
  bubbles: Record<number, BubbleData>;
  isHost: boolean;
  settings: LobbySettings;
  onChange: (settings: LobbySettings) => void;
  onStart: () => void;
  onAddBot: () => void;
  onRemoveBot: (userId: number) => void;
}

function Stepper({ value, min, max, suffix, disabled, onChange, label }: {
  value: number; min: number; max: number; suffix?: string; disabled: boolean; onChange: (v: number) => void; label: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" disabled={disabled || value <= min} onClick={() => onChange(value - 1)} aria-label={`Less: ${label}`}><Icon name="minus" size={18} /></button>
      <span>{value}{suffix}</span>
      <button type="button" disabled={disabled || value >= max} onClick={() => onChange(value + 1)} aria-label={`More: ${label}`}><Icon name="plus" size={18} /></button>
    </div>
  );
}

function Segmented<T extends string>({ label, options, value, disabled, onChange }: {
  label: string; options: { value: T; label: string }[]; value: T; disabled: boolean; onChange: (v: T) => void;
}) {
  return (
    <div className={`seg ${disabled ? 'readonly' : ''}`} role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'active' : ''}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function RoomLobby({
  roomCode, players, matchWins, bubbles, myUserId, isHost, settings, onChange, onStart, onAddBot, onRemoveBot,
}: RoomLobbyProps) {
  const [sheet, setSheet] = useState<'settings' | 'times' | 'rules' | null>(null);
  const compact = useMedia(COMPACT);
  const host = players.find(p => p.isHost);
  const enoughPlayers = players.length >= 2;
  const readOnly = !isHost;

  const set = <K extends keyof LobbySettings>(key: K, value: LobbySettings[K]) => onChange({ ...settings, [key]: value });

  const mode = (
    <Segmented
      label="Hands"
      options={[{ value: 'classic', label: MODE_LABEL.classic }, { value: 'extended', label: MODE_LABEL.extended }]}
      value={settings.mode}
      disabled={readOnly}
      onChange={v => set('mode', v)}
    />
  );
  const winsAndSpeed = (
    <div className="setting-grid">
      <div className="setting setting-wins">
        <span className="setting-label">First to</span>
        <Stepper label="Wins needed" value={settings.winsRequired} min={SETTING_LIMITS.winsRequired.min} max={SETTING_LIMITS.winsRequired.max} disabled={readOnly} onChange={v => set('winsRequired', v)} />
      </div>
      <div className="setting">
        <span className="setting-label">Pace</span>
        <Segmented
          label="Pace"
          options={[{ value: 'fast', label: 'Fast' }, { value: 'relaxed', label: 'Relaxed' }]}
          value={settings.speed}
          disabled={readOnly}
          onChange={v => set('speed', v)}
        />
      </div>
    </div>
  );
  const times = (
    <>
      <div className="setting setting-row">
        <span className="setting-label">First round</span>
        <Stepper label="First round" value={settings.firstRoundSeconds} min={SETTING_LIMITS.firstRoundSeconds.min} max={SETTING_LIMITS.firstRoundSeconds.max} suffix=" s" disabled={readOnly} onChange={v => set('firstRoundSeconds', v)} />
      </div>
      <div className="setting setting-row">
        <span className="setting-label">Other rounds</span>
        <Stepper label="Other rounds" value={settings.laterRoundSeconds} min={SETTING_LIMITS.laterRoundSeconds.min} max={SETTING_LIMITS.laterRoundSeconds.max} suffix=" s" disabled={readOnly} onChange={v => set('laterRoundSeconds', v)} />
      </div>
      {settings.speed === 'fast' && (
        <div className="setting setting-row">
          <span className="setting-label">Break between rounds</span>
          <Stepper label="Break between rounds" value={settings.roundGap} min={SETTING_LIMITS.roundGap.min} max={SETTING_LIMITS.roundGap.max} suffix=" s" disabled={readOnly} onChange={v => set('roundGap', v)} />
        </div>
      )}
    </>
  );

  return (
    <main className="room-lobby">
      <h1 className="sr-only">Rock Paper Scissors</h1>
      <div className="lobby-people">
        <RoomInvite
          roomCode={roomCode}
          path={`/room/${roomCode}`}
          message={`Come and play ${settings.mode === 'extended' ? 'Rock Paper Scissors Lizard Spock' : 'Rock Paper Scissors'}!`}
          memberIds={players.map(p => p.userId)}
        />
        <PlayerBowl
          players={players}
          capacity={MAX_PLAYERS}
          hostId={host?.userId}
          myUserId={myUserId}
          bubbles={bubbles}
          matchWins={matchWins}
          showFree
          onAddBot={isHost ? onAddBot : undefined}
          onRemoveBot={isHost ? onRemoveBot : undefined}
        />
      </div>

      <div className="lobby-setup">
        {compact ? (
          <>
            {mode}
            <SetupRow
              summary={`First to ${settings.winsRequired}, ${settings.speed === 'fast' ? 'fast' : 'relaxed'} pace`}
              rulesLabel="Rules"
              onOpen={() => setSheet('settings')}
              onRules={() => setSheet('rules')}
            />
          </>
        ) : (
          <section className="card lobby-section">
            <div className="section-head">
              <h2>Settings</h2>
              {readOnly
                ? <span className="faint">{host?.username ?? 'The host'} chooses</span>
                : <button className="text-btn" onClick={() => setSheet('rules')}>Rules</button>}
            </div>

            <div className="setting">
              <span className="setting-label">Hands</span>
              {mode}
            </div>

            {winsAndSpeed}

            <button className="disclosure" onClick={() => setSheet('times')}>
              <span className="disclosure-text">
                <b>Times</b>
                <span>
                  First round {settings.firstRoundSeconds} s, others {settings.laterRoundSeconds} s{settings.speed === 'fast' ? `, break ${settings.roundGap} s` : ''}
                </span>
              </span>
              <Icon name="next" />
            </button>
          </section>
        )}

        <p className="hearts-explainer">
          <Hearts left={3} size={18} />
          <span>Being late costs a heart. With none left, it costs the round.</span>
        </p>

        <div className="lobby-cta">
          {isHost ? (
            <button className="btn btn-primary btn-block btn-lg" onClick={onStart} disabled={!enoughPlayers}>
              {enoughPlayers ? 'Start the game' : 'Invite a friend or add a bot'}
            </button>
          ) : (
            <p className="waiting-host">
              <span className="dot-pulse" /> Waiting for {host?.username ?? 'the host'} to start the game
            </p>
          )}
        </div>
      </div>

      <Modal open={sheet === 'rules'} label="Rules" onBackdrop={() => setSheet(null)}>
        <h2 className="sheet-title">Rules</h2>
        <RulesList mode={settings.mode} />
        <button className="btn btn-secondary btn-block" onClick={() => setSheet(null)}>Close</button>
      </Modal>

      <Modal open={sheet === 'settings'} label="Settings" onBackdrop={() => setSheet(null)}>
        <h2 className="sheet-title">Settings</h2>
        {readOnly && <p className="sheet-sub">{host?.username ?? 'The host'} chooses the settings.</p>}
        {winsAndSpeed}
        {times}
        <button className="btn btn-primary btn-block" onClick={() => setSheet(null)}>Done</button>
      </Modal>

      <Modal open={sheet === 'times'} label="Times" onBackdrop={() => setSheet(null)}>
        <h2 className="sheet-title">Times</h2>
        <p className="sheet-sub">
          {settings.speed === 'fast'
            ? 'At a fast pace the next round starts by itself after the break.'
            : 'At a relaxed pace everyone confirms that they’re ready before the next round.'}
        </p>
        {times}
        <button className="btn btn-primary btn-block" onClick={() => setSheet(null)}>Done</button>
      </Modal>
    </main>
  );
}
