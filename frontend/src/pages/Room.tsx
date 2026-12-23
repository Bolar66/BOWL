import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../hooks/useSocket';
import { useKpslRoom, type GameOverReason } from '../hooks/useKpslRoom';
import { useWakeLock } from '../hooks/useWakeLock';
import { useInviteOnArrival } from '../hooks/useInviteOnArrival';
import { usePageTitle } from '../hooks/usePageTitle';
import KpslTopbar from '../components/KpslTopbar';
import KpslGameView from '../components/KpslGameView';
import GameOverModal from '../components/GameOverModal';
import ReadyCheckModal from '../components/ReadyCheckModal';
import PauseMenu from '../components/PauseMenu';
import RoomLobby from '../components/RoomLobby';
import SmokeEffect from '../components/SmokeEffect';
import BowlArt from '../components/BowlArt';
import AudioSettingsSheet from '../components/AudioSettings';
import ChatSheet from '../components/ChatSheet';
import './Room.css';

const GAME_OVER_REASON_TEXT: Record<GameOverReason, string> = {
  forfeit: 'The other players left the game',
  inactive: 'Nobody picked a hand, and there were no hearts left',
};

// The room of rock-paper-scissors: puts the parts of the view together. The state of the game and the
// messages are in the hook useKpslRoom.
export default function Room() {
  // The route /room/:roomCode guarantees the code; the empty string is only for the types. A link may be typed in lower case.
  const roomCode = (useParams().roomCode ?? '').toUpperCase();
  const { token, user, logout } = useAuth();
  const { socket, connected } = useSocket(token);
  const navigate = useNavigate();
  const location = useLocation();
  // An expired or invalid login: the user is logged out, which leads to the login page
  const room = useKpslRoom({ socket, roomCode, user, onAuthRejected: logout });
  useWakeLock(room.inGame);
  const { players, mode, winsRequired, chat, amInRoom } = room;
  const [audioOpen, setAudioOpen] = useState(false);
  usePageTitle('Rock Paper Scissors');

  useInviteOnArrival(roomCode, amInRoom);

  // "Play against a bot" in the menu: the bot is added once, when the room is ready
  const { addBot: wantsBot } = (location.state ?? {}) as { addBot?: boolean };
  const botAdded = useRef(false);
  const { isHost, addBot } = room;
  useEffect(() => {
    if (!wantsBot || !isHost || botAdded.current) return;
    botAdded.current = true;
    navigate(location.pathname, { replace: true, state: null });
    addBot();
  }, [wantsBot, isHost, addBot, navigate, location.pathname]);

  function exit() {
    room.leave();
    navigate('/rps');
  }

  if (room.joinRejected) {
    return (
      <div className="room-page">
        <div className="room-center">
          <div className="card rejected">
            <BowlArt pieces="kpsl" />
            <h1>Can’t join room {roomCode}</h1>
            <p className="muted">{room.joinRejected}</p>
            <button className="btn btn-primary btn-block" onClick={() => navigate('/rps')}>Back to the menu</button>
          </div>
        </div>
      </div>
    );
  }

  const isManualPause = room.readyCheckActive && room.readyReason === 'manual-pause';

  return (
    <div className={`room-page ${room.inGame ? 'in-game' : 'in-lobby'}`}>
      <KpslTopbar room={room} onExit={exit} onOpenAudio={() => setAudioOpen(true)} />

      {!connected && <div className="conn-banner" role="status">Connection lost. Reconnecting…</div>}
      {room.error && <div className="alert alert-danger room-alert" role="alert">{room.error}</div>}

      {!room.inGame && roomCode && (
        <RoomLobby
          roomCode={roomCode}
          players={players}
          matchWins={room.matchWins}
          bubbles={chat.bubbles}
          myUserId={user?.id}
          isHost={room.isHost}
          settings={room.settings}
          onChange={room.changeSettings}
          onStart={room.startGame}
          onAddBot={room.addBot}
          onRemoveBot={room.removeBot}
        />
      )}

      {room.inGame && <KpslGameView room={room} myUserId={user?.id} />}

      <ReadyCheckModal
        // A game against bots starts at once: everyone is ready already when the check comes
        visible={room.readyCheckActive && !isManualPause && room.readyNames.length < room.readyTotal}
        reason={room.readyReason}
        readyNames={room.readyNames}
        players={players}
        myUsername={room.myName}
        mode={mode}
        winsRequired={winsRequired}
        decider={room.nextDecider}
        onReady={room.submitReady}
        onGoOn={room.canGoOn ? room.goOnWithout : undefined}
        onExit={exit}
      />

      <PauseMenu
        // While the sound settings are open, the pause menu is hidden, so that the controls are on top
        visible={isManualPause && !audioOpen && !chat.isOpen}
        iAmReady={room.iAmReady}
        waitingFor={players.filter(p => !room.readyNames.includes(p.username)).map(p => (p.userId === user?.id ? 'you' : p.username))}
        pausedByName={room.pausedByName}
        pausedByMe={room.pausedByName !== null && room.pausedByName === room.myName}
        mode={mode}
        onToggleReady={room.toggleReady}
        onGoOn={room.canGoOn ? room.goOnWithout : undefined}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={exit}
      />

      <GameOverModal
        open={room.gameOver && !room.readyCheckActive}
        winner={room.gameOverWinner}
        subtitle={room.gameOverReason ? GAME_OVER_REASON_TEXT[room.gameOverReason] : null}
        standings={room.standings.map((w, i) => {
          const here = players.find(p => p.username === w.username);
          return {
            player: here ?? room.seenPlayers[w.username] ?? { userId: -100 - i, username: w.username },
            wins: w.wins,
            // A bot may have the place of a player who left. The bots of the room itself have a negative number.
            left: w.username !== room.myName && (!here || (here.isBot ? here.userId > 0 : !here.isConnected)),
          };
        })}
        myUserId={user?.id}
        myUsername={room.myName}
        matchWins={room.matchWins}
        hostName={room.hostName}
        isHost={room.isHost}
        alone={players.length < 2}
        onReplay={room.replay}
        onBackToLobby={room.backToLobby}
        onExit={exit}
        onSecret={room.lightSecret}
        secretActive={room.smokeActive}
      />
      {room.smokeActive && <SmokeEffect />}
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet
        open={chat.isOpen}
        messages={chat.messages}
        myUserId={user?.id}
        onSend={room.sendChat}
        onClose={chat.close}
      />
    </div>
  );
}
