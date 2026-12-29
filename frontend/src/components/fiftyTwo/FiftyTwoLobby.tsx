import { FIFTY_TWO_PLAYERS, KIND_NAMES, mostSwaps, POINTS, TRICK_POINTS, type FiftyTwoSettings, type Round } from '../../../../shared/fiftyTwo';
import CardLobby, { type LobbyProps } from '../cards/CardLobby';
import type { FiftyTwoRoomInfo } from './types';

const ROUNDS: Round[] = [1, 2, 3];

// The points of every hand, for the lobby and the pause menu
export const PointsTable = () => (
  <ul className="ft-points">
    {KIND_NAMES.map((name, kind) => kind > 0 && <li key={name}><span>{name}</span><b>{POINTS[kind]}</b></li>)}
    <li><span>The last trick</span><b>{TRICK_POINTS}</b></li>
  </ul>
);

// The waiting room of 52. There is nothing to set: it tells what the hands are worth and how many cards may be changed.
export default function FiftyTwoLobby({ onRules, ...lobby }: LobbyProps<FiftyTwoRoomInfo, FiftyTwoSettings>) {
  const players = Math.max(FIFTY_TWO_PLAYERS.min, lobby.room.players.length);
  const most = ROUNDS.map(round => mostSwaps(players, round));
  return (
    <CardLobby {...lobby} title="52" path="/fifty-two" limits={FIFTY_TWO_PLAYERS}>
      <div className="section-head">
        <h2>First to 52 points</h2>
        <button className="text-btn" onClick={onRules}>How to play</button>
      </div>
      <PointsTable />
      <p className="ft-limits">With {players} players you may change {new Set(most).size === 1 ? `${most[0]} ${most[0] === 1 ? 'card' : 'cards'} before each round` : `${most.slice(0, 2).join(', ')} and ${most[2]} cards before the three rounds`}.</p>
    </CardLobby>
  );
}
