import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { TRIVIA_MAX_PLAYERS, questionsIn, type Topic, type TriviaSettings } from '../../../shared/trivia';
import AudioSettingsSheet from '../components/AudioSettings';
import BowlArt from '../components/BowlArt';
import ChatSheet from '../components/ChatSheet';
import ConnectionNotice from '../components/ConnectionNotice';
import Icon from '../components/Icon';
import PauseMenu from '../components/PauseMenu';
import PlayerBowl from '../components/PlayerBowl';
import RoomInvite from '../components/RoomInvite';
import RoomTools from '../components/RoomTools';
import OnAir from '../components/trivia/OnAir';
import TriviaGuide from '../components/trivia/TriviaGuide';
import TriviaOverView from '../components/trivia/TriviaOverView';
import TriviaRules from '../components/trivia/TriviaRules';
import TriviaSettingsPanel from '../components/trivia/TriviaSettingsPanel';
import TriviaStage, { type Desk } from '../components/trivia/TriviaStage';
import { setMusicMuffled } from '../constants/audioEngine';
import { setMusic } from '../constants/music';
import { SHOW_NAME } from '../constants/trivia';
import { hasSeenTriviaGuide, markTriviaGuideSeen } from '../constants/triviaGuide';
import { useAuth } from '../context/AuthContext';
import { useGoOn } from '../hooks/useGoOn';
import { usePageTitle } from '../hooks/usePageTitle';
import { useRoomChat } from '../hooks/useRoomChat';
import { useTriviaRoom } from '../hooks/useTriviaRoom';
import { useWakeLock } from '../hooks/useWakeLock';
import './Lobby.css';
import './Room.css';
import './Flags.css';
import './Trivia.css';

// The winner is celebrated in the studio before the results are opened
const FINALE_MS = 9000;

