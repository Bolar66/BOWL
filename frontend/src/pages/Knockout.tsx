import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AudioSettingsSheet from '../components/AudioSettings';
import BowlArt from '../components/BowlArt';
import ChatSheet from '../components/ChatSheet';
import Confetti from '../components/Confetti';
import ConnectionNotice from '../components/ConnectionNotice';
import Icon from '../components/Icon';
import PauseMenu from '../components/PauseMenu';
import RoomTools from '../components/RoomTools';
import Bracket, { BracketInWords } from '../components/knockout/Bracket';
import CupDock from '../components/knockout/CupDock';
import CupLobby, { CupRules } from '../components/knockout/CupLobby';
import CupMatch, { Stands } from '../components/knockout/CupMatch';
import { playerIn } from '../components/knockout/types';
import { cupProclamation, cupStatus, guessWords, stageOfMatch } from '../components/knockout/words';
import { prepareSounds, setMusic } from '../constants/music';
import { setMusicMuffled } from '../constants/audioEngine';
import { sfx } from '../constants/sound';
import { useLanded } from '../constants/reveal';
import { useAuth } from '../context/AuthContext';
import { useGoOn } from '../hooks/useGoOn';
import { useKnockoutRoom } from '../hooks/useKnockoutRoom';
import { usePageTitle } from '../hooks/usePageTitle';
import { useRoomChat } from '../hooks/useRoomChat';
import { useSecondsLeft } from '../hooks/useSecondsLeft';
import { useWakeLock } from '../hooks/useWakeLock';
import './Lobby.css';
import './Room.css';
import './Knockout.css';

