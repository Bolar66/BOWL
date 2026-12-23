import { finalizeGame, saveRound } from '../../db/gameQueries';
import { STARTING_HEARTS, determineWinners, getRandomSymbol, leadersAtTarget, symbolsFor, type LobbySettings } from './rules';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { leftBehind } from '../goOn';
import { keepRooms } from '../savedRooms';
import {
  addMatchWin, addRoom, allRooms, anyPlayerWaiting, broadcastPlayers, cleanupRoom, clearBotPicks, deciderIds, deciderNames, emitToRoom, getRoundDuration, hasConnectedPlayers,
  heartsSnapshot, matchWinsSnapshot, readyInfo, waitingState, winsSnapshot,
  type GameOverReason, type KpslRoom, type ReadyReason, type RoomPlayer,
} from './rooms';

// Rock-paper-scissors: the course of a game. A round starts → picks (bots pick by themselves) → reveal → next
// round or the end of the game. Timers, hearts, pauses and lost connections are handled here.

// How long a player whose connection dropped may be away before the game is paused, and before a bot takes the seat
export const GRACE = { pauseMs: 5_000, returnMs: 60_000 };
const ALL_PICKED_COUNTDOWN_MS = 3 * 1000;

// Start of a game: store the settings, reset wins and hearts, then the ready check
export function beginGame(room: KpslRoom, settings: LobbySettings) {
  room.winsRequired = settings.winsRequired;
  room.mode = settings.mode;
  room.speed = settings.speed;
  room.roundGapSeconds = settings.roundGap;
  room.firstRoundSeconds = settings.firstRoundSeconds;
  room.laterRoundSeconds = settings.laterRoundSeconds;
  room.wins = {};
  room.symbolStats = {};
  room.hearts = {};
  room.players.forEach(p => { room.hearts[p.userId] = STARTING_HEARTS; });
  room.started = true;
  delete room.away;
  delete room.lastCompletedRound;
  room.playKind = room.players.filter(p => !p.isBot).length > 1 ? 'friends' : 'bots';
  countUsage(`kpsl_started_${room.playKind}`);

  startReadyCheck(room, 'game-start');
}

function recordSymbolStat(room: KpslRoom, userId: number, symbol: string, outcome: 'win' | 'loss' | 'draw') {
  const byUser = (room.symbolStats[userId] ??= {});
  const stat = (byUser[symbol] ??= { count: 0, wins: 0, losses: 0, draws: 0 });
  stat.count += 1;
  if (outcome === 'win') stat.wins += 1;
  else if (outcome === 'loss') stat.losses += 1;
  else stat.draws += 1;
}

export function broadcastPauseState(room: KpslRoom) {
  const waitingNames = room.players.filter(p => !p.isConnected && !p.isBot).map(p => p.username);
  emitToRoom(room, 'game:pause', { paused: waitingNames.length > 0, waitingFor: waitingNames });
}

// Bots pick with a human-like delay: usually within a few seconds, sometimes only at the last moment
function scheduleBotPicks(room: KpslRoom, roundNumber: number, durationMs: number) {
  clearBotPicks(room);
  const mode = room.mode || 'classic';
  room.timers.botPicks = room.players
    .filter(p => p.isBot && !room.dnf.has(p.userId))
    .map(p => {
      const quick = Math.random() < 0.75;
      const delay = quick ? 900 + Math.random() * 2600 : durationMs * (0.45 + Math.random() * 0.4);
      return setTimeout(() => {
        if (room.currentRound !== roundNumber) return;
        submitPick(room, p.userId, getRandomSymbol(mode));
      }, Math.min(delay, Math.max(durationMs - 700, 300)));
    });
}

export function pauseRound(room: KpslRoom) {
  if (room.roundPaused) return;
  if (!room.timers.round) return;
  room.roundPaused = true;
  clearTimeout(room.timers.round);
  delete room.timers.round;
}

export function submitPick(room: KpslRoom, userId: number, symbol: unknown) {
  const roundNumber = room.currentRound;
  if (!roundNumber || roundNumber === -1) return;
  // Only players in the room, and only hands allowed in this mode
  if (!room.players.some(p => p.userId === userId)) return;
  if (typeof symbol !== 'string' || !symbolsFor(room.mode || 'classic').includes(symbol)) return;
  if (room.roundPaused) return;
  if (room.dnf.has(userId)) return;
  if (room.picks[userId] !== undefined) return;
  room.picks[userId] = symbol;

  checkAllPicked(room, roundNumber);
}

