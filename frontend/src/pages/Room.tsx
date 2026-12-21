import { useEffect, useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { inviteFriend } from '../api/friends';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../hooks/useSocket';
import { useKpslRoom, type GameOverReason } from '../hooks/useKpslRoom';
import KpslTopbar from '../components/KpslTopbar';
import KpslGameView from '../components/KpslGameView';
import GameOverModal from '../components/GameOverModal';
import ReadyCheckModal from '../components/ReadyCheckModal';
import PauseMenu from '../components/PauseMenu';
import RoomLobby from '../components/RoomLobby';
import SmokeEffect from '../components/SmokeEffect';
import AudioSettingsSheet from '../components/AudioSettings';
import ChatSheet from '../components/ChatSheet';
import { MODE_LABEL } from '../constants/symbols';
import './Room.css';

const GAME_OVER_REASON_TEXT: Record<GameOverReason, string> = {
  forfeit: 'Muut pelaajat poistuivat pelistä',
  inactive: 'Kukaan ei valinnut kättä, eikä sydämiä ollut enää jäljellä',
};

// The room of rock-paper-scissors: puts the parts of the view together. The state of the game and the
// messages are in the hook useKpslRoom.
export default function Room() {
  // The route /room/:roomCode guarantees the code; the empty string is only for the types
  const { roomCode = '' } = useParams();
  const { token, user, logout } = useAuth();
  const { socket, connected } = useSocket(token);
  const navigate = useNavigate();
  const location = useLocation();
  // An expired or invalid login: the user is logged out, which leads to the login page
  const room = useKpslRoom({ socket, roomCode, user, onAuthRejected: logout });
  const { players, mode, winsRequired, chat, amInRoom } = room;
  const [audioOpen, setAudioOpen] = useState(false);

  // "Kutsu peliin" in the friend list creates a room and passes the friend to invite here. The invite is sent
  // only when you are in the room yourself (the server checks it). The state is cleared at once, so that the
  // invite is not sent again e.g. on a page reload.
  const inviteFriendId = (location.state as { inviteFriendId?: number } | null)?.inviteFriendId;
  useEffect(() => {
    if (!inviteFriendId || !amInRoom || !token || !roomCode) return;
    navigate(location.pathname, { replace: true, state: null });
    inviteFriend(token, inviteFriendId, roomCode).catch(err => console.warn('The invite failed', err));
  }, [inviteFriendId, amInRoom, token, roomCode, navigate, location.pathname]);

  function exit() {
    room.leave();
    navigate('/kpsl');
  }

  if (room.joinRejected) {
    return (
      <div className="room-page">
        <div className="room-center">
          <div className="card rejected">
            <div className="rejected-icon" aria-hidden="true">🚪</div>
            <h1>Huoneeseen {roomCode} ei pääse</h1>
            <p className="muted">{room.joinRejected}</p>
            <button className="btn btn-primary btn-block" onClick={() => navigate('/kpsl')}>Takaisin etusivulle</button>
          </div>
        </div>
      </div>
    );
  }

  const isManualPause = room.readyCheckActive && room.readyReason === 'manual-pause';

  return (
    <div className={`room-page ${room.inGame ? 'in-game' : 'in-lobby'}`}>
      <KpslTopbar room={room} onExit={exit} onOpenAudio={() => setAudioOpen(true)} />

      {!connected && <div className="conn-banner">Yhteys katkesi — yhdistetään uudelleen…</div>}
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
        visible={room.readyCheckActive && !isManualPause}
        reason={room.readyReason}
        pausedByName={room.pausedByName}
        readyNames={room.readyNames}
        players={players}
        myUsername={room.myName}
        mode={mode}
        winsRequired={winsRequired}
        onReady={room.submitReady}
      />

      <PauseMenu
        // While the sound settings are open, the pause menu is hidden, so that the controls are on top
        visible={isManualPause && !audioOpen && !chat.isOpen}
        iAmReady={room.iAmReady}
        readyCount={room.readyNames.length}
        readyTotal={room.readyTotal}
        pausedByName={room.pausedByName}
        mode={mode}
        onToggleReady={room.toggleReady}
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
        modeLabel={MODE_LABEL[mode]}
        winsRequired={winsRequired}
        standings={room.standings.map((w, i) => ({
          userId: players.find(p => p.username === w.username)?.userId ?? -100 - i,
          username: w.username,
          wins: w.wins,
        }))}
        myUsername={room.myName}
        matchWins={room.matchWins}
        hostName={room.hostName}
        isHost={room.isHost}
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