// The room of the trivia show: lobby, the show in the studio, pause and results (solo and with friends)
export default function TriviaRoom() {
  const { roomCode } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { socket, view, history, rejected, connected, subscribe, answer } = useTriviaRoom(roomCode);
  const chat = useRoomChat(socket, user?.id);
  const { setHistory } = chat;
  const [audioOpen, setAudioOpen] = useState(false);
  // The guide opens by itself in the first lobby, and closes if the game starts meanwhile
  const [guideOpen, setGuideOpen] = useState(() => !hasSeenTriviaGuide());
  const [flat, setFlat] = useState(false);
  const [desk, setDesk] = useState<Desk>({ open: false, covered: 0, left: 0 });
  const catchRef = useRef<((topic: Topic) => void) | null>(null);
  usePageTitle(SHOW_NAME);

  useEffect(() => { if (history) setHistory(history); }, [history, setHistory]);

  const room = view?.room;
  const phase = view?.phase;
  const over = view?.over ?? null;
  const paused = !!room?.paused;
  const canGoOn = useGoOn(room?.paused ?? null);
  const solo = !!room?.solo;
  const ten = room?.settings.game === 'ten';
  const isHost = !!room && room.hostId === user?.id;

  // The results come after the finale. Whoever joins later sees them at once.
  const [finale, setFinale] = useState<{ over: typeof over; seen: boolean }>({ over: null, seen: false });
  const [playing, setPlaying] = useState(false);
  const running = !!phase && phase !== 'lobby' && phase !== 'over';
  if (running && !playing) setPlaying(true);
  if (phase === 'lobby' && playing) setPlaying(false);
  if (over && finale.over !== over) setFinale({ over, seen: !playing });
  useEffect(() => {
    if (!finale.over || finale.seen) return;
    const timer = setTimeout(() => { setFinale(f => ({ ...f, seen: true })); setPlaying(false); }, FINALE_MS);
    return () => clearTimeout(timer);
  }, [finale]);
  const onAir = running || (phase === 'over' && !finale.seen);
  useWakeLock(onAir);

  // The show has its own music
  useEffect(() => { setMusic(onAir ? null : 'menu'); }, [onAir]);
  useEffect(() => {
    setMusicMuffled(paused);
    return () => setMusicMuffled(false);
  }, [paused]);

  const changeDesk = useCallback((next: Desk) => setDesk(old => (old.open === next.open && old.covered === next.covered && old.left === next.left ? old : next)), []);
  const memberIds = useMemo(() => room?.players.map(p => p.userId) ?? [], [room?.players]);
  const leave = () => navigate('/trivia');

  if (rejected) {
    return (
      <div className="room-page">
        <main className="room-center">
          <div className="card rejected">
            <BowlArt pieces="trivia" />
            <h1>Can’t join room {roomCode}</h1>
            <p className="muted">{rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Back to {SHOW_NAME}</button>
          </div>
        </main>
      </div>
    );
  }

  const hostName = room?.players.find(p => p.userId === room.hostId)?.username ?? 'the host';
  const present = room?.players.filter(p => p.connected).length ?? 0;
  const iAmReady = !!room?.paused && !!user && room.paused.ready.includes(user.id);
  const tools = <RoomTools onOpenChat={solo ? undefined : chat.open} unread={chat.unread} onOpenAudio={() => setAudioOpen(true)} />;
  const start = () => socket?.emit('tv:start', {});

  return (
    <div className={`room-page trivia-room ${onAir ? 'show-on' : ''}`}>
      {view && user && !flat && <TriviaStage myId={user.id} active={onAir} subscribe={subscribe} desk={desk} catchRef={catchRef} onFail={() => setFlat(true)} />}

      {onAir && view && user ? (
        <OnAir view={view} myId={user.id} socket={socket} onAnswer={answer} flat={flat} onDesk={changeDesk} catchRef={catchRef} subscribe={subscribe} bubbles={chat.bubbles} tools={tools} />
      ) : (
        <header className="room-topbar">
          <button className="icon-btn" onClick={leave} aria-label="Leave" title="Leave"><Icon name="back" size={22} /></button>
          <div className="room-topbar-center"><span className="topbar-round">{SHOW_NAME}</span></div>
          {tools}
        </header>
      )}

      <ConnectionNotice connected={connected} stopped={room?.paused?.byRestart} />
      {chat.notice && <div className="alert alert-danger room-alert" role="alert">{chat.notice}</div>}

      {!room ? (
        <p className="muted center-text">Connecting…</p>
      ) : phase === 'lobby' ? (
        <main className={`room-lobby ${solo ? 'solo-lobby' : ''}`}>
          {solo ? (
            <div className="solo-intro">
              <BowlArt pieces="trivia" />
              <h1 className="page-title">Play solo</h1>
              <p className="muted">{ten ? 'Just you and the host. Find the right answers, stop in time and set a record.' : 'Just you and the host. Pick a topic, win its pot and set a record.'}</p>
            </div>
          ) : (
            <div className="lobby-people">
              <h1 className="sr-only">{SHOW_NAME}</h1>
              <RoomInvite roomCode={room.roomCode} path={`/trivia/${room.roomCode}`} message={`Come and play ${SHOW_NAME}!`} memberIds={memberIds} />
              <PlayerBowl players={room.players.map(p => ({ ...p, away: !p.connected }))} capacity={TRIVIA_MAX_PLAYERS} hostId={room.hostId} myUserId={user?.id} bubbles={chat.bubbles} />
            </div>
          )}
          <div className="lobby-setup">
            <TriviaSettingsPanel
              settings={room.settings} players={present} editable={isHost} hostName={hostName}
              onChange={(settings: TriviaSettings) => socket?.emit('tv:settings', { settings })} onRules={() => setGuideOpen(true)}
            />
            <div className="lobby-cta">
              {isHost ? (
                <button className="btn btn-primary btn-block btn-lg" onClick={start}>
                  {solo ? 'Start the show' : `Start the show (${present} ${present === 1 ? 'player' : 'players'})`}
                </button>
              ) : (
                <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start {questionsIn(room.settings.game, room.settings.count, present)} questions</p>
              )}
            </div>
            <p className="sound-tip"><Icon name="sound" size={18} />Best with the sound on</p>
          </div>
        </main>
      ) : phase === 'over' && over && !onAir && (
        <main className="flag-main">
          <TriviaOverView over={over} players={room.players} myUserId={user?.id} isHost={isHost} hostName={hostName} onReplay={start} onSettings={() => socket?.emit('tv:toLobby')} onExit={leave} />
        </main>
      )}

      <PauseMenu
        visible={paused && !room?.paused?.byRestart && !audioOpen && !chat.isOpen}
        iAmReady={iAmReady}
        waitingFor={room?.paused ? room.players.filter(p => p.connected && !room.paused!.ready.includes(p.userId)).map(p => (p.userId === user?.id ? 'you' : p.username)) : []}
        pausedByName={solo ? null : room?.paused?.byName ?? null}
        pausedByMe={!solo && room?.paused?.byName === user?.username}
        rules={<TriviaRules solo={solo} ten={ten} />}
        showChat={!solo}
        resumeNote={solo ? 'The clock has stopped and will go on from where it was.' : 'The clock has stopped for everyone and will go on from where it was.'}
        exitText={solo ? 'The game ends, and the result is not saved.' : 'The others go on without you. Your points stay in the result, and you can come back with the same room code.'}
        onToggleReady={() => socket?.emit('tv:ready', { ready: !iAmReady })}
        onGoOn={canGoOn ? () => socket?.emit('tv:goOn') : undefined}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />

      <TriviaGuide open={guideOpen && phase === 'lobby'} solo={solo} ten={ten} onClose={() => { markTriviaGuideSeen(); setGuideOpen(false); }} />
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} host />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={message => socket?.emit('chat:send', message)} onClose={chat.close} />
    </div>
  );
}
