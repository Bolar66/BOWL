import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import { MAX_PLAYERS } from '../../../shared/flags';
import type { FlagClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import { motion } from 'framer-motion';
import BowlArt from '../components/BowlArt';
import Icon from '../components/Icon';
import Modal from '../components/Modal';
import PlayerBowl from '../components/PlayerBowl';
import RoomInvite from '../components/RoomInvite';
import RoomTools from '../components/RoomTools';
import { SERVER_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { currentToken } from '../context/authStorage';
import { createFlagRoom } from '../api/flags';
import ChatSheet from '../components/ChatSheet';
import PauseMenu from '../components/PauseMenu';
import AudioSettingsSheet from '../components/AudioSettings';
import FlagCountdown from '../components/flags/FlagCountdown';
import FlagGameOverView from '../components/flags/FlagGameOverView';
import FlagPlayerChips from '../components/flags/FlagPlayerChips';
import FlagQuestionView from '../components/flags/FlagQuestionView';
import FlagRevealView from '../components/flags/FlagRevealView';
import FlagRules from '../components/flags/FlagRules';
import FlagSettingsPanel from '../components/flags/FlagSettingsPanel';
import { overSummary } from '../components/flags/overSummary';
import type {
  AnswerMark, Correctness, FlagOver, FlagPlayer, FlagQuestion, FlagReveal, HintState,
} from '../components/flags/types';
import { usePageTitle } from '../hooks/usePageTitle';
import { keepSteady, type Sent } from '../hooks/steadyConnection';
import { useRoomChat } from '../hooks/useRoomChat';
import { useWakeLock } from '../hooks/useWakeLock';
import { useInviteOnArrival } from '../hooks/useInviteOnArrival';
import type { ChatMessage } from '../constants/chat';
import { LEVEL_BY_VALUE, type QuizSettings } from '../constants/flags';
import { sfx, crowdFx, flagFx } from '../constants/sound';
import { setMusic } from '../constants/music';
import { setMusicMuffled } from '../constants/audioEngine';
import { haptic } from '../constants/players';
import './Lobby.css';
import './Room.css';
import './Flags.css';

// Outgoing messages are typed with the shared types (shared/socketEvents.ts)
type FlagSocket = Socket<UntypedEvents, FlagClientEvents>;

type Phase = 'lobby' | 'starting' | 'question' | 'reveal' | 'over';

interface RoomInfo {
  roomCode: string;
  hostId: number;
  solo: boolean;
  phase: Phase;
  settings: QuizSettings;
  players: FlagPlayer[];
  paused: { byName: string; ready: number[]; total: number } | null;
  practice: number | null;
}

// The countdown and the question are shown from the moment when the server sent them
type SentQuestion = Omit<FlagQuestion, 'receivedAt'>;

// A message that has been on its way for longer than this is shown without its sounds: the moment has passed
const LATE_MS = 1500;

// The settings of a solo game are remembered for the next time
const SOLO_SETTINGS_KEY = 'bowl-flag-solo-settings';

function loadSoloSettings(): Partial<QuizSettings> | null {
  try { return JSON.parse(localStorage.getItem(SOLO_SETTINGS_KEY) ?? 'null'); } catch { return null; }
}

function saveSoloSettings(settings: QuizSettings) {
  try { localStorage.setItem(SOLO_SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private browsing */ }
}

// The room of the flag quiz: lobby and settings, questions and reveals, pause and final result (solo and
// multiplayer)
export default function FlagRoom() {
  const { roomCode } = useParams();
  const { token, user, logout } = useAuth();
  const signedIn = !!token;
  const navigate = useNavigate();
  const [socket, setSocket] = useState<FlagSocket | null>(null);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [question, setQuestion] = useState<FlagQuestion | null>(null);
  const [myAnswer, setMyAnswer] = useState<{ index: number; value: string | number | boolean } | null>(null);
  const [hint, setHint] = useState<HintState | null>(null);
  const [hintsLeft, setHintsLeft] = useState(0);
  const [reveal, setReveal] = useState<FlagReveal | null>(null);
  const [over, setOver] = useState<FlagOver | null>(null);
  const [streak, setStreak] = useState(0);
  // Answer times for the marks on the timer (current question) and own results for the progress dots
  const [answerTimes, setAnswerTimes] = useState<{ index: number; times: Record<number, number> }>({ index: -1, times: {} });
  const [myResults, setMyResults] = useState<Correctness[]>([]);
  const [startingAt, setStartingAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [rejected, setRejected] = useState('');
  const [connected, setConnected] = useState(true);
  const chat = useRoomChat(socket, user?.id);
  const { setHistory: setChatHistory } = chat;
  const [audioOpen, setAudioOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  usePageTitle('Flag Quiz');
  useInviteOnArrival(roomCode, !!room);
  const myIdRef = useRef<number | undefined>(user?.id);
  // One-time flags per room: the same page can change rooms (e.g. to practice), so the code is remembered
  const soloSettingsApplied = useRef<string | null>(null);
  const practiceStarted = useRef<string | null>(null);

  useEffect(() => { myIdRef.current = user?.id; }, [user?.id]);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    // The token is read when connecting: a renewal in the background does not interrupt the game
    const s: FlagSocket = io(`${SERVER_URL}/flags`, { auth: (cb) => cb({ token: currentToken() }) });
    const joinRoom = () => { s.emit('fq:join', { roomCode }); };
    const steady = keepSteady(s, (silence, answer) => { s.timeout(silence).emit('fq:time', answer); }, joinRoom);
    const sentAt = (message: Sent) => Date.now() - steady.ageOf(message);
    const isLate = (message: Sent) => steady.ageOf(message) > LATE_MS;
    s.on('connect', () => { setConnected(true); joinRoom(); });
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', (err: Error) => { if (err.message === 'Invalid token') logout(); });
    s.on('fq:joinRejected', ({ message }: { message: string }) => setRejected(message));
    s.on('fq:state', (state: RoomInfo & Sent & { question: SentQuestion | null; myAnswered: boolean; hintsLeft: number; reveal: FlagReveal | null; over: FlagOver | null; chat: ChatMessage[] }) => {
      setRoom(state);
      setQuestion(state.question ? { ...state.question, receivedAt: sentAt(state) } : null);
      if (state.phase !== 'starting') setStartingAt(null);
      setHintsLeft(state.hintsLeft);
      setReveal(state.reveal);
      setOver(state.over);
      setChatHistory(state.chat ?? []);
      // After a page reload during a question the earlier answer is not known, but another answer is ignored
      const answered = state.myAnswered && state.question ? state.question.index : null;
      setMyAnswer(mine => (answered === null ? null : mine?.index === answered ? mine : { index: answered, value: '' }));
    });
    s.on('fq:room', (info: RoomInfo) => setRoom(info));
    s.on('fq:starting', ({ inMs, hintsLeft: hints, at }: { inMs: number; hintsLeft: number } & Sent) => {
      setHintsLeft(hints);
      setHint(null);
      setOver(null);
      setReveal(null);
      setQuestion(null);
      setStreak(0);
      setMyResults([]);
      setNow(Date.now());
      setStartingAt(sentAt({ at }) + inMs);
    });
    s.on('fq:question', (q: SentQuestion & Sent) => {
      setStartingAt(null);
      setReveal(null);
      setQuestion({ ...q, receivedAt: sentAt(q) });
      setMyAnswer(null);
      setAnswerTimes({ index: q.index, times: {} });
      if (!isLate(q)) flagFx.whoosh();
    });
    // After a pause the time of the question goes on from where it stopped
    s.on('fq:resumed', ({ question: q, at }: { question: SentQuestion | null } & Sent) => {
      if (q) setQuestion({ ...q, receivedAt: sentAt({ at }) });
    });
    s.on('fq:answered', ({ userId, elapsedMs }: { userId: number; elapsedMs: number }) => {
      setRoom(prev => prev && { ...prev, players: prev.players.map(p => (p.userId === userId ? { ...p, answered: true } : p)) });
      setAnswerTimes(prev => ({ ...prev, times: { ...prev.times, [userId]: elapsedMs } }));
    });
    s.on('fq:hint', (h: HintState & { hintsLeft: number }) => {
      setHint({ index: h.index, letters: h.letters, removed: h.removed });
      setHintsLeft(h.hintsLeft);
    });
    s.on('fq:reveal', (r: FlagReveal & Sent) => {
      setReveal(r);
      const mine = r.results.find(x => x.userId === myIdRef.current);
      setStreak(mine?.streak ?? 0);
      setMyResults(prev => {
        const next = [...prev];
        next[r.index] = mine?.correctness ?? 'none';
        return next;
      });
      if (isLate(r)) return;
      if (mine?.correctness === 'full') { flagFx.correct(mine.streak); haptic(30); }
      else if (mine?.correctness === 'half') flagFx.half();
      else { flagFx.wrong(); haptic([20, 40, 20]); }
    });
    s.on('fq:over', (o: FlagOver & Sent) => {
      setOver(o);
      setQuestion(null);
      setReveal(null);
      if (isLate(o)) return;
      if (o.newRecord || overSummary(o, myIdRef.current).iWon) crowdFx.gameWin();
      else sfx.gameWin();
    });
    // Creating the socket is the state of an external system; it is stored so that the handlers can send
    // messages
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSocket(s);
    return () => {
      steady.stop();
      s.emit('fq:leave');
      s.disconnect();
    };
  }, [signedIn, roomCode, logout, setChatHistory]);

  const phase = room?.phase;
  const paused = !!room?.paused;
  const isHost = !!room && room.hostId === user?.id;
  const solo = !!room?.solo;

  useWakeLock(phase === 'question' || phase === 'reveal' || phase === 'starting');

  // Game music during the questions, calmer in the lobby and at the end; turned down during a pause
  useEffect(() => {
    setMusic(phase === 'question' || phase === 'reveal' || phase === 'starting' ? 'game' : 'menu');
  }, [phase]);
  useEffect(() => {
    setMusicMuffled(paused);
    return () => setMusicMuffled(false);
  }, [paused]);

  // Solo game: the settings from the last time are used; practice starts at once
  useEffect(() => {
    if (!room || !socket || !isHost || !solo || room.phase !== 'lobby') return;
    if (room.practice) {
      if (practiceStarted.current !== room.roomCode) {
        practiceStarted.current = room.roomCode;
        socket.emit('fq:start', {});
      }
      return;
    }
    if (soloSettingsApplied.current === room.roomCode) return;
    soloSettingsApplied.current = room.roomCode;
    const saved = loadSoloSettings();
    if (saved) socket.emit('fq:settings', { settings: saved });
  }, [room, socket, isHost, solo]);

  // The countdown for getting ready
  useEffect(() => {
    if (!startingAt) return;
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [startingAt]);
  const countdown = startingAt ? Math.max(1, Math.ceil((startingAt - now) / 1000)) : null;
  const lastCountdown = useRef<number | null>(null);
  useEffect(() => {
    if (countdown === null || countdown === lastCountdown.current) return;
    lastCountdown.current = countdown;
    flagFx.countdown(countdown === 1);
  }, [countdown]);

  const me = room?.players.find(p => p.userId === user?.id);
  const connectedCount = room?.players.filter(p => p.connected).length ?? 0;
  const memberIds = useMemo(() => room?.players.map(p => p.userId) ?? [], [room?.players]);
  // The answers to mark on the timer: who answered and when (current question only)
  const marks: AnswerMark[] = useMemo(() => {
    if (!room || !question || answerTimes.index !== question.index) return [];
    return Object.entries(answerTimes.times).flatMap(([id, elapsedMs]) => {
      const player = room.players.find(p => p.userId === Number(id));
      return player ? [{ player, elapsedMs }] : [];
    });
  }, [room, question, answerTimes]);
  const iAmReady = !!room?.paused && !!user && room.paused.ready.includes(user.id);

  function changeSettings(partial: Partial<QuizSettings>) {
    // On the server, changing the level restores that level's default hints and extras
    socket?.emit('fq:settings', { settings: partial.level ? { level: partial.level } : partial });
  }

  function start() {
    if (solo && room && !room.practice) saveSoloSettings(room.settings);
    socket?.emit('fq:start', {});
  }

  function answer(value: string | number | boolean) {
    if (!question || myAnswer?.index === question.index || paused) return;
    setMyAnswer({ index: question.index, value });
    socket?.emit('fq:answer', { index: question.index, value });
    flagFx.lock();
  }

  function sendChat(message: { text?: string; emote?: string }) {
    socket?.emit('chat:send', message);
  }

  async function practice(codes: string[]) {
    if (!token) return;
    try {
      const code = await createFlagRoom(token, { solo: true, practice: codes });
      navigate(`/flag-quiz/${code}`);
    } catch { /* connection error: stay on the results page */ }
  }

  function leave() {
    navigate('/flag-quiz');
  }

  if (rejected) {
    return (
      <div className="room-page">
        <div className="room-center">
          <div className="card rejected">
            <BowlArt pieces="flags" />
            <h1>Can’t join room {roomCode}</h1>
            <p className="muted">{rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Back to Flag Quiz</button>
          </div>
        </div>
      </div>
    );
  }

  const inGame = phase === 'question' || phase === 'reveal' || phase === 'starting';
  const shownIndex = question?.index ?? reveal?.index ?? 0;

  const total = question?.total ?? room?.settings.count ?? 0;
  const host = room?.players.find(p => p.userId === room.hostId);
  const hostName = host?.username ?? 'the host';
  const asking = (phase === 'question' && !!question) || (phase === 'reveal' && !!reveal);

  return (
    <div className={`room-page flag-room ${asking ? 'asking' : ''} ${solo ? 'solo' : ''}`}>
      <header className="room-topbar">
        {inGame ? (
          <button className="icon-btn" onClick={() => socket?.emit('fq:pause')} aria-label={solo ? 'Pause' : 'Pause for everyone'} title={solo ? 'Pause' : 'Pause for everyone'}><Icon name="pause" size={22} /></button>
        ) : (
          <button className="icon-btn" onClick={leave} aria-label="Leave" title="Leave"><Icon name="back" size={22} /></button>
        )}
        <div className="room-topbar-center">
          {asking ? (
            <span className="topbar-score">
              <motion.b key={me?.score ?? 0} initial={{ scale: 1.3 }} animate={{ scale: 1 }} transition={{ duration: 0.35 }}>
                {(me?.score ?? 0).toLocaleString('en-GB')}
              </motion.b>
              <span>points</span>
              {streak >= 2 && <motion.span key={streak} className="topbar-streak" initial={{ scale: 0 }} animate={{ scale: 1 }}><Icon name="flame" size={16} />{streak}</motion.span>}
            </span>
          ) : (
            <span className="topbar-round">{room?.practice ? 'Practice' : 'Flag Quiz'}</span>
          )}
        </div>
        <RoomTools onOpenChat={solo ? undefined : chat.open} unread={chat.unread} onOpenAudio={() => setAudioOpen(true)} />
      </header>

      {asking && (
        <div className="progress-dots" role="img" aria-label={`Flag ${shownIndex + 1}/${total}`}>
          {Array.from({ length: total }, (_, i) => <i key={i} className={`${myResults[i] ?? ''} ${i === shownIndex ? 'current' : ''}`} />)}
        </div>
      )}

      {!connected && <div className="conn-banner" role="status">Connection lost. Reconnecting…</div>}
      {chat.notice && <div className="alert alert-danger room-alert" role="alert">{chat.notice}</div>}

      {!room ? (
        <p className="muted center-text">Connecting…</p>
      ) : phase === 'lobby' ? (
        room.practice ? <p className="muted center-text">Starting practice…</p> : (
          <main className={`room-lobby ${solo ? 'solo-lobby' : ''}`}>
            {solo ? (
              <div className="solo-intro">
                <h1 className="page-title">Play solo</h1>
                <BowlArt pieces="flags" />
              </div>
            ) : (
              <div className="lobby-people">
                <RoomInvite roomCode={room.roomCode} path={`/flag-quiz/${room.roomCode}`} message="Come and play Flag Quiz!" memberIds={memberIds} />
                <PlayerBowl
                  players={room.players.map(p => ({ ...p, away: !p.connected }))}
                  capacity={MAX_PLAYERS}
                  hostId={room.hostId}
                  myUserId={user?.id}
                  bubbles={chat.bubbles}
                />
              </div>
            )}
            <div className="lobby-setup">
              <FlagSettingsPanel settings={room.settings} editable={isHost} solo={solo} hostName={hostName} onChange={changeSettings} onRules={() => setRulesOpen(true)} />
              <div className="lobby-cta">
                {isHost ? (
                  <button className="btn btn-primary btn-block btn-lg" onClick={start}>
                    {solo ? 'Start' : `Start the game (${connectedCount} ${connectedCount === 1 ? 'player' : 'players'})`}
                  </button>
                ) : (
                  <p className="waiting-host"><span className="dot-pulse" /> Waiting for {hostName} to start the game</p>
                )}
              </div>
            </div>
          </main>
        )
      ) : (
        <main className="flag-main">
          {phase === 'starting' && startingAt && (
            <FlagCountdown
              startingAt={startingAt}
              caption={room.practice
                ? <><Icon name="book" />Practice, {room.practice} {room.practice === 1 ? 'flag' : 'flags'}</>
                : <><Icon name={LEVEL_BY_VALUE[room.settings.level].icon} />{LEVEL_BY_VALUE[room.settings.level].label}, {room.settings.count} flags</>}
            />
          )}

          {(phase === 'question' || phase === 'reveal') && question && (
            <FlagQuestionView
              key={question.index}
              question={question}
              reveal={phase === 'reveal' ? reveal : null}
              myUserId={user?.id}
              marks={marks}
              answered={myAnswer?.index === question.index}
              myAnswer={myAnswer?.index === question.index ? myAnswer.value : null}
              hint={hint}
              hintsLeft={hintsLeft}
              paused={paused}
              onAnswer={answer}
              onHint={(type) => socket?.emit('fq:hint', { index: question.index, type })}
            />
          )}

          {phase === 'reveal' && reveal && !question && <FlagRevealView reveal={reveal} myUserId={user?.id} />}

          {asking && !solo && (
            <FlagPlayerChips players={room.players} myUserId={user?.id} bubbles={chat.bubbles} results={phase === 'reveal' ? reveal?.results ?? null : null} />
          )}

          {phase === 'over' && over && (
            <FlagGameOverView
              over={over}
              myUserId={user?.id}
              isHost={isHost}
              hostName={hostName}
              onReplay={() => socket?.emit('fq:start', {})}
              onSettings={() => socket?.emit('fq:toLobby')}
              onPractice={practice}
              onExit={leave}
            />
          )}
        </main>
      )}

      <PauseMenu
        visible={paused && !audioOpen && !chat.isOpen}
        iAmReady={iAmReady}
        waitingFor={room?.paused ? room.players.filter(p => p.connected && !room.paused!.ready.includes(p.userId)).map(p => (p.userId === user?.id ? 'you' : p.username)) : []}
        pausedByName={solo ? null : room?.paused?.byName ?? null}
        pausedByMe={!solo && room?.paused?.byName === user?.username}
        rules={<FlagRules />}
        showChat={!solo}
        resumeNote="The clock has stopped for everyone and will go on from where it was."
        exitText={solo ? 'The game ends, and the result is not saved.' : 'The others go on without you. Your points stay in the result, and you can come back with the same room code.'}
        onToggleReady={() => socket?.emit('fq:ready', { ready: !iAmReady })}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />

      <Modal open={rulesOpen} label="Rules" onBackdrop={() => setRulesOpen(false)}>
        <h2 className="sheet-title">How scoring works</h2>
        <FlagRules />
        <button className="btn btn-secondary btn-block" onClick={() => setRulesOpen(false)}>Close</button>
      </Modal>
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={sendChat} onClose={chat.close} />
    </div>
  );
}