export function checkAllPicked(room: KpslRoom, roundNumber: number) {
  const players = room.players;
  const required = players.filter(p => !room.dnf.has(p.userId));
  const pickedUserIds = Object.keys(room.picks).map(Number);
  const pickedNames = players.filter(p => pickedUserIds.includes(p.userId)).map(p => p.username);

  emitToRoom(room, 'pick:count', { picked: pickedUserIds.length, total: required.length, pickedNames });

  if (pickedUserIds.length >= required.length && required.length > 0 && !room.spedUp && room.timers.round) {
    room.spedUp = true;
    const remainingMs = Math.max((room.roundEndsAt || Date.now()) - Date.now(), 300);
    // When everyone has picked there is no point in waiting: the timer jumps to 3 seconds (3–2–1 and the
    // reveal)
    const newRemainingMs = Math.min(remainingMs, ALL_PICKED_COUNTDOWN_MS);
    clearTimeout(room.timers.round);
    room.roundEndsAt = Date.now() + newRemainingMs;
    room.timers.round = setTimeout(() => handleTimeout(room, roundNumber), newRemainingMs);
    emitToRoom(room, 'round:speedup', {
      remainingSeconds: Math.max(Math.ceil(newRemainingMs / 1000), 1),
      newDuration: newRemainingMs / 1000,
    });
  }
}

export function startReadyCheck(room: KpslRoom, reason: ReadyReason) {
  room.awaitingReady = true;
  room.readyReason = reason;
  room.readyPlayers = new Set(room.away);
  delete room.readyAt;
  if (reason !== 'manual-pause') delete room.pausedByName;
  if (reason === 'game-start') {
    delete room.lastReveal;
    delete room.gameOverWinner;
    delete room.gameOverReason;
  }
  // A player alone with bots has just pressed Start, and nobody else has to be waited for
  const alone = reason === 'game-start' && room.playKind === 'bots';
  room.players.forEach(p => {
    if (p.isBot || alone) room.readyPlayers.add(p.userId);
  });

  emitToRoom(room, 'ready:check', {
    reason, ...readyInfo(room), mode: room.mode || 'classic', winsRequired: room.winsRequired || 3,
  });
  checkAllReady(room);
}

export function checkAllReady(room: KpslRoom) {
  if (!room.awaitingReady) return;
  const connectedOrBot = room.players.filter(p => p.isConnected || p.isBot);

  if (connectedOrBot.length > 0 && connectedOrBot.every(p => room.readyPlayers.has(p.userId))) {
    room.awaitingReady = false;
    delete room.pausedByName;
    emitToRoom(room, 'ready:allReady');

    const nextRound = (room.lastCompletedRound || 0) + 1;
    // A round interrupted by a pause goes on as the same round (hearts and players sitting out are kept)
    const isResume = room.roundPaused && room.currentRound === nextRound;
    scheduleRound(room, nextRound, 800, isResume);
  }
}

// The players who are ready go on without the rest
export function goOnWithout(room: KpslRoom, userId: number) {
  if (!room.awaitingReady) return;
  const missing = leftBehind(waitingState(room), userId);
  if (missing.length === 0) return;
  room.away = new Set([...(room.away ?? []), ...missing]);
  for (const id of missing) room.readyPlayers.add(id);
  checkAllReady(room);
}

// The game waits for somebody: the connection has been down for longer than a page reload takes
const isWaiting = (room: KpslRoom) => room.players.some(p => !p.isConnected && !p.isBot && !room.timers.pauseGrace[p.userId]);

// The next round starts after a moment. A room has only one such wait, and a pause, the end of the game and the removal of the
// room stop it (timers.nextRound): without that a round could start on top of a finished or paused game.
function scheduleRound(room: KpslRoom, roundNumber: number, ms: number, isRetry = false) {
  clearTimeout(room.timers.nextRound);
  delete room.pendingNextRound;
  room.timers.nextRound = setTimeout(() => {
    delete room.timers.nextRound;
    if (!isWaiting(room)) startRound(room, roundNumber, isRetry);
    // It starts when the player is back (checkResumeAfterPlayerReady). An interrupted round is remembered as it is.
    else if (!isRetry) room.pendingNextRound = roundNumber;
  }, ms);
}

