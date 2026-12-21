import { finalizeGame, saveRound } from '../../db/gameQueries';
import { STARTING_HEARTS, determineWinners, getRandomSymbol, symbolsFor, type LobbySettings } from './rules';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import {
  addMatchWin, anyPlayerWaiting, cleanupRoom, clearBotPicks, emitToRoom, getRoundDuration, hasConnectedPlayers,
  heartsSnapshot, isLive, matchWinsSnapshot, readyNames, winsSnapshot,
  type GameOverReason, type KpslRoom, type ReadyReason, type RoomPlayer,
} from './rooms';

// Kivi-paperi-sakset: pelin kulku. Kierros alkaa → valinnat (botit valitsevat itse) → paljastus
// → seuraava kierros tai pelin loppu. Ajastimet, sydämet, tauot ja yhteyskatkot hoidetaan täällä.

export const RECONNECT_GRACE_MS = 60 * 1000;
export const PAUSE_GRACE_MS = 5 * 1000;
const ALL_PICKED_COUNTDOWN_MS = 3 * 1000;

// Pelin aloitus: asetukset talteen, voitot ja sydämet alusta, sitten valmiustarkistus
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

// Botit valitsevat ihmismäisellä viiveellä: yleensä muutamassa sekunnissa, joskus vasta loppuhetkillä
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
  // Vain huoneen pelaajat, ja vain pelimuodon sallimat kädet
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
    // Kun kaikki ovat valinneet, ei odotella turhaan: ajastin hyppää 3 sekuntiin (3–2–1 ja paljastus)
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
  room.readyPlayers = new Set();
  if (reason !== 'manual-pause') delete room.pausedByName;
  if (reason === 'game-start') {
    delete room.lastReveal;
    delete room.gameOverWinner;
    delete room.gameOverReason;
  }
  room.players.forEach(p => {
    if (p.isBot) room.readyPlayers.add(p.userId);
  });

  emitToRoom(room, 'ready:check', {
    reason, readyNames: readyNames(room), total: room.players.length, mode: room.mode || 'classic', winsRequired: room.winsRequired || 3,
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
    // Tauolla keskeytetty kierros jatkuu samana kierroksena (sydämet ja sivussa olijat säilyvät)
    const isResume = room.roundPaused && room.currentRound === nextRound;
    setTimeout(() => {
      if (isLive(room)) startRound(room, nextRound, isResume);
    }, 800);
  }
}

function startRound(room: KpslRoom, roundNumber: number, isRetry = false) {
  const duration = getRoundDuration(room, roundNumber);

  room.currentRound = roundNumber;
  room.picks = {};
  room.roundPaused = false;
  room.spedUp = false;
  room.roundEndsAt = Date.now() + duration * 1000;
  if (!isRetry) room.dnf = new Set();

  const dnfNames = room.players.filter(p => room.dnf.has(p.userId)).map(p => p.username);
  emitToRoom(room, 'round:start', { roundNumber, duration, mode: room.mode, dnf: dnfNames, hearts: heartsSnapshot(room) });
  logger.info({ room: room.code, round: roundNumber, seconds: duration }, 'kierros alkoi');

  scheduleBotPicks(room, roundNumber, duration * 1000);
  room.timers.round = setTimeout(() => handleTimeout(room, roundNumber), duration * 1000);
}

