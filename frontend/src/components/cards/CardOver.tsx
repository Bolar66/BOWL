import Avatar from '../Avatar';
import ResultList, { type ResultRow } from '../ResultList';
import { playerIn, type CardRoomInfo } from './types';

export interface OverProps<Room> { room: Room; myId: number | undefined; isHost: boolean; onReplay: () => void; onLobby: () => void; onExit: () => void }

// The end of a card game, on top of the table where the hands are still open. A victory can be shared.
export default function CardOver({ room, myId, isHost, onReplay, onLobby, onExit, rows, text }: OverProps<CardRoomInfo> & { rows: ResultRow[]; text: string }) {
  const winners = rows.filter(row => row.place === 1).map(row => row.player);
  // The own name comes first
  const names = [...winners].sort((a, b) => Number(b.userId === myId) - Number(a.userId === myId)).map(p => (p.userId === myId ? 'You' : p.username));
  const title = winners.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} win` : names[0] === 'You' ? 'You win!' : `${names[0]} wins`;
  const others = room.players.length > 1;
  return (
    <div className="table-over lc-over">
      <div className="table-over-box">
        <div className="lc-winners">{winners.slice(0, 3).map(player => <Avatar key={player.userId} player={player} size={68} />)}</div>
        {/* A word joiner keeps a name like Robo-Ron on one line */}
        <h1>{title.replace(/-/g, '-\u2060')}</h1>
        <p>{text}</p>
        <ResultList rows={rows} myUserId={myId} />
        {!isHost ? (
          <p className="waiting-host"><span className="dot-pulse" /> Waiting for {playerIn(room, room.hostId).username} to deal again</p>
        ) : others ? (
          <button className="btn btn-primary btn-block btn-lg" onClick={onReplay}>Deal again</button>
        ) : (
          <p className="waiting-host"><span className="dot-pulse" /> The others have left the room</p>
        )}
        <div className="over-tools">
          {isHost && <button className="btn btn-ghost" onClick={onLobby}>Back to the lobby</button>}
          <button className="btn btn-ghost" onClick={onExit}>Leave</button>
        </div>
      </div>
    </div>
  );
}