function startRound(room: KpslRoom, roundNumber: number, isRetry = false) {
  const duration = getRoundDuration(room, roundNumber);

  room.currentRound = roundNumber;
  room.picks = {};
  room.roundPaused = false;
  room.spedUp = false;
  room.roundEndsAt = Date.now() + duration * 1000;
  if (!isRetry) {
    // In a deciding round only the tied leaders play
    const decider = deciderIds(room);
    room.dnf = new Set(decider.length > 0 ? room.players.map(p => p.userId).filter(id => !decider.includes(id)) : []);
  }

  const dnfNames = room.players.filter(p => room.dnf.has(p.userId)).map(p => p.username);
  emitToRoom(room, 'round:start', {
    roundNumber, duration, mode: room.mode, dnf: dnfNames, hearts: heartsSnapshot(room), decider: deciderNames(room),
  });
  logger.info({ room: room.code, round: roundNumber, seconds: duration }, 'round started');

  scheduleBotPicks(room, roundNumber, duration * 1000);
  room.timers.round = setTimeout(() => handleTimeout(room, roundNumber), duration * 1000);
}

function handleTimeout(room: KpslRoom, roundNumber: number) {
  if (room.currentRound !== roundNumber) return;

  const players = room.players;
  // Just in case: a bot that for some reason did not pick in time picks now
  clearBotPicks(room);
  players.filter(p => p.isBot && !room.dnf.has(p.userId) && room.picks[p.userId] === undefined).forEach(p => {
    room.picks[p.userId] = getRandomSymbol(room.mode || 'classic');
  });
  const missing = players.filter(p => !p.isBot && !room.dnf.has(p.userId) && room.picks[p.userId] === undefined);

  if (missing.length === 0) {
    resolveRound(room, roundNumber);
    return;
  }

  const mode = room.mode || 'classic';
  // Tells everyone who did not pick in time (and lost a heart)
  emitToRoom(room, 'round:missed', { names: missing.map(p => p.username), retry: players.length === 2 });

  // With two players the round is replayed; a player who runs out of hearts loses the round
  if (players.length === 2) {
    let restarted = false;
    const autoLosers: number[] = [];
    for (const p of missing) {
      const hearts = room.hearts[p.userId] ?? STARTING_HEARTS;
      if (hearts > 0) {
        room.hearts[p.userId] = hearts - 1;
        restarted = true;
      } else {
        autoLosers.push(p.userId);
      }
    }
    if (restarted) {
      emitToRoom(room, 'round:retry', { reason: 'missed-pick' });
      startRound(room, roundNumber, true);
      return;
    }
    if (autoLosers.length === 1) finalizeForcedLoss(room, roundNumber, autoLosers[0]!);
    // Neither player picked and no hearts are left: the game ends without a winner,
    // otherwise it would replay the same round for ever
    else endGameEarly(room, null, 'inactive');
    return;
  }

  // With more players, someone who did not pick gets a random hand, or sits out once the hearts run out
  for (const p of missing) {
    const hearts = room.hearts[p.userId] ?? STARTING_HEARTS;
    if (hearts > 0) {
      room.hearts[p.userId] = hearts - 1;
      room.picks[p.userId] = getRandomSymbol(mode);
    } else {
      room.dnf.add(p.userId);
    }
  }
  // If nobody picked and everyone is out of hearts, the game ends without a winner instead of getting stuck
  if (players.every(p => room.dnf.has(p.userId))) {
    endGameEarly(room, null, 'inactive');
    return;
  }
  checkAllPicked(room, roundNumber);
}