function handleTimeout(room: KpslRoom, roundNumber: number) {
  if (room.currentRound !== roundNumber) return;

  const players = room.players;
  // Varmuuden vuoksi: botti joka ei jostain syystä ehtinyt valita, valitsee nyt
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
  // Kerrotaan kaikille kuka ei ehtinyt valita (ja menetti sydämen)
  emitToRoom(room, 'round:missed', { names: missing.map(p => p.username), retry: players.length === 2 });

  // Kaksinpelissä kierros uusitaan; sydämettömäksi jäänyt häviää kierroksen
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
    // Kumpikaan ei valinnut eikä sydämiä ole jäljellä: peli päättyy ilman voittajaa,
    // muuten se jatkuisi loputtomina tasapelikierroksina
    else endGameEarly(room, null, 'inactive');
    return;
  }

  // Useamman pelaajan pelissä valitsematta jättänyt saa satunnaisen käden, tai jää sivuun sydänten loputtua
  for (const p of missing) {
    const hearts = room.hearts[p.userId] ?? STARTING_HEARTS;
    if (hearts > 0) {
      room.hearts[p.userId] = hearts - 1;
      room.picks[p.userId] = getRandomSymbol(mode);
    } else {
      room.dnf.add(p.userId);
    }
  }
  // Jos kukaan ei valinnut ja kaikilta loppuivat sydämet, peli päättyy ilman voittajaa eikä jää jumiin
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

  // Tasapeli: sama kierros uudestaan
  if (isDraw && activePlayers.length > 1) {
    emitToRoom(room, 'round:retry', { reason: 'draw' });
    room.picks = {};
    room.spedUp = false;
    const duration = getRoundDuration(room, roundNumber);
    scheduleBotPicks(room, roundNumber, duration * 1000);
    room.roundEndsAt = Date.now() + duration * 1000;
    emitToRoom(room, 'round:start', {
      roundNumber, duration, mode,
      dnf: room.players.filter(p => room.dnf.has(p.userId)).map(p => p.username),
      hearts: heartsSnapshot(room),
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

// Kierroksen tulos: voitot, tilastot, paljastus kaikille, tallennus, ja sitten pelin loppu tai seuraava kierros
async function finalizeRound(
  room: KpslRoom,
  roundNumber: number,
  players: RoomPlayer[],
  winnerUserIds: number[],
  isDraw: boolean,
  dnfSet: Set<number>
) {
  clearTimeout(room.timers.round);

  const mode = room.mode || 'classic';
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

  emitToRoom(room, 'round:reveal', { roundNumber, results: resultsOut, winners: winnerNames, isDraw, wins, hearts: heartsSnapshot(room) });
  room.lastReveal = { results: resultsOut, winners: winnerNames, isDraw };
  logger.info({ room: room.code, round: roundNumber, winners: winnerNames }, 'kierros paljastettu');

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
    } catch (err) { logger.error({ err }, 'Kierroksen tallennus epäonnistui'); }
  }

  if (!hasConnectedPlayers(room)) return;

  const required = room.winsRequired || 3;
  const gameWinnerEntry = Object.entries(room.wins).find(([, w]) => w >= required);

  if (gameWinnerEntry) {
    const winnerId = parseInt(gameWinnerEntry[0]);
    const gameWinner = players.find(p => p.userId === winnerId);
    addMatchWin(room, gameWinner?.userId);
    emitToRoom(room, 'game:over', { winner: gameWinner?.username || null, finalWins: wins, matchWins: matchWinsSnapshot(room) });
    room.gameOverWinner = gameWinner?.username || null;
    room.easterEggUsed = false;
    // Only games played to the win target count as finished; a forfeit ends in endGameEarly
    countUsage(`kpsl_finished_${room.playKind ?? 'bots'}`);

    // Peli merkitään päättyneeksi heti (ennen tilastojen tallennusta), jotta voittoikkunan
    // toiminnot toimivat saman tien. Huone säilyy: pelaajat jäävät uusintaa varten.
    room.started = false;
    clearTimeout(room.timers.nextRound);
    delete room.timers.nextRound;
    delete room.pendingNextRound;

    if (gameId) {
      try {
        const playerWins = players.map(p => ({ userId: p.userId, wins: room.wins[p.userId] || 0 }));
        await finalizeGame(gameId, mode, playerWins, room.symbolStats, winnerId);
      } catch (err) { logger.error({ err }, 'Statsien tallennus epäonnistui'); }
    }
    return;
  }

  if ((room.speed || 'fast') === 'relaxed') {
    startReadyCheck(room, 'round-gap');
  } else {
    const gapMs = (room.roundGapSeconds || 5) * 1000;
    room.timers.nextRound = setTimeout(() => startRound(room, roundNumber + 1), gapMs);
  }
}

// Yhteys ei palannut ajoissa: pelaaja jatkaa bottina, jottei peli jää jumiin
export function convertToBot(room: KpslRoom, userId: number) {
  const player = room.players.find(p => p.userId === userId);
  if (!player || player.isConnected) return;

  player.isBot = true;
  player.wasHost = false;
  delete room.timers.disconnect[userId];
  emitToRoom(room, 'room:players', { players: room.players });

  if (!hasConnectedPlayers(room)) { cleanupRoom(room); return; }

  if (room.awaitingReady) {
    room.readyPlayers.add(userId);
    emitToRoom(room, 'ready:status', { readyNames: readyNames(room), total: room.players.length });
    checkAllReady(room);
  } else {
    checkResumeAfterPlayerReady(room);
  }
}

// Päättää pelin ennen kuin kukaan on saavuttanut voittorajaa: joko muut poistuivat
// (jäljelle jäänyt voittaa) tai kumpikaan ei enää valinnut (ei voittajaa)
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
  logger.info({ room: room.code, reason }, 'peli päättyi');

  if (room.gameId) {
    try {
      const playerWins = players.map(p => ({ userId: p.userId, wins: room.wins[p.userId] || 0 }));
      await finalizeGame(room.gameId, room.mode || 'classic', playerWins, room.symbolStats, winnerUserId);
    } catch (err) { logger.error({ err }, 'Statsien tallennus epäonnistui'); }
  }
}

