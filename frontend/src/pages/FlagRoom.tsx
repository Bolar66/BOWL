import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import type { FlagClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import { motion } from 'framer-motion';
import { SERVER_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { currentToken } from '../context/authStorage';
import { createFlagRoom } from '../api/flags';
import ChatSheet from '../components/ChatSheet';
import PauseMenu from '../components/PauseMenu';
import AudioSettingsSheet from '../components/AudioSettings';
import InviteFriendsSheet from '../components/InviteFriendsSheet';
import FlagCountdown from '../components/flags/FlagCountdown';
import FlagGameOverView from '../components/flags/FlagGameOverView';
import FlagPlayerChips from '../components/flags/FlagPlayerChips';
import FlagQuestionView from '../components/flags/FlagQuestionView';
import FlagRevealView from '../components/flags/FlagRevealView';
import FlagRules from '../components/flags/FlagRules';
import FlagSettingsPanel from '../components/flags/FlagSettingsPanel';
import type {
  AnswerMark, Correctness, FlagOver, FlagPlayer, FlagQuestion, FlagReveal, HintState,
} from '../components/flags/types';
import { useRoomChat } from '../hooks/useRoomChat';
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
  const chat = useRoomChat(socket, user?.id);
  const { setHistory: setChatHistory } = chat;
  const [audioOpen, setAudioOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const myIdRef = useRef<number | undefined>(user?.id);
  // One-time flags per room: the same page can change rooms (e.g. to practice), so the code is remembered
  const soloSettingsApplied = useRef<string | null>(null);
  const practiceStarted = useRef<string | null>(null);

  useEffect(() => { myIdRef.current = user?.id; }, [user?.id]);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    // The token is read when connecting: a renewal in the background does not interrupt the game
    const s: FlagSocket = io(`${SERVER_URL}/flags`, { auth: (cb) => cb({ token: currentToken() }) });
    s.on('connect', () => s.emit('fq:join', { roomCode }));
    s.on('connect_error', (err: Error) => { if (err.message === 'Virheellinen token' || err.message === 'Token puuttuu') logout(); });
    s.on('fq:joinRejected', ({ message }: { message: string }) => setRejected(message));
    s.on('fq:state', (state: RoomInfo & { question: Omit<FlagQuestion, 'receivedAt'> | null; myAnswered: boolean; hintsLeft: number; reveal: FlagReveal | null; over: FlagOver | null; chat: ChatMessage[] }) => {
      setRoom(state);
      setQuestion(state.question ? { ...state.question, receivedAt: Date.now() } : null);
      setHintsLeft(state.hintsLeft);
      setReveal(state.reveal);
      setOver(state.over);
      setChatHistory(state.chat ?? []);
      // A page reload during a question: the earlier answer is not shown, but another answer is ignored
      setMyAnswer(state.myAnswered && state.question ? { index: state.question.index, value: '' } : null);
    });
    s.on('fq:room', (info: RoomInfo) => setRoom(info));
    s.on('fq:starting', ({ inMs, hintsLeft: hints }: { inMs: number; hintsLeft: number }) => {
      setHintsLeft(hints);
      setHint(null);
      setOver(null);
      setReveal(null);
      setQuestion(null);
      setStreak(0);
      setMyResults([]);
      setNow(Date.now());
      setStartingAt(Date.now() + inMs);
    });
    s.on('fq:question', (q: Omit<FlagQuestion, 'receivedAt'>) => {
      setStartingAt(null);
      setReveal(null);
      setQuestion({ ...q, receivedAt: Date.now() });
      setMyAnswer(null);
      setAnswerTimes({ index: q.index, times: {} });
      flagFx.whoosh();
    });
    // After a pause the time of the question goes on from where it stopped
    s.on('fq:resumed', ({ question: q }: { question: Omit<FlagQuestion, 'receivedAt'> | null }) => {
      if (q) setQuestion({ ...q, receivedAt: Date.now() });
    });
    s.on('fq:answered', ({ userId, elapsedMs }: { userId: number; elapsedMs: number }) => {
      setRoom(prev => prev && { ...prev, players: prev.players.map(p => (p.userId === userId ? { ...p, answered: true } : p)) });
      setAnswerTimes(prev => ({ ...prev, times: { ...prev.times, [userId]: elapsedMs } }));
    });
    s.on('fq:hint', (h: HintState & { hintsLeft: number }) => {
      setHint({ index: h.index, letters: h.letters, removed: h.removed });
      setHintsLeft(h.hintsLeft);
    });
    s.on('fq:reveal', (r: FlagReveal) => {
      setReveal(r);
      const mine = r.results.find(x => x.userId === myIdRef.current);
      setStreak(mine?.streak ?? 0);
      setMyResults(prev => {
        const next = [...prev];
        next[r.index] = mine?.correctness ?? 'none';
        return next;
      });
      if (mine?.correctness === 'full') { flagFx.correct(mine.streak); haptic(30); }
      else if (mine?.correctness === 'half') flagFx.half();
      else { flagFx.wrong(); haptic([20, 40, 20]); }
    });
    s.on('fq:over', (o: FlagOver) => {
      setOver(o);
      setQuestion(null);
      setReveal(null);
      const mine = o.standings.find(x => x.userId === myIdRef.current);
      if (o.newRecord || (o.standings.length > 1 && mine?.placement === 1)) crowdFx.gameWin();
      else sfx.gameWin();
    });
    // Creating the socket is the state of an external system; it is stored so that the handlers can send
    // messages
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSocket(s);
    return () => {
      s.emit('fq:leave');
      s.disconnect();
    };
  }, [signedIn, roomCode, logout, setChatHistory]);

  const phase = room?.phase;
  const paused = !!room?.paused;
  const isHost = !!room && room.hostId === user?.id;
  const solo = !!room?.solo;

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
  const answeredCount = room?.players.filter(p => p.answered).length ?? 0;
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
      navigate(`/lippu/${code}`);
    } catch { /* connection error: stay on the results page */ }
  }

  async function shareLink() {
    const url = `${window.location.origin}/lippu/${roomCode}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'BOWL', text: `Tule pelaamaan lippuvisaa! Huonekoodi ${roomCode}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* sharing was cancelled */ }
  }

  function leave() {
    navigate('/lippu');
  }

  if (rejected) {
    return (
      <div className="room-page">
        <div className="room-center">
          <div className="card rejected">
            <div className="rejected-icon" aria-hidden="true">🚩</div>
            <h1>Huoneeseen {roomCode} ei pääse</h1>
            <p className="muted">{rejected}</p>
            <button className="btn btn-primary btn-block" onClick={leave}>Takaisin lippuvisaan</button>
          </div>
        </div>
      </div>
    );
  }

  const inGame = phase === 'question' || phase === 'reveal' || phase === 'starting';
  const shownIndex = question?.index ?? reveal?.index ?? 0;

  return (
    <div className="room-page flag-room">
      <header className="room-topbar">
        {inGame ? (
          <button className="icon-btn" onClick={() => socket?.emit('fq:pause')} aria-label="Tauko" title="Tauko">❙❙</button>
        ) : (
          <button className="icon-btn" onClick={leave} aria-label="Poistu">←</button>
        )}
        <div className="room-topbar-center">
          {(phase === 'question' && question) || (phase === 'reveal' && reveal) ? (
            <>
              <span className="topbar-score">
                <motion.b key={me?.score ?? 0} initial={{ scale: 1.35, color: 'var(--accent-text)' }} animate={{ scale: 1, color: 'var(--text)' }} transition={{ duration: 0.45 }}>
                  {(me?.score ?? 0).toLocaleString('fi-FI')}
                </motion.b>
                <small>p</small>
                {streak >= 2 && <motion.span key={streak} className="topbar-streak" initial={{ scale: 0 }} animate={{ scale: 1 }}>🔥{streak}</motion.span>}
              </span>
              <span className="topbar-progress">
                <span className="progress-dots" aria-label={`Lippu ${shownIndex + 1}/${question?.total ?? room?.settings.count}`}>
                  {Array.from({ length: question?.total ?? room?.settings.count ?? 0 }, (_, i) => (
                    <i key={i} className={`${myResults[i] ?? ''} ${i === shownIndex ? 'current' : ''}`} />
                  ))}
                </span>
                <span className="q-count" aria-hidden="true">{shownIndex + 1} / {question?.total ?? room?.settings.count}</span>
              </span>
            </>
          ) : (
            <span className="eyebrow">{room?.practice ? 'Lippuvisa · harjoitus' : solo ? 'Lippuvisa · yksinpeli' : 'Lippuvisa'}</span>
          )}
        </div>
        <div className="room-topbar-right">
          {!solo ? (
            <button className="icon-btn chat-btn" onClick={chat.open} aria-label={chat.unread ? `Chat ja emotet, ${chat.unread} uutta viestiä` : 'Chat ja emotet'}>
              😀
              {chat.unread > 0 && <span className="unread">{chat.unread > 9 ? '9+' : chat.unread}</span>}
            </button>
          ) : (
            <button className="icon-btn" onClick={() => setAudioOpen(true)} aria-label="Äänet">🔊</button>
          )}
        </div>
      </header>

      {!room ? (
        <p className="muted center-text">Yhdistetään…</p>
      ) : (
        <main className="flag-main">
          {phase === 'lobby' && (
            <motion.div className="flag-lobby" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              {!solo && (
                <>
                  <section className="code-block">
                    <div>
                      <p className="eyebrow">Huonekoodi</p>
                      <div className="code-big" aria-label={`Huonekoodi ${room.roomCode.split('').join(' ')}`}>
                        {room.roomCode.split('').map((c, i) => <span key={i}>{c}</span>)}
                      </div>
                    </div>
                    <div className="invite-buttons">
                      <button className="btn btn-primary btn-sm share-btn" onClick={() => setInviteOpen(true)}>👥 Kutsu kavereita</button>
                      <button className="btn btn-secondary btn-sm share-btn" onClick={shareLink}>{copied ? '✓ Kopioitu' : 'Jaa linkki'}</button>
                    </div>
                  </section>
                  <section className="card">
                    <div className="section-head"><h2>Pelaajat</h2><span className="faint">{room.players.length}/8</span></div>
                    <FlagPlayerChips players={room.players} myUserId={user?.id} bubbles={chat.bubbles} showScore={false} showAnswered={false} />
                  </section>
                </>
              )}
              {room.practice ? (
                <p className="muted center-text">Aloitetaan harjoitus…</p>
              ) : (
                <>
                  <FlagSettingsPanel settings={room.settings} editable={isHost} onChange={changeSettings} />
                  <div className="flag-start">
                    {isHost ? (
                      <button className="btn btn-primary btn-block btn-lg" onClick={start}>
                        {solo ? 'Aloita' : `Aloita peli (${connectedCount} ${connectedCount === 1 ? 'pelaaja' : 'pelaajaa'})`}
                      </button>
                    ) : (
                      <p className="faint waiting-host">Odotetaan, että host aloittaa pelin…</p>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          )}

          {phase === 'starting' && startingAt && (
            <FlagCountdown
              startingAt={startingAt}
              caption={room.practice ? `📚 Harjoitus · ${room.practice} lippua` : `${LEVEL_BY_VALUE[room.settings.level].emoji} ${LEVEL_BY_VALUE[room.settings.level].label} · ${room.settings.count} lippua`}
            />
          )}

          {(phase === 'question' || phase === 'reveal') && question && (
            <>
              <FlagQuestionView
                key={question.index}
                question={question}
                reveal={phase === 'reveal' ? reveal : null}
                myUserId={user?.id}
                players={room.players}
                marks={marks}
                answered={myAnswer?.index === question.index}
                myAnswer={myAnswer?.index === question.index ? myAnswer.value : null}
                hint={hint}
                hintsLeft={hintsLeft}
                paused={paused}
                onAnswer={answer}
                onHint={(type) => socket?.emit('fq:hint', { index: question.index, type })}
              />
              {!solo && (
                <div className="flag-status">
                  <FlagPlayerChips players={room.players} myUserId={user?.id} bubbles={chat.bubbles} showScore showAnswered={phase === 'question'} />
                  {phase === 'question' && <p className="faint">{answeredCount}/{connectedCount} vastannut</p>}
                </div>
              )}
            </>
          )}

          {phase === 'reveal' && reveal && !question && (
            <FlagRevealView reveal={reveal} myUserId={user?.id} players={room.players} />
          )}

          {phase === 'over' && over && (
            <FlagGameOverView
              over={over}
              myUserId={user?.id}
              isHost={isHost}
              solo={solo}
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
        readyCount={room?.paused?.ready.length ?? 0}
        readyTotal={room?.paused?.total ?? 1}
        pausedByName={solo ? null : room?.paused?.byName ?? null}
        rules={<FlagRules />}
        showChat={!solo}
        resumeNote="Aika on pysähtynyt kaikilta ja jatkuu siitä, mihin jäätiin."
        exitText={solo ? 'Peli päättyy, eikä tulosta tallenneta.' : 'Muut jatkavat ilman sinua. Pisteesi jäävät tulokseen, ja voit palata huoneeseen samalla koodilla.'}
        onToggleReady={() => socket?.emit('fq:ready', { ready: !iAmReady })}
        onOpenAudio={() => setAudioOpen(true)}
        onOpenChat={chat.open}
        unread={chat.unread}
        lastMessage={chat.lastMessage}
        onExit={leave}
      />

      <InviteFriendsSheet open={inviteOpen} onClose={() => setInviteOpen(false)} roomCode={roomCode ?? ''} memberIds={memberIds} />
      <AudioSettingsSheet open={audioOpen} onClose={() => setAudioOpen(false)} />
      <ChatSheet open={chat.isOpen} messages={chat.messages} myUserId={user?.id} onSend={sendChat} onClose={chat.close} />
    </div>
  );
}
