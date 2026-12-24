import { other, type ShuffleboardResult, type Team } from '../../../../shared/shuffleboard';
import Avatar from '../Avatar';
import { playerOf, type TableRoomInfo } from './types';

// The end of the game, on top of the table where the winner is still celebrated
export default function TableOver({ over, room, me, isHost, hostName, friendHere, saved, onReplay, onSettings, onExit }: {
  over: ShuffleboardResult; room: TableRoomInfo; me: Team; isHost: boolean; hostName: string;
  // A new game needs the friend
  friendHere: boolean;
  // Only the server can save a game
  saved: boolean;
  onReplay: () => void; onSettings: () => void; onExit: () => void;
}) {
  const won = over.winner === me;
  const winner = playerOf(room, over.winner);
  const mine = over.tally[me];
  return (
    <div className="table-over">
      <div className="table-over-box">
        <Avatar player={winner} size={76} />
        <h1>{won ? 'You win!' : `${winner.username} wins`}</h1>
        <p>{over.score[over.winner]}–{over.score[other(over.winner)]} in {over.rounds} {over.rounds === 1 ? 'round' : 'rounds'}</p>
        <dl>
          <div><dt>Your best round</dt><dd>{mine.best}</dd></div>
          <div><dt>You knocked off</dt><dd>{mine.knocked}</dd></div>
          <div><dt>Your {mine.hangers === 1 ? 'hanger' : 'hangers'}</dt><dd>{mine.hangers}</dd></div>
        </dl>
        {!saved && <p className="faint">You played without a connection, so this game is not saved.</p>}
        {!isHost ? (
          <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start a new game</p>
        ) : friendHere ? (
          <button className="btn btn-primary btn-block btn-lg" onClick={onReplay}>Play again</button>
        ) : (
          <p className="waiting-host"><span className="dot-pulse" /> Your friend has left the room</p>
        )}
        <div className="over-tools">
          {isHost && <button className="btn btn-ghost" onClick={onSettings}>{friendHere ? 'Settings' : 'Back to the lobby'}</button>}
          <button className="btn btn-ghost" onClick={onExit}>Leave</button>
        </div>
      </div>
    </div>
  );
}