function resolveRound(room: KpslRoom, roundNumber: number) {
  if (room.currentRound !== roundNumber) return;

  const activePlayers = room.players.filter(p => !room.dnf.has(p.userId));
  if (activePlayers.some(p => room.picks[p.userId] === undefined)) return;

  clearTimeout(room.timers.round);
  const mode = room.mode || 'classic';
  const activeResults = activePlayers.map(p => ({ userId: p.userId, symbol: room.picks[p.userId]! }));
  const { winnerUserIds, isDraw } = determineWinners(activeResults, mode);

  // A draw: the same round again
  if (isDraw && activePlayers.length > 1) {
    // The hands of the finished try are shown for a moment, so the players see why it was a draw
    const results = room.players.map(p => ({
      username: p.username,
      symbol: room.dnf.has(p.userId) ? null : room.picks[p.userId]!,
      dnf: room.dnf.has(p.userId),
    }));
    emitToRoom(room, 'round:retry', { reason: 'draw', results });
    room.picks = {};
    room.spedUp = false;
    const duration = getRoundDuration(room, roundNumber);
    scheduleBotPicks(room, roundNumber, duration * 1000);
    room.roundEndsAt = Date.now() + duration * 1000;
    emitToRoom(room, 'round:start', {
      roundNumber, duration, mode,
      dnf: room.players.filter(p => room.dnf.has(p.userId)).map(p => p.username),
      hearts: heartsSnapshot(room),
      decider: deciderNames(room),
    });
    room.timers.round = setTimeout(() => handleTimeout(room, roundNumber), duration * 1000);
    return;
  }

  finalizeRound(room, roundNumber, room.players, winnerUserIds, isDraw, room.dnf);
}

function finalizeForcedLoss(room: KpslRoom, roundNumber: number, loserUserId: number) {
  const winner = room.players.find(p => p.userId !== loserUserId);
  finalizeRound(room, roundNumber, room.players, winner ? [winner.userId] : [], false, new Set());
}

// Result of the round: wins, statistics, the reveal to everyone, saving, and then the end of the game or the
// next round
async function finalizeRound(
  room: KpslRoom,
  roundNumber: number,
  players: RoomPlayer[],
  winnerUserIds: number[],
  isDraw: boolean,
  dnfSet: Set<number>
) {
  // Deleted too: between the rounds there is no round that a pause could interrupt (pauseRound)
  clearTimeout(room.timers.round); delete room.timers.round;

  if (!isDraw) winnerUserIds.forEach(id => { room.wins[id] = (room.wins[id] || 0) + 1; });

  const resultsOut = players.map(p => ({
    username: p.username,
    symbol: dnfSet.has(p.userId) ? null : (room.picks[p.userId] ?? null),
    dnf: dnfSet.has(p.userId),
  }));

  for (const p of players) {
    if (dnfSet.has(p.userId)) continue;
    const symbol = room.picks[p.userId];
    if (!symbol) continue;
    const outcome = isDraw ? 'draw' : winnerUserIds.includes(p.userId) ? 'win' : 'loss';
    recordSymbolStat(room, p.userId, symbol, outcome);
  }

  const wins = winsSnapshot(room);
  const winnerNames = players.filter(p => winnerUserIds.includes(p.userId)).map(p => p.username);

  emitToRoom(room, 'round:reveal', {
    roundNumber, results: resultsOut, winners: winnerNames, isDraw, wins, hearts: heartsSnapshot(room), decider: deciderNames(room),
  });
  room.lastReveal = { results: resultsOut, winners: winnerNames, isDraw };
  logger.info({ room: room.code, round: roundNumber, winners: winnerNames }, 'round revealed');

  room.currentRound = -1;
  room.lastCompletedRound = roundNumber;

  const gameId = room.gameId;
  if (gameId) {
    try {
      await saveRound(gameId, roundNumber, players.map(p => ({
        userId: p.userId,
        symbol: dnfSet.has(p.userId) ? null : (room.picks[p.userId] ?? null),
        isBot: p.isBot,
        outcome: isDraw ? 'draw' : winnerUserIds.includes(p.userId) ? 'win' : 'loss',
      })));
    } catch (err) { logger.error({ err }, 'saving the round failed'); }
  }

  // The game can end while the round is being saved, when the others leave
  if (!hasConnectedPlayers(room) || !room.started) return;

  const gameWinner = soleLeader(room);
  if (gameWinner) { await finishGame(room, gameWinner, players); return; }
  // Somebody paused the game while the round was being saved: the ready check starts the next round, or has already done it
  if (room.awaitingReady || room.timers.nextRound || room.currentRound !== -1) return;

  if ((room.speed || 'fast') === 'relaxed') {
    startReadyCheck(room, 'round-gap');
  } else {
    scheduleRound(room, roundNumber + 1, (room.roundGapSeconds || 5) * 1000);
  }
}

// The winner of the game: alone in the lead with the win target reached
function soleLeader(room: KpslRoom): RoomPlayer | undefined {
  const leaders = leadersAtTarget(room.players, room.wins, room.winsRequired || 3);
  return leaders.length === 1 ? room.players.find(p => p.userId === leaders[0]) : undefined;
}

