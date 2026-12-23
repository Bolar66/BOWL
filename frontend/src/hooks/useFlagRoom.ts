import { useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { FlagClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import { overSummary } from '../components/flags/overSummary';
import type { AnswerMark, Correctness, FlagOver, FlagPlayer, FlagQuestion, FlagReveal, HintState } from '../components/flags/types';
import { setMusicMuffled } from '../constants/audioEngine';
import type { ChatMessage } from '../constants/chat';
import type { QuizSettings } from '../constants/flags';
import { setMusic } from '../constants/music';
import { haptic } from '../constants/players';
import { crowdFx, flagFx, sfx } from '../constants/sound';
import { SERVER_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { currentToken } from '../context/authStorage';
import { keepSteady, type Sent } from './steadyConnection';
import { useGoOn } from './useGoOn';
import { useRoomChat } from './useRoomChat';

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
  paused: { byName: string; ready: number[]; total: number; goOnInMs: number | null } | null;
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

// The connection to a room of the flag quiz: the state of the game, the player's actions and the sounds. Contains no user
// interface, so the course of a game can be tested with just a fake socket.
export function useFlagRoom(roomCode: string | undefined) {
  const { token, user, logout } = useAuth();
  const signedIn = !!token;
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
    s.on('fq:state', (state: RoomInfo & Sent & { startsInMs: number | null; question: SentQuestion | null; myAnswered: boolean; hintsLeft: number; reveal: FlagReveal | null; over: FlagOver | null; chat: ChatMessage[] }) => {
      setRoom(state);
      setQuestion(state.question ? { ...state.question, receivedAt: sentAt(state) } : null);
      setNow(Date.now());
      setStartingAt(state.startsInMs == null ? null : sentAt(state) + state.startsInMs);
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

  // The answers to mark on the timer: who answered and when (current question only)
  const marks: AnswerMark[] = useMemo(() => {
    if (!room || !question || answerTimes.index !== question.index) return [];
    return Object.entries(answerTimes.times).flatMap(([id, elapsedMs]) => {
      const player = room.players.find(p => p.userId === Number(id));
      return player ? [{ player, elapsedMs }] : [];
    });
  }, [room, question, answerTimes]);
  const iAmReady = !!room?.paused && !!user && room.paused.ready.includes(user.id);
  const canGoOn = useGoOn(room?.paused ?? null);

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

  return {
    room, phase, solo, isHost, paused, iAmReady, canGoOn, connected, rejected, chat,
    question, myAnswer, hint, hintsLeft, reveal, over, streak, marks, myResults, startingAt,
    changeSettings, start, answer, sendChat,
    askHint: (index: number, type: 'letters' | 'fifty') => { socket?.emit('fq:hint', { index, type }); },
    replay: () => { socket?.emit('fq:start', {}); },
    backToSettings: () => { socket?.emit('fq:toLobby'); },
    pause: () => { socket?.emit('fq:pause'); },
    toggleReady: () => { socket?.emit('fq:ready', { ready: !iAmReady }); },
    goOnWithout: () => { socket?.emit('fq:goOn'); },
  };
}
