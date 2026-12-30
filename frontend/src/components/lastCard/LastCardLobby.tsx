import { LAST_CARD_PLAYERS, LAST_CARD_TARGETS, type HouseRules, type LastCardSettings } from '../../../../shared/lastCard';
import CardLobby, { type LobbyProps } from '../cards/CardLobby';
import type { LastCardRoomInfo } from './types';

const LENGTHS = ['One', 'to 200', 'to 500'];
const LENGTH_NAMES = ['Quick', 'Classic', 'Long'];

const HOUSE_RULES: { rule: keyof HouseRules; name: string; text: string }[] = [
  { rule: 'stacking', name: 'Stack the draw cards', text: 'Answer a +2 with a +2, and the next one takes them all' },
  { rule: 'together', name: 'Throw several at once', text: 'All your cards with the same number or sign' },
  { rule: 'untilFits', name: 'Draw until one fits', text: 'And not only one card, when nothing fits' },
];

// The waiting room of Last Card: how long the game is, and the rules of the house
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
      {HOUSE_RULES.map(({ rule, name, text }) => (
        <label key={rule} className="lc-switch">
          <span><b>{name}</b>{text}</span>
          <input type="checkbox" role="switch" checked={!!settings[rule]} disabled={!isHost} onChange={e => onSettings({ [rule]: e.target.checked })} />
        </label>
      ))}
    </CardLobby>
  );
}