// Poistaa pelaajan huoneesta (Exit game, tai yhteyden katkeaminen kun peli ei ole käynnissä)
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
  emitToRoom(room, 'room:players', { players: remaining });

  if (!room.started) return;
  if (remaining.length < 2) { endGameEarly(room, room.players[0]?.userId ?? null, 'forfeit'); return; }

  if (room.awaitingReady) {
    emitToRoom(room, 'ready:status', { readyNames: readyNames(room, remaining), total: remaining.length });
    checkAllReady(room);
    return;
  }
  const roundNumber = room.currentRound;
  if (roundNumber && roundNumber !== -1 && !room.roundPaused) checkAllPicked(room, roundNumber);
}

// Odotettu pelaaja palasi (tai muuttui botiksi): jatketaan keskeytynyttä kierrosta tai seuraavaan
export function checkResumeAfterPlayerReady(room: KpslRoom) {
  broadcastPauseState(room);
  if (anyPlayerWaiting(room)) return;
  // Valmiustarkistuksen aikana peli jatkuu vasta kun kaikki ovat valmiita (checkAllReady)
  if (room.awaitingReady) return;

  if (room.roundPaused) {
    const roundNumber = room.currentRound;
    if (roundNumber && roundNumber !== -1) startRound(room, roundNumber, true);
    return;
  }
  if (room.pendingNextRound !== undefined) {
    const next = room.pendingNextRound;
    delete room.pendingNextRound;
    room.timers.nextRound = setTimeout(() => startRound(room, next), 1000);
  }
}

// Pelaajan yhteys katkesi kesken pelin: lyhyt katkos (esim. sivun päivitys) ei keskeytä kierrosta,
// pidempi tauottaa pelin, ja minuutin jälkeen pelaaja muuttuu botiksi.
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
  }, PAUSE_GRACE_MS);

  room.timers.disconnect[player.userId] = setTimeout(() => convertToBot(room, player.userId), RECONNECT_GRACE_MS);

  emitToRoom(room, 'room:players', { players: room.players });
}

// Kuka tahansa voi pysäyttää pelin; se jatkuu, kun kaikki ovat kuitanneet olevansa valmiita.
// Kesken kierroksen pysäytetty kierros aloitetaan tauon jälkeen alusta (valintoja ei paljasteta).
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
