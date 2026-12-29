import { LAST_CARD_PLAYERS, LAST_CARD_TARGETS, type LastCardSettings } from '../../../../shared/lastCard';
import CardLobby, { type LobbyProps } from '../cards/CardLobby';
import type { LastCardRoomInfo } from './types';

const LENGTHS = ['One', 'to 200', 'to 500'];
const LENGTH_NAMES = ['Quick', 'Classic', 'Long'];

// The waiting room of Last Card: how long the game is, and the house rule
export default function LastCardLobby({ onSettings, onRules, ...lobby }: LobbyProps<LastCardRoomInfo, LastCardSettings>) {
  const { settings, hostId } = lobby.room;
  const isHost = hostId === lobby.myId;
  return (
    <CardLobby {...lobby} title="Last Card" path="/last-card" limits={LAST_CARD_PLAYERS}>
      <div className="section-head">
        <h2>Rounds</h2>
        <button className="text-btn" onClick={onRules}>How to play</button>
      </div>
      <div className="big-choices" role="radiogroup" aria-label="Rounds">
        {LAST_CARD_TARGETS.map((target, i) => (
          <button
            key={target} type="button" role="radio" aria-checked={settings.target === target} aria-label={target === 0 ? 'Quick, one round' : `${LENGTH_NAMES[i]}, rounds until somebody has ${target} points`}
            className={settings.target === target ? 'active' : ''} disabled={!isHost} onClick={() => onSettings({ target })}
          >
            <b>{LENGTHS[i]}</b><span>{LENGTH_NAMES[i]}</span>
          </button>
        ))}
      </div>
      <label className="lc-switch">
        <span><b>Stack the draw cards</b>Answer a +2 with a +2, and the next one takes them all</span>
        <input type="checkbox" role="switch" checked={settings.stacking} disabled={!isHost} onChange={e => onSettings({ stacking: e.target.checked })} />
      </label>
    </CardLobby>
  );
}
