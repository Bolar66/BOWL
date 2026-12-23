import { useEffect, useRef, useState } from 'react';
import type { KpslSocket } from './useSocket';
import { keepSteady, type Sent } from './steadyConnection';
import { useGoOn } from './useGoOn';
import { useRoomChat } from './useRoomChat';
import type { LobbySettings } from '../components/RoomLobby';
import { SMOKE_DURATION_MS } from '../components/SmokeEffect';
import { duckMusic, setMusicMuffled } from '../constants/audioEngine';
import type { ChatMessage } from '../constants/chat';
import { setMusic, setMusicHazy } from '../constants/music';
import { haptic } from '../constants/players';
import { HIT_MS } from '../constants/reveal';
import { crowdFx, sfx } from '../constants/sound';
import type { GameMode } from '../constants/symbols';
import { DEFAULT_LOBBY_SETTINGS } from '../../../shared/kpsl';

export interface Player {
  userId: number;
  username: string;
  isHost: boolean;
  isConnected: boolean;
  isBot: boolean;
  avatarEmoji?: string | null;
  avatarColor?: string | null;
  avatarImage?: string | null;
}

export interface RevealResult {
  username: string;
  symbol: string | null;
  dnf: boolean;
}

export interface WinsEntry {
  username: string;
  wins: number;
}

export interface HeartsEntry {
  username: string;
  hearts: number;
}

export type ReadyReason = 'game-start' | 'round-gap' | 'manual-pause';

export type GameOverReason = 'forfeit' | 'inactive';

// How long a message about a replayed or missed round stays on the screen
const NOTICE_MS = 4000;
// The equal hands and "Draw" are on the table only for a moment, because the round is already running again
const DRAW_NOTICE_MS = 1800;
// A message that has been on its way for longer than this is shown without its sounds: the moment has passed
const LATE_MS = 1500;
// The deciding round is seen first: the result dialog waits until the cards have turned and the winner has
// been announced
export const FINAL_REVEAL_MS = 3000;