// A knockout cup of rock-paper-scissors: the lobby, the bracket, the match that is played now, and the winner. Two play at a
// time, and the others watch and guess.
export default function Knockout() {
  const roomCode = (useParams().roomCode ?? '').toUpperCase();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { socket, room, history, rejected, connected, sendPick, sendGuess } = useKnockoutRoom(roomCode);
  const chat = useRoomChat(socket, user?.id);
  const { setHistory } = chat;
  const [audioOpen, setAudioOpen] = useState(false);
  usePageTitle('Knockout');

  useEffect(() => { if (history) setHistory(history); }, [history, setHistory]);

  const phase = room?.phase ?? 'lobby';
  const running = phase !== 'lobby' && phase !== 'over';
  const paused = !!room?.paused;
  const canGoOn = useGoOn(room?.paused ?? null);
  const left = useSecondsLeft(room?.endsAt ?? null);
  const landed = useLanded(phase === 'shown');
  useWakeLock(running);

  useEffect(() => { prepareSounds({ music: true }); }, []);
  useEffect(() => { setMusic(running ? 'game' : 'menu'); }, [running]);
  useEffect(() => {
    setMusicMuffled(paused);
    return () => setMusicMuffled(false);
  }, [paused]);
  // Ticking in the last seconds
  const ticking = phase === 'pick' && left !== null && left >= 1 && left <= 3 ? left : null;
  useEffect(() => { if (ticking !== null) sfx.tick(ticking === 1); }, [ticking]);

  const myId = user?.id ?? 0;
  const proclamation = useMemo(() => (room && landed ? cupProclamation(room, myId) : null), [room, landed, myId]);
  const leave = () => navigate('/rps');

  if (rejected) {
    return (
      <div className="room-page">
        <main className="room-center">
          <div className="card rejected">
            <BowlArt pieces="kpsl" />
            <h1>Can’t join room {roomCode}</h1>
            <p className="muted">{rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Back to the menu</button>
          </div>
        </main>
      </div>
    );
  }

  const isHost = room?.hostId === myId;
  const iAmReady = !!room?.paused?.ready.includes(myId);
  const start = () => socket?.emit('ko:start', {});
  const match = room?.cup.match ?? null;
  const champion = phase === 'over' ? room!.cup.bracket[1]! : null;
  const status = room && cupStatus(room, myId, left);
  const best = room && phase === 'over' ? guessWords(room, myId) : null;
  // The match is on the table; before and after it the bracket is shown
  const onTable = phase === 'pick' || phase === 'shown';

  return (
    <div className={`room-page ko-room ${phase === 'lobby' ? 'in-lobby' : 'in-game'}`}>
      <header className="room-topbar">
        <button className="icon-btn" onClick={running ? () => socket?.emit('ko:pause') : leave} aria-label={running ? 'Pause for everyone' : 'Leave the room'} title={running ? 'Pause for everyone' : 'Leave the room'}>
          <Icon name={running ? 'pause' : 'back'} size={22} />
        </button>
        <div className="room-topbar-center">
          <span className="topbar-round">{running && match !== null ? stageOfMatch(match) : 'Knockout'}</span>
          {room && running && <span className="topbar-sub">{onTable ? `Round ${room.cup.round || 1}, first to ${room.settings.wins}` : `First to ${room.settings.wins} goes through`}</span>}
        </div>
        <RoomTools onOpenChat={chat.open} unread={chat.unread} onOpenAudio={() => setAudioOpen(true)} />
      </header>

      <ConnectionNotice connected={connected} stopped={room?.paused?.byRestart} />
      {chat.notice && <div className="alert alert-danger room-alert" role="alert">{chat.notice}</div>}

      {!room ? <p className="muted center-text">Connecting…</p> : phase === 'lobby' ? (
        <CupLobby
          room={room} myId={user?.id} bubbles={chat.bubbles} onStart={start}
          onSettings={settings => socket?.emit('ko:settings', { settings })}
          onAddBot={() => socket?.emit('ko:addBot')} onRemoveBot={userId => socket?.emit('ko:removeBot', { userId })}
        />
      ) : (
        <main className={`game ko-game ${phase === 'over' ? 'over' : ''}`}>
          <h1 className="sr-only">Knockout</h1>
          {onTable
            ? <CupMatch room={room} myId={myId} left={left} bubbles={chat.bubbles} />
            : <><Bracket key={phase === 'draw' ? 'draw' : `after-${match}`} room={room} myId={user?.id} rolling={phase === 'break' || phase === 'over'} /><BracketInWords room={room} myId={user?.id} /></>}

          {phase === 'over' ? (
            <div className="ko-over">
              <h2>{champion === myId ? 'You won the cup!' : `${playerIn(room, champion!).username} won the cup`}</h2>
              {best && <p>{best}</p>}
              {isHost ? <button className="btn btn-primary btn-block btn-lg" onClick={start}>Play again</button>
                : <p className="waiting-host"><span className="dot-pulse" /> Waiting for {playerIn(room, room.hostId).username} to start a new cup</p>}
              <div className="over-tools">
                {isHost && <button className="btn btn-ghost" onClick={() => socket?.emit('ko:toLobby')}>Back to the lobby</button>}
                <button className="btn btn-ghost" onClick={leave}>Leave the room</button>
              </div>
            </div>
          ) : (
            <>
              {match !== null && <Stands room={room} myId={myId} bubbles={chat.bubbles} />}
              <div className={`status-line ${status!.kind}`} aria-live="polite">{phase === 'shown' && !landed ? ' ' : status!.text ?? ' '}</div>
              <CupDock room={room} myId={myId} left={left} proclamation={proclamation} onPick={sendPick} onGuess={sendGuess} onCheer={emote => socket?.emit('chat:send', { emote })} />
            </>
          )}
        </main>
      )}
      {champion === myId && <Confetti />}

      <PauseMenu
        visible={paused && !room?.paused?.byRestart && !audioOpen && !chat.isOpen}
        iAmReady={iAmReady}
        waitingFor={room?.paused ? room.players.filter(p => !p.isBot && p.connected && !room.paused!.ready.includes(p.userId)).map(p => (p.userId === myId ? 'you' : p.username)) : []}
        pausedByName={room?.paused?.byName ?? null}
        pausedByMe={room?.paused?.byName === user?.username}
        rules={room && <CupRules settings={room.settings} />}
        resumeNote="The clock goes on from where it stopped."
        exitText="If your match starts while you’re away, you’re out of the cup. You can come back with the same room code."
        onToggleReady={() => socket?.emit('ko:ready', { ready: !iAmReady })}
        onGoOn={canGoOn ? () => socket?.emit('ko:goOn') : undefined}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={message => socket?.emit('chat:send', message)} onClose={chat.close} />
    </div>
  );
}
