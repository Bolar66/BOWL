import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SHUFFLEBOARD_PLAYERS, type ShuffleboardResult } from '../../../shared/shuffleboard';
import AudioSettingsSheet from '../components/AudioSettings';
import BowlArt from '../components/BowlArt';
import ChatSheet from '../components/ChatSheet';
import ConnectionNotice from '../components/ConnectionNotice';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PauseMenu from '../components/PauseMenu';
import PlayerBowl from '../components/PlayerBowl';
import RoomInvite from '../components/RoomInvite';
import RoomTools from '../components/RoomTools';
import TableOver from '../components/shuffleboard/TableOver';
import TableRules from '../components/shuffleboard/TableRules';
import TableSettings from '../components/shuffleboard/TableSettings';
import TableView from '../components/shuffleboard/TableView';
import { teamOf } from '../components/shuffleboard/types';
import { prepareSounds, setMusic } from '../constants/music';
import { setMusicMuffled } from '../constants/audioEngine';
import { useAuth } from '../context/AuthContext';
import { useGoOn } from '../hooks/useGoOn';
import { usePageTitle } from '../hooks/usePageTitle';
import { useRoomChat } from '../hooks/useRoomChat';
import { useShuffleboardRoom } from '../hooks/useShuffleboardRoom';
import { useWakeLock } from '../hooks/useWakeLock';
import { rememberTable } from '../offline/ready';
import { OFFLINE_ROOM } from '../offline/table';
import './Lobby.css';
import './Room.css';
import './Flags.css';
import './Shuffleboard.css';

const TITLE = 'Shuffleboard';