// The end of a game that was played to the win target
async function finishGame(room: KpslRoom, winner: RoomPlayer, players: RoomPlayer[]) {
  clearTimeout(room.timers.round); delete room.timers.round;
  clearTimeout(room.timers.nextRound); delete room.timers.nextRound;
  clearBotPicks(room);
  delete room.pendingNextRound;
  room.awaitingReady = false;
  room.roundPaused = false;
  room.currentRound = -1;
  // The game is marked as ended at once (before the statistics are saved), so that the win dialog works
  // right away. The room is kept: the players stay for a rematch.
  room.started = false;

  addMatchWin(room, winner.userId);
  room.gameOverWinner = winner.username;
  room.easterEggUsed = false;
  emitToRoom(room, 'game:over', { winner: winner.username, finalWins: winsSnapshot(room), matchWins: matchWinsSnapshot(room) });
  // Only games played to the win target count as finished; a forfeit ends in endGameEarly
  countUsage(`kpsl_finished_${room.playKind ?? 'bots'}`);

  if (room.gameId) {
    try {
      const playerWins = players.map(p => ({ userId: p.userId, wins: room.wins[p.userId] || 0 }));
      await finalizeGame(room.gameId, room.mode || 'classic', playerWins, room.symbolStats, winner.userId);
    } catch (err) { logger.error({ err }, 'saving the statistics failed'); }
  }
}

// The connection did not come back in time: the player continues as a bot, so that the game does not get
// stuck
export function convertToBot(room: KpslRoom, userId: number) {
  const player = room.players.find(p => p.userId === userId);
  if (!player || player.isConnected) return;

  player.isBot = true;
  player.wasHost = false;
  delete room.timers.disconnect[userId];
  broadcastPlayers(room);

  if (!hasConnectedPlayers(room)) { cleanupRoom(room); return; }

  if (room.awaitingReady) {
    room.readyPlayers.add(userId);
    emitToRoom(room, 'ready:status', readyInfo(room));
    checkAllReady(room);
  } else {
    checkResumeAfterPlayerReady(room);
  }
}

// Ends the game before anyone has reached the win target: either the others left (the one who stayed wins) or
// neither player was picking any more (no winner)
async function endGameEarly(room: KpslRoom, winnerUserId: number | null, reason: GameOverReason) {
  clearTimeout(room.timers.round); delete room.timers.round;
  clearTimeout(room.timers.nextRound); delete room.timers.nextRound;
  delete room.pendingNextRound;
  room.awaitingReady = false;
  room.roundPaused = false;
  room.currentRound = -1;
  room.started = false;

  const players = room.players;
  const winner = players.find(p => p.userId === winnerUserId)?.username ?? null;
  room.gameOverWinner = winner;
  room.gameOverReason = reason;
  room.easterEggUsed = false;
  if (winnerUserId !== null) addMatchWin(room, winnerUserId);
  emitToRoom(room, 'game:over', { winner, finalWins: winsSnapshot(room), reason, matchWins: matchWinsSnapshot(room) });
  logger.info({ room: room.code, reason }, 'game ended');

  if (room.gameId) {
    try {
      const playerWins = players.map(p => ({ userId: p.userId, wins: room.wins[p.userId] || 0 }));
      await finalizeGame(room.gameId, room.mode || 'classic', playerWins, room.symbolStats, winnerUserId);
    } catch (err) { logger.error({ err }, 'saving the statistics failed'); }
  }
}

// Removes a player from the room (exit game, or a lost connection when no game is running)
export function removePlayerFromRoom(room: KpslRoom, userId: number) {
  const player = room.players.find(p => p.userId === userId);
  if (!player) return;

  const remaining = room.players.filter(p => p.userId !== userId);
  room.players = remaining;
  clearTimeout(room.timers.disconnect[userId]);
  delete room.timers.disconnect[userId];

  if (!remaining.some(p => p.isConnected)) { cleanupRoom(room); return; }

  if (!remaining.some(p => p.isHost)) {
    const nextHost = remaining.find(p => p.isConnected && !p.isBot) ?? remaining[0]!;
    remaining.forEach(p => (p.wasHost = false));
    nextHost.isHost = true;
  }
  delete room.picks[userId];
  room.readyPlayers.delete(userId);
  broadcastPlayers(room);

  if (!room.started) return;
  if (remaining.length < 2) { endGameEarly(room, room.players[0]?.userId ?? null, 'forfeit'); return; }
  // The others of a deciding round left: the one who stayed has won
  const winner = soleLeader(room);
  if (winner) { finishGame(room, winner, remaining); return; }

  if (room.awaitingReady) {
    emitToRoom(room, 'ready:status', readyInfo(room));
    checkAllReady(room);
    return;
  }
  const roundNumber = room.currentRound;
  if (roundNumber && roundNumber !== -1 && !room.roundPaused) checkAllPicked(room, roundNumber);
}

