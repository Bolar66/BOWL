import { HANDS_PER_LEVEL, HOLDEM_PLAYERS, STACK, TABLE_HANDS, type HoldemSettings } from '../../../../shared/holdem';
import CardLobby, { type LobbyProps } from '../cards/CardLobby';
import { HintSwitch } from './Choices';
import type { HoldemRoomInfo } from './types';
import { chips } from './words';

const GAMES = [{ game: 'tournament', name: 'Tournament', about: 'Until one has it all' }, { game: 'table', name: 'Table game', about: '10, 20 or 30 hands' }] as const;
const AS_WORDS: Record<number, string> = { 5: 'five' };

// The waiting room of Texas hold'em: which game is played, and the player's own choice about the hints
export default function HoldemLobby({ onSettings, onRules, ...lobby }: LobbyProps<HoldemRoomInfo, HoldemSettings>) {
  const { settings, hostId } = lobby.room;
  const isHost = hostId === lobby.myId;
  return (
    <CardLobby {...lobby} title="Texas Hold’em" path="/holdem" limits={HOLDEM_PLAYERS} own={<HintSwitch />}>
      <div className="section-head">
        <h2>Game</h2>
        <button className="text-btn" onClick={onRules}>How to play</button>
      </div>
      <div className="big-choices he-games" role="radiogroup" aria-label="Game">
        {GAMES.map(({ game, name, about }) => (
          <button key={game} type="button" role="radio" aria-checked={settings.game === game} className={settings.game === game ? 'active' : ''} disabled={!isHost} onClick={() => onSettings({ game })}>
            <b>{name}</b><span>{about}</span>
          </button>
        ))}
      </div>
      {settings.game === 'table' ? (
        <div className="seg he-hands" role="radiogroup" aria-label="Hands">
          {TABLE_HANDS.map(hands => (
            <button key={hands} type="button" role="radio" aria-checked={settings.hands === hands} className={settings.hands === hands ? 'active' : ''} disabled={!isHost} onClick={() => onSettings({ hands })}>{hands} hands</button>
          ))}
        </div>
      ) : null}
      <p className="he-about">
        {settings.game === 'tournament'
          ? `Everybody starts with ${chips(STACK)} chips. The blinds begin at 10/20 and rise every ${AS_WORDS[HANDS_PER_LEVEL] ?? HANDS_PER_LEVEL} hands.`
          : `${chips(STACK)} chips each, blinds stay at 10/20. If you lose them all, you get new ones, which are taken off your result.`}
      </p>
    </CardLobby>
  );
}