// A shuffleboard room: the lobby, the table, the pause and the results (against Otto and with a friend)
export default function ShuffleboardRoom() {
  const { roomCode } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { socket, view, history, rejected, connected, subscribe, throwWeight } = useShuffleboardRoom(roomCode);
  const chat = useRoomChat(socket, user?.id);
  const { setHistory } = chat;
  const [audioOpen, setAudioOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  // The game whose end the table has celebrated. Its results are shown.
  const [celebrated, setCelebrated] = useState<ShuffleboardResult | null>(null);
  usePageTitle(TITLE);

  useEffect(() => { if (history) setHistory(history); }, [history, setHistory]);

  const room = view?.room;
  const over = view?.over ?? null;
  const paused = !!room?.paused;
  const canGoOn = useGoOn(room?.paused ?? null);
  const solo = !!room?.solo;
  const isHost = !!room && room.hostId === user?.id;
  const playing = !!room && room.phase !== 'lobby';
  const running = room?.phase === 'playing';
  useWakeLock(running);

  useEffect(() => { prepareSounds({ music: false }); rememberTable(); }, []);
  useEffect(() => { setMusic(playing ? null : 'menu'); }, [playing]);
  useEffect(() => {
    setMusicMuffled(paused);
    return () => setMusicMuffled(false);
  }, [paused]);

  const memberIds = useMemo(() => room?.players.map(p => p.userId) ?? [], [room?.players]);
  const leave = () => navigate('/shuffleboard');

  if (rejected || broken) {
    return (
      <div className="room-page">
        <main className="room-center">
          <div className="card rejected">
            <BowlArt pieces="shuffleboard" />
            <h1>{broken ? 'The table can’t be shown' : `Can’t join room ${roomCode}`}</h1>
            <p className="muted">{broken ? 'This game needs 3D graphics, and this browser didn’t get them. Close other tabs and open the game again, or try another browser.' : rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Back to {TITLE}</button>
          </div>
        </main>
      </div>
    );
  }

  const hostName = room?.players.find(p => p.userId === room.hostId)?.username ?? 'the host';
  const everybodyHere = solo || (room?.players.filter(p => p.connected).length ?? 0) >= SHUFFLEBOARD_PLAYERS;
  const iAmReady = !!room?.paused && !!user && room.paused.ready.includes(user.id);
  const tools = <RoomTools onOpenChat={solo ? undefined : chat.open} unread={chat.unread} onOpenAudio={() => setAudioOpen(true)} />;
  const start = () => socket?.emit('sb:start', {});
  const actions = {
    thrown: throwWeight,
    shown: (index: number) => { socket?.emit('sb:shown', { index }); },
    aimed: (x: number, y: number) => { if (!solo) socket?.volatile.emit('sb:aim', { x, y }); },
    finished: setCelebrated,
    failed: () => setBroken(true),
    pause: () => { socket?.emit('sb:pause'); },
  };

  return (
    <div className={`room-page table-room ${playing ? 'playing' : ''}`}>
      {view && user && (
        <TableView
          view={view} myId={user.id} playing={playing} connected={connected} subscribe={subscribe} actions={actions} tools={tools} bubbles={chat.bubbles}
          over={over && celebrated === over && (
            <TableOver over={over} room={view.room} me={teamOf(view.room, user.id)} isHost={isHost} hostName={hostName} friendHere={everybodyHere} saved={room?.roomCode !== OFFLINE_ROOM} onReplay={start} onSettings={() => socket?.emit('sb:toLobby')} onExit={leave} />
          )}
        />
      )}

      {!playing && (
        <header className="room-topbar">
          <button className="icon-btn" onClick={leave} aria-label="Leave" title="Leave"><Icon name="back" size={22} /></button>
          <div className="room-topbar-center"><span className="topbar-round">{TITLE}</span></div>
          {tools}
        </header>
      )}

      <ConnectionNotice connected={connected} stopped={room?.paused?.byRestart} />
      {chat.notice && <div className="alert alert-danger room-alert" role="alert">{chat.notice}</div>}

      {!room ? (
        <p className="muted center-text">Connecting…</p>
      ) : !playing && (
        <main className={`room-lobby ${solo ? 'solo-lobby' : ''}`}>
          {solo ? (
            <div className="solo-intro">
              <BowlArt pieces="shuffleboard" />
              <h1 className="page-title">Play solo</h1>
              <p className="muted">Slide your weights as near the far end as you dare. Otto has the blue ones.</p>
            </div>
          ) : (
            <div className="lobby-people">
              <h1 className="sr-only">{TITLE}</h1>
              <RoomInvite roomCode={room.roomCode} path={`/shuffleboard/${room.roomCode}`} message={`Come and play ${TITLE}!`} memberIds={memberIds} />
              <PlayerBowl players={room.players.map(p => ({ ...p, away: !p.connected }))} capacity={SHUFFLEBOARD_PLAYERS} hostId={room.hostId} myUserId={user?.id} bubbles={chat.bubbles} showFree />
            </div>
          )}
          <div className="lobby-setup">
            <TableSettings settings={room.settings} solo={solo} editable={isHost} hostName={hostName} onChange={settings => socket?.emit('sb:settings', { settings })} onRules={() => setRulesOpen(true)} />
            <div className="lobby-cta">
              {!isHost ? (
                <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start the game</p>
              ) : everybodyHere ? (
                <button className="btn btn-primary btn-block btn-lg" onClick={start}>Start the game</button>
              ) : (
                <p className="waiting-host"><span className="dot-pulse" /> Waiting for a friend to join</p>
              )}
            </div>
          </div>
        </main>
      )}

      <PauseMenu
        visible={paused && !room?.paused?.byRestart && !audioOpen && !chat.isOpen}
        iAmReady={iAmReady}
        waitingFor={room?.paused ? room.players.filter(p => p.connected && !room.paused!.ready.includes(p.userId)).map(p => (p.userId === user?.id ? 'you' : p.username)) : []}
        pausedByName={solo ? null : room?.paused?.byName ?? null}
        pausedByMe={!solo && room?.paused?.byName === user?.username}
        rules={<TableRules solo={solo} />}
        showChat={!solo}
        resumeNote={solo ? 'The weights stay where they are.' : 'The weights stay where they are, and the clock has stopped.'}
        exitText={solo ? 'The game ends, and the result is not saved.' : 'Otto plays your weights to the end. You can come back with the same room code.'}
        onToggleReady={() => socket?.emit('sb:ready', { ready: !iAmReady })}
        onGoOn={canGoOn ? () => socket?.emit('sb:goOn') : undefined}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />

      <Modal open={rulesOpen} label="How to play" onBackdrop={() => setRulesOpen(false)}>
        <h2 className="sheet-title">How to play</h2>
        <TableRules solo={solo} />
        <button className="btn btn-primary btn-block" onClick={() => setRulesOpen(false)}>Got it</button>
      </Modal>
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={message => socket?.emit('chat:send', message)} onClose={chat.close} />
    </div>
  );
}