// The awaited player came back (or was turned into a bot): continue the interrupted round or move on to the
// next
export function checkResumeAfterPlayerReady(room: KpslRoom) {
  broadcastPauseState(room);
  if (anyPlayerWaiting(room)) return;
  // During a ready check the game goes on only when everyone is ready (checkAllReady)
  if (room.awaitingReady) return;

  if (room.roundPaused) {
    const roundNumber = room.currentRound;
    if (roundNumber && roundNumber !== -1) startRound(room, roundNumber, true);
    return;
  }
  if (room.pendingNextRound !== undefined) {
    const next = room.pendingNextRound;
    delete room.pendingNextRound;
    // The server stopped between the last round and the end of the game
    const winner = soleLeader(room);
    if (winner) { void finishGame(room, winner, room.players); return; }
    scheduleRound(room, next, 1000);
  }
}

// A player's connection dropped during a game: a short break (e.g. a page reload) does not interrupt the
// round, a longer one pauses the game, and after a minute the player is turned into a bot.
export function playerDisconnected(room: KpslRoom, player: RoomPlayer) {
  player.isConnected = false;
  if (player.isHost) {
    player.isHost = false;
    player.wasHost = true;
    const nextHost = room.players.find(p => p.isConnected && !p.isBot);
    if (nextHost) nextHost.isHost = true;
  }

  room.timers.pauseGrace[player.userId] = setTimeout(() => {
    delete room.timers.pauseGrace[player.userId];
    if (player.isConnected || !room.players.includes(player)) return;
    pauseRound(room);
    broadcastPauseState(room);
  }, GRACE.pauseMs);

  room.timers.disconnect[player.userId] = setTimeout(() => convertToBot(room, player.userId), GRACE.returnMs);

  broadcastPlayers(room);
}

// Over a restart of the server every player is like one whose connection dropped: the round starts again when they are back,
// and a player who does not come back is turned into a bot. The chat is not saved.
keepRooms('kpsl', {
  version: 1,
  freeze: () => {
    const frozen = [...allRooms()].filter(hasConnectedPlayers).map(room => {
      if (room.started && !room.awaitingReady) {
        if (room.currentRound && room.currentRound !== -1) room.roundPaused = true;
        else room.pendingNextRound = (room.lastCompletedRound || 0) + 1;
      }
      cleanupRoom(room);
      const players = room.players.map(p => ({ ...p, socketId: '', isConnected: false, isHost: false, wasHost: p.isHost || p.wasHost }));
      return { code: room.code, state: { ...room, timers: undefined, players, chat: [] } };
    });
    return frozen;
  },
  revive: (state: Omit<KpslRoom, 'timers'>) => {
    const room = addRoom(state);
    for (const p of room.players) {
      if (p.isBot) continue;
      room.timers.disconnect[p.userId] = setTimeout(() => {
        if (p.isConnected) return;
        if (room.started) convertToBot(room, p.userId);
        else { removePlayerFromRoom(room, p.userId); broadcastPauseState(room); }
      }, GRACE.returnMs);
    }
  },
});

// Anyone can pause the game; it goes on when everyone has confirmed being ready. A round paused midway starts
// over after the pause (the picks are not revealed).
export function manualPause(room: KpslRoom, player: RoomPlayer) {
  const roundNumber = room.currentRound;
  if (roundNumber && roundNumber !== -1 && room.timers.round) {
    clearTimeout(room.timers.round);
    delete room.timers.round;
    room.roundPaused = true;
  }
  clearTimeout(room.timers.nextRound);
  delete room.timers.nextRound;
  room.pausedByName = player.username;
  emitToRoom(room, 'game:pausedBy', { username: player.username });
  startReadyCheck(room, 'manual-pause');
}