// The state of a rock-paper-scissors room: messages from the server, the player's actions and the sounds of
// the game. Contains no user interface, so the course of a game can be tested with just a fake socket.
export function useKpslRoom({ socket, roomCode, user, onAuthRejected }: {
  socket: KpslSocket | null;
  roomCode: string;
  user: { id: number; username: string } | null;
  onAuthRejected: () => void;
}) {
  const chat = useRoomChat(socket, user?.id);
  const { setHistory: setChatHistory } = chat;

  const [players, setPlayers] = useState<Player[]>([]);
  // Also the players who have left: the results at the end still show their pictures
  const [seenPlayers, setSeenPlayers] = useState<Record<string, Player>>({});
  const [settings, setSettings] = useState<LobbySettings>(DEFAULT_LOBBY_SETTINGS);
  const [mode, setMode] = useState<GameMode>('classic');
  const [winsRequired, setWinsRequired] = useState(3);
  const [roundNumber, setRoundNumber] = useState<number | null>(null);
  // Timer: the end of the round and its original length; the number of seconds is calculated from these
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [totalMs, setTotalMs] = useState(10000);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [hasPicked, setHasPicked] = useState(false);
  const [pickedSymbol, setPickedSymbol] = useState<string | null>(null);
  const [pickCount, setPickCount] = useState<{ picked: number; total: number; pickedNames: string[] } | null>(null);
  const [revealResults, setRevealResults] = useState<RevealResult[] | null>(null);
  const [winners, setWinners] = useState<string[]>([]);
  const [isDraw, setIsDraw] = useState(false);
  const [wins, setWins] = useState<WinsEntry[]>([]);
  const [hearts, setHearts] = useState<HeartsEntry[]>([]);
  const [dnfPlayers, setDnfPlayers] = useState<string[]>([]);
  // A deciding round between the players who reached the win target together: who plays in the current round,
  // and who will play in the next one (known from the reveal). Empty in every other round.
  const [decider, setDecider] = useState<string[]>([]);
  const [nextDecider, setNextDecider] = useState<string[]>([]);
  const [gameOverWinner, setGameOverWinner] = useState<string | null>(null);
  // A game can also end without a winner (nobody picked), so the end is a state of its own
  const [gameOver, setGameOver] = useState(false);
  const [gameOverReason, setGameOverReason] = useState<GameOverReason | null>(null);
  const [finalWins, setFinalWins] = useState<WinsEntry[] | null>(null);
  const [joinRejected, setJoinRejected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [waitingFor, setWaitingFor] = useState<string[]>([]);
  const [retryMessage, setRetryMessage] = useState('');
  const [drawNotice, setDrawNotice] = useState(false);
  // The hands that ended in a draw, shown with the notice
  const [drawHands, setDrawHands] = useState<RevealResult[] | null>(null);

  const [readyCheckActive, setReadyCheckActive] = useState(false);
  // The game is running from its start to its end, including the moment between the ready check and the first
  // round, so that the waiting room and the menu music do not flash in between
  const [gameActive, setGameActive] = useState(false);
  const [readyReason, setReadyReason] = useState<ReadyReason | null>(null);
  const [pausedByName, setPausedByName] = useState<string | null>(null);
  const [readyNames, setReadyNames] = useState<string[]>([]);
  const [readyTotal, setReadyTotal] = useState(0);
  const [goOn, setGoOn] = useState<{ goOnInMs: number | null }>({ goOnInMs: null });
  const canGoOn = useGoOn(goOn);

  const [showWinnerBanner, setShowWinnerBanner] = useState(false);
  // Winning streaks: how many rounds in a row each player has won
  const [streaks, setStreaks] = useState<Record<string, number>>({});
  // The own winning streak for the crowd's reactions (a ref, because it is read in an event handler)
  const myStreak = useRef(0);
  // Full games won in this room (rematches added up), keyed by player id
  const [matchWins, setMatchWins] = useState<Record<number, number>>({});
  // Hidden surprise: whether the effect is running, and who has set it off in this room (🍃)
  const [smokeActive, setSmokeActive] = useState(false);
  const [leafWinners, setLeafWinners] = useState<Set<number>>(new Set());

  const myName = user?.username || '';
  const me = players.find(p => p.userId === user?.id);
  const isHost = me?.isHost || false;
  const iAmDnf = dnfPlayers.includes(myName);
  const iAmReady = readyNames.includes(myName);

  useEffect(() => {
    if (!socket || !roomCode) return;

    let revealedAt = 0;
    let gameOverTimer: ReturnType<typeof setTimeout> | undefined;
    let messageTimer: ReturnType<typeof setTimeout> | undefined;
    let drawTimer: ReturnType<typeof setTimeout> | undefined;
    let hitTimer: ReturnType<typeof setTimeout> | undefined;
    function showRetryMessage(text: string) {
      setRetryMessage(text);
      clearTimeout(messageTimer);
      messageTimer = setTimeout(() => setRetryMessage(''), NOTICE_MS);
    }

    // The room is joined whenever a connection is made, also when a lost connection comes back
    function joinRoom() {
      socket!.emit('room:join', { roomCode });
    }
    const steady = keepSteady(socket, (silence, answer) => { socket.timeout(silence).emit('room:time', answer); }, joinRoom);
    // When something ends that lasts for this long from the moment the message was sent
    const endOf = (ms: number, message: Sent) => Date.now() + ms - steady.ageOf(message);
    const isLate = (message: Sent) => steady.ageOf(message) > LATE_MS;

    socket.on('room:state', (state: {
      mode: GameMode;
      winsRequired: number;
      roundNumber: number | null;
      roundActive: boolean;
      duration: number | null;
      remainingMs: number | null;
      remainingSeconds: number | null;
      myPick: string | null;
      pickCount: { picked: number; total: number; pickedNames: string[] } | null;
      reveal: { results: RevealResult[]; winners: string[]; isDraw: boolean } | null;
      wins: WinsEntry[];
      hearts: HeartsEntry[];
      dnf: string[];
      decider: string[];
      ready: { reason: ReadyReason; readyNames: string[]; total: number; goOnInMs: number | null; pausedByName: string | null } | null;
      waitingFor: string[];
      gameOverWinner: string | null;
      gameOver: boolean;
      gameOverReason: GameOverReason | null;
      settings: LobbySettings | null;
      matchWins: { userId: number; wins: number }[];
      chat: ChatMessage[];
    } & Sent) => {
      clearTimeout(gameOverTimer);
      setChatHistory(state.chat ?? []);
      setMatchWins(Object.fromEntries((state.matchWins ?? []).map(m => [m.userId, m.wins])));
      setMode(state.mode);
      setWinsRequired(state.winsRequired);
      if (state.settings) setSettings(state.settings);
      setRoundNumber(state.roundNumber);
      if (state.duration !== null) setTotalMs(state.duration * 1000);
      setEndsAt(state.remainingMs !== null ? endOf(state.remainingMs, state) : null);
      setCountdown(state.remainingSeconds);
      setHasPicked(state.myPick !== null);
      setPickedSymbol(state.myPick);
      setPickCount(state.pickCount);
      setRevealResults(state.reveal?.results ?? null);
      setWinners(state.reveal?.winners ?? []);
      setIsDraw(state.reveal?.isDraw ?? false);
      setWins(state.roundNumber !== null || state.gameOver ? state.wins : []);
      setHearts(state.hearts);
      setDnfPlayers(state.dnf);
      setDecider(state.roundActive ? state.decider ?? [] : []);
      setNextDecider(state.roundActive ? [] : state.decider ?? []);
      setReadyCheckActive(state.ready !== null);
      setReadyReason(state.ready?.reason ?? null);
      setReadyNames(state.ready?.readyNames ?? []);
      setReadyTotal(state.ready?.total ?? 0);
      setGoOn({ goOnInMs: state.ready?.goOnInMs ?? null });
      setPausedByName(state.ready?.pausedByName ?? null);
      setPaused(state.waitingFor.length > 0);
      setWaitingFor(state.waitingFor);
      setGameOverWinner(state.gameOverWinner);
      setGameOver(state.gameOver);
      setGameActive(state.roundNumber !== null || state.ready !== null || state.gameOver);
      setGameOverReason(state.gameOverReason);
      setJoinRejected(null);
      setRetryMessage('');
      setShowWinnerBanner(false);
    });

    socket.on('room:players', ({ players }: { players: Player[] }) => {
      setPlayers(players);
      setSeenPlayers(seen => ({ ...seen, ...Object.fromEntries(players.map(p => [p.username, p])) }));
    });

    socket.on('settings:update', (s: LobbySettings) => setSettings(s));

    socket.on('round:start', ({ roundNumber, duration: roundDuration, mode, dnf, hearts, decider, at }: {
      roundNumber: number; duration: number; mode: GameMode; dnf: string[]; hearts: HeartsEntry[]; decider: string[];
    } & Sent) => {
      setGameActive(true);
      setRoundNumber(roundNumber);
      setMode(mode);
      setHasPicked(false);
      setPickedSymbol(null);
      setPickCount(null);
      setRevealResults(null);
      setGameOverWinner(null);
      setGameOver(false);
      setTotalMs(roundDuration * 1000);
      const end = endOf(roundDuration * 1000, { at });
      setEndsAt(end);
      setCountdown(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
      setDnfPlayers(dnf || []);
      setHearts(hearts || []);
      setDecider(decider || []);
      setNextDecider([]);
      setReadyCheckActive(false);
      setShowWinnerBanner(false);
      if (!isLate({ at })) sfx.roundStart();
    });

    socket.on('round:retry', ({ reason, results }: { reason: string; results?: RevealResult[] }) => {
      if (reason !== 'draw') return;
      showRetryMessage('A draw. Try again!');
      setDrawNotice(true);
      setDrawHands(results ?? null);
      sfx.flip();
      sfx.draw();
      clearTimeout(drawTimer);
      drawTimer = setTimeout(() => {
        setDrawNotice(false);
        setDrawHands(null);
      }, DRAW_NOTICE_MS);
    });

    socket.on('round:missed', ({ names, retry }: { names: string[]; retry: boolean }) => {
      const iMissed = names.includes(myName);
      const others = names.filter(n => n !== myName);
      const who = [...(iMissed ? ['You'] : []), ...others].join(' and ');
      showRetryMessage(`${who} ran out of time: one heart lost, ${retry ? 'the round is played again' : 'a hand was drawn'}`);
      if (iMissed) haptic([60, 40, 60]);
    });

    socket.on('pick:count', (data: { picked: number; total: number; pickedNames: string[] }) => {
      setPickCount(data);
    });

    // Everyone has picked: the time gets shorter, but the scale of the ring stays the same (the ring glides
    // to its new position)
    socket.on('round:speedup', ({ remainingSeconds, newDuration, at }: { remainingSeconds: number; newDuration: number } & Sent) => {
      setEndsAt(endOf(newDuration * 1000, { at }));
      setCountdown(remainingSeconds);
    });

    socket.on('round:reveal', (data: {
      roundNumber: number; results: RevealResult[]; winners: string[]; isDraw: boolean; wins: WinsEntry[]; hearts: HeartsEntry[];
      decider: string[];
    } & Sent) => {
      const late = isLate(data);
      revealedAt = Date.now() - steady.ageOf(data);
      setCountdown(null);
      setEndsAt(null);
      setDrawNotice(false);
      setDrawHands(null);
      setRevealResults(data.results);
      setWinners(data.winners);
      setIsDraw(data.isDraw);
      setWins(data.wins);
      setHearts(data.hearts || []);
      setNextDecider(data.decider || []);
      setRetryMessage('');
      setShowWinnerBanner(true);
      const iWon = data.winners.includes(myName) && !data.isDraw;
      // The music ducks for the reveal and the crowd
      if (!late) { sfx.flip(); duckMusic(0.4, 2.4); }
      // The result is heard, felt and counted when the winning hand hits the table (constants/reveal.ts)
      if (!data.isDraw) myStreak.current = iWon ? myStreak.current + 1 : 0;
      const streakNow = myStreak.current;
      clearTimeout(hitTimer);
      hitTimer = setTimeout(() => {
        if (!late) haptic(iWon ? [20, 40, 70] : 35);
        if (data.isDraw) { if (!late) sfx.draw(); return; }
        if (!late) {
          sfx.hit();
          if (iWon) { sfx.win(); crowdFx.roundWin(streakNow); }
          else { sfx.lose(); crowdFx.otherWin(); }
        }
        setStreaks(prev => {
          const next: Record<string, number> = {};
          for (const w of data.winners) next[w] = (prev[w] ?? 0) + 1;
          return next;
        });
      }, HIT_MS);
    });

    socket.on('easter:light', ({ userId }: { userId: number; username: string }) => {
      setSmokeActive(true);
      setLeafWinners(prev => new Set(prev).add(userId));
      sfx.lighter();
      setTimeout(() => sfx.exhale(), 1100);
      setMusicHazy(true);
      haptic([30, 60, 30]);
      setTimeout(() => {
        setSmokeActive(false);
        setMusicHazy(false);
      }, SMOKE_DURATION_MS);
    });

    socket.on('room:joinRejected', ({ message }: { message: string }) => setJoinRejected(message));

    socket.on('connect_error', (err: Error) => {
      // An expired or invalid login: the user is logged out, which leads to the login page
      if (err.message === 'Invalid token') onAuthRejected();
    });

    socket.on('game:over', ({ winner, reason, finalWins, matchWins: mw }: {
      winner: string | null; reason?: GameOverReason; finalWins: WinsEntry[]; matchWins: { userId: number; wins: number }[];
    }) => {
      const finish = () => {
        setMatchWins(Object.fromEntries((mw ?? []).map(m => [m.userId, m.wins])));
        setGameOverWinner(winner);
        setGameOver(true);
        setFinalWins(finalWins);
        setGameOverReason(reason ?? null);
        setReadyCheckActive(false);
        setCountdown(null);
        if (winner === myName) {
          haptic([60, 50, 60, 50, 140]);
          sfx.gameWin();
          duckMusic(0.2, 5.5);
          setTimeout(() => crowdFx.gameWin(), 900);
        } else {
          duckMusic(0.35, 3.5);
          setTimeout(() => crowdFx.gameLose(), 900);
        }
      };
      clearTimeout(gameOverTimer);
      const wait = reason ? 0 : revealedAt + FINAL_REVEAL_MS - Date.now();
      if (wait > 0) gameOverTimer = setTimeout(finish, wait);
      else finish();
    });

    socket.on('game:reset', ({ mode, winsRequired }: { mode: GameMode; winsRequired: number }) => {
      clearTimeout(gameOverTimer);
      setMode(mode);
      setWinsRequired(winsRequired);
      setRoundNumber(null);
      setGameActive(false);
      setGameOverWinner(null);
      setGameOver(false);
      setRevealResults(null);
      setWins([]);
      setHearts([]);
      setDnfPlayers([]);
      setDecider([]);
      setNextDecider([]);
      setPickCount(null);
      setCountdown(null);
    });

    socket.on('game:pause', ({ paused, waitingFor }: { paused: boolean; waitingFor: string[] }) => {
      setPaused(paused);
      setWaitingFor(waitingFor);
    });

    socket.on('ready:check', ({ reason, readyNames, total, goOnInMs, mode: readyMode, winsRequired: readyWins }: {
      reason: ReadyReason; readyNames: string[]; total: number; goOnInMs: number | null; mode: GameMode; winsRequired: number;
    }) => {
      clearTimeout(gameOverTimer);
      setReadyCheckActive(true);
      setGameActive(true);
      setReadyReason(reason);
      setEndsAt(null);
      setReadyNames(readyNames);
      setReadyTotal(total);
      setGoOn({ goOnInMs });
      if (readyMode) setMode(readyMode);
      if (readyWins) setWinsRequired(readyWins);
      setGameOverWinner(null);
      setGameOver(false);
      if (reason === 'game-start') {
        setStreaks({});
        myStreak.current = 0;
        setRoundNumber(null);
        setWins([]);
        setHearts([]);
        setRevealResults(null);
      }
    });

    socket.on('ready:status', ({ readyNames, total, goOnInMs }: { readyNames: string[]; total: number; goOnInMs: number | null }) => {
      setReadyNames(readyNames);
      setReadyTotal(total);
      setGoOn({ goOnInMs });
    });

    socket.on('ready:allReady', () => {
      setReadyCheckActive(false);
      setPausedByName(null);
    });

    socket.on('game:pausedBy', ({ username }: { username: string }) => setPausedByName(username));

    socket.on('error:message', ({ message }: { message: string }) => {
      setError(message);
      setTimeout(() => setError(''), 4000);
    });

    socket.on('connect', joinRoom);
    if (socket.connected) joinRoom();

    return () => {
      steady.stop();
      [gameOverTimer, messageTimer, drawTimer, hitTimer].forEach(clearTimeout);
      socket.off('connect', joinRoom);
      [
        'room:state', 'room:players', 'settings:update', 'round:start', 'round:retry', 'pick:count', 'round:speedup',
        'round:reveal', 'room:joinRejected', 'connect_error', 'game:over', 'game:reset', 'game:pause', 'ready:check',
        'ready:status', 'ready:allReady', 'game:pausedBy', 'round:missed', 'error:message', 'easter:light',
      ].forEach(ev => socket.off(ev));
    };
  }, [socket, roomCode, onAuthRejected, myName, setChatHistory]);

  // The number of seconds is calculated from the end time, so it does not drift from the server's timer
  useEffect(() => {
    if (paused || endsAt === null) return;
    // The interval can fire once more between the end of the round and the clean-up of this effect. A round that
    // has already ended (null) then stays ended, instead of leaving a zero on the table for the whole result.
    const id = setInterval(() => setCountdown(prev => (prev === null ? null : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))), 100);
    return () => clearInterval(id);
  }, [endsAt, paused]);

  // The more intense track plays during a game, and the menu music in the waiting room and at the end
  const musicInGame = gameActive && !gameOver;
  useEffect(() => {
    setMusic(musicInGame ? 'game' : 'menu');
  }, [musicInGame]);

  // The music fades during a pause
  const musicMuffled = paused || (readyCheckActive && readyReason === 'manual-pause');
  useEffect(() => {
    setMusicMuffled(musicMuffled);
    return () => setMusicMuffled(false);
  }, [musicMuffled]);

  // Ticking in the last seconds
  useEffect(() => {
    if (paused || revealResults || countdown === null || countdown < 1 || countdown > 3) return;
    sfx.tick(countdown === 1);
  }, [countdown, paused, revealResults]);

  function changeSettings(next: LobbySettings) {
    setSettings(next);
    socket?.emit('settings:update', { roomCode, settings: next });
  }
  function startGame() {
    setMode(settings.mode);
    setWinsRequired(settings.winsRequired);
    socket?.emit('game:start', { roomCode, ...settings });
  }
  function pick(symbol: string) {
    if (hasPicked) return;
    setHasPicked(true);
    setPickedSymbol(symbol);
    setRetryMessage('');
    haptic(15);
    sfx.pick();
    socket?.emit('pick:submit', { roomCode, symbol });
  }
  // At the end of a game: a new game with the same settings, or back to the waiting room
  function replay() {
    socket?.emit('game:replay', { roomCode, autoStart: true, mode, winsRequired });
  }
  function backToLobby() {
    socket?.emit('game:replay', { roomCode, autoStart: false, mode, winsRequired });
  }
  function leave() {
    socket?.emit('room:leave', { roomCode });
  }
  function submitReady() {
    socket?.emit('ready:submit', { roomCode });
  }
  function goOnWithout() {
    socket?.emit('ready:goOn', { roomCode });
  }
  function toggleReady() {
    socket?.emit(iAmReady ? 'ready:cancel' : 'ready:submit', { roomCode });
  }
  function togglePause() {
    socket?.emit('game:pauseToggle', { roomCode });
  }
  function addBot() {
    socket?.emit('room:addBot', { roomCode });
  }
  function removeBot(userId: number) {
    socket?.emit('room:removeBot', { roomCode, userId });
  }
  function lightSecret() {
    socket?.emit('easter:light', { roomCode });
  }
  function sendChat(message: { text?: string; emote?: string }) {
    socket?.emit('chat:send', { roomCode, ...message });
  }

  return {
    // Room and players
    players, settings, mode, winsRequired, matchWins, leafWinners, joinRejected, error: error || chat.notice,
    myName, isHost, amInRoom: me !== undefined, hostName: players.find(p => p.isHost)?.username ?? null,
    inGame: gameActive || roundNumber !== null || gameOver || readyCheckActive,
    // Round
    roundNumber, endsAt, totalMs, countdown, hasPicked, pickedSymbol, pickCount, retryMessage, drawNotice, drawHands,
    revealResults, winners, isDraw, showWinnerBanner, wins, hearts, streaks, dnfPlayers, iAmDnf,
    decider, nextDecider,
    // Pause and ready check
    paused, waitingFor, readyCheckActive, readyReason, readyNames, readyTotal, iAmReady, canGoOn, pausedByName,
    // End of the game
    gameOver, gameOverWinner, gameOverReason, standings: finalWins ?? wins, seenPlayers,
    smokeActive,
    chat,
    changeSettings, startGame, pick, replay, backToLobby, leave, submitReady, toggleReady, goOnWithout, togglePause,
    addBot, removeBot, lightSecret, sendChat,
  };
}

export type KpslRoom = ReturnType<typeof useKpslRoom>;
