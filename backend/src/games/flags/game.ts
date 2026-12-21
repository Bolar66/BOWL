import { pool } from '../../db/pool';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import {
  LEVEL_LABEL, checkAnswer, countryByCode, generateQuestions, scoreAnswer,
  type Correctness, type Question,
} from './quiz';
import {
  FIRST_QUESTION_DELAY_MS, MAX_STREAK_BONUS, REVEAL_MS, SOLO_REVEAL_MS, STREAK_STEP,
  broadcastRoom, connectedPlayers, imageToken, publicQuestion, roomEmit, type Answer, type Room,
} from './rooms';

// Flag quiz: the course of a game. Start → question → answers → reveal → … → results.

// Timed steps go through this function, so that a pause can stop and resume them
export function schedule(room: Room, fn: () => void, ms: number) {
  clearTimeout(room.timer);
  room.scheduled = { fn, dueAt: Date.now() + ms };
  room.timer = setTimeout(() => { room.scheduled = null; fn(); }, ms);
}

export function pauseGame(room: Room, byName: string) {
  if (room.paused || !['starting', 'question', 'reveal'].includes(room.phase)) return;
  clearTimeout(room.timer);
  const remainingMs = room.scheduled ? Math.max(0, room.scheduled.dueAt - Date.now()) : 0;
  room.paused = { byName, ready: new Set(), at: Date.now(), remainingMs };
  broadcastRoom(room);
}

function resumeGame(room: Room) {
  const paused = room.paused;
  if (!paused) return;
  room.paused = null;
  // The question's clock moves forward by the length of the pause, so no answer time is lost
  room.questionStartedAt += Date.now() - paused.at;
  const next = room.scheduled;
  if (next) schedule(room, next.fn, paused.remainingMs);
  broadcastRoom(room);
  if (room.phase === 'question') roomEmit(room, 'fq:resumed', { question: publicQuestion(room) });
}

export function checkAllReady(room: Room) {
  if (room.paused && connectedPlayers(room).every(p => room.paused!.ready.has(p.userId))) resumeGame(room);
}

export function startGame(room: Room) {
  clearTimeout(room.timer);
  room.paused = null;
  room.questions = generateQuestions(room.settings.level, room.settings.count, room.settings.extras, room.settings, room.practice ?? undefined);
  room.index = -1;
  room.lastReveal = null;
  room.lastOver = null;
  // Players who left during the game are not carried over to the next one
  for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
  for (const p of room.players.values()) {
    Object.assign(p, { score: 0, correct: 0, half: 0, answered: 0, answerMs: 0, hintsLeft: room.settings.hints, results: [], usedHints: new Set(), streak: 0 });
  }
  room.playKind = room.practice ? 'practice' : room.players.size > 1 ? 'friends' : 'solo';
  countUsage(`flags_started_${room.playKind}`);
  room.phase = 'starting'; // a short moment to get ready before the first flag
  broadcastRoom(room);
  roomEmit(room, 'fq:starting', { inMs: FIRST_QUESTION_DELAY_MS, hintsLeft: room.settings.hints });
  schedule(room, () => nextQuestion(room), FIRST_QUESTION_DELAY_MS);
}

function nextQuestion(room: Room) {
  room.index += 1;
  const q = room.questions[room.index];
  if (!q) { finishGame(room); return; }
  room.phase = 'question';
  room.answers = new Map();
  room.images = {
    flag: q.kind === 'flagChoice' ? undefined : imageToken(q.code),
    options: q.kind === 'flagChoice' ? q.options!.map(imageToken) : undefined,
  };
  room.questionStartedAt = Date.now();
  for (const p of room.players.values()) p.usedHints = new Set();
  broadcastRoom(room);
  roomEmit(room, 'fq:question', publicQuestion(room));
  schedule(room, () => revealQuestion(room), q.timeMs + 300);
}

function evaluate(q: Question, value: unknown): { correctness: Correctness; label: string } | null {
  if (q.kind === 'choice' || q.kind === 'flagChoice') {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= q.options!.length) return null;
    const picked = q.options![value]!;
    return { correctness: picked === q.code ? 'full' : 'wrong', label: countryByCode(picked).fi };
  }
  if (q.kind === 'trueFalse') {
    if (typeof value !== 'boolean') return null;
    const truth = q.claim === q.code;
    return { correctness: value === truth ? 'full' : 'wrong', label: value ? 'Totta' : 'Tarua' };
  }
  if (typeof value !== 'string') return null;
  const text = value.trim().slice(0, 60);
  return { correctness: checkAnswer(q.code, text), label: text || '—' };
}

export function submitAnswer(room: Room, userId: number, index: number, value: unknown) {
  const q = room.questions[room.index];
  const player = room.players.get(userId);
  if (room.phase !== 'question' || room.paused || index !== room.index || !q || !player || room.answers.has(userId)) return;
  const elapsedMs = Date.now() - room.questionStartedAt;
  if (elapsedMs > q.timeMs + 500) return;
  const result = evaluate(q, value);
  if (!result) return;
  const answer: Answer = { ...result, points: scoreAnswer(result.correctness, elapsedMs, q.timeMs), elapsedMs };
  room.answers.set(userId, answer);
  // The answer time is told to the others (the timer marks when each player answered); whether it was correct
  // only at the reveal
  roomEmit(room, 'fq:answered', { userId, elapsedMs });
  // Everyone present has answered: reveal at once
  if (connectedPlayers(room).every(p => room.answers.has(p.userId))) {
    schedule(room, () => revealQuestion(room), room.solo ? 150 : 600);
  }
}

export function revealQuestion(room: Room) {
  if (room.phase !== 'question') return;
  clearTimeout(room.timer);
  const q = room.questions[room.index]!;
  for (const p of room.players.values()) {
    const a = room.answers.get(p.userId) ?? null;
    p.results[room.index] = a;
    // Streak: extra points from the third fully correct answer in a row
    p.streak = a?.correctness === 'full' ? p.streak + 1 : 0;
    if (!a) continue;
    if (p.streak >= 3) {
      a.streakBonus = Math.min((p.streak - 2) * STREAK_STEP, MAX_STREAK_BONUS);
      a.points += a.streakBonus;
    }
    a.streak = p.streak;
    p.answered += 1;
    p.score += a.points;
    if (a.correctness === 'full') { p.correct += 1; p.answerMs += a.elapsedMs; }
    if (a.correctness === 'half') p.half += 1;
  }
  room.phase = 'reveal';
  const country = countryByCode(q.code);
  room.lastReveal = {
    index: room.index,
    code: q.code,
    name: country.fi,
    image: `/api/flags/img/${imageToken(q.code)}`,
    kind: q.kind,
    correctOption: q.options ? q.options.indexOf(q.code) : null,
    truth: q.kind === 'trueFalse' ? q.claim === q.code : null,
    // How long the reveal stays up: the client shows it as a "next flag" bar
    nextInMs: room.solo ? SOLO_REVEAL_MS : REVEAL_MS,
    results: [...room.players.values()].map(p => {
      const a = room.answers.get(p.userId);
      return {
        userId: p.userId, correctness: a?.correctness ?? 'none', points: a?.points ?? 0, label: a?.label ?? null,
        streak: p.streak, streakBonus: a?.streakBonus ?? 0,
      };
    }),
  };
  broadcastRoom(room);
  roomEmit(room, 'fq:reveal', room.lastReveal);
  schedule(room, () => nextQuestion(room), room.solo ? SOLO_REVEAL_MS : REVEAL_MS);
}

function factFor(room: Room) {
  // The hardest flag: fewest correct answers; in a tie, the one with a fact to tell
  const players = [...room.players.values()];
  const ranked = room.questions.map((q, i) => ({
    q,
    correct: players.filter(p => p.results[i]?.correctness === 'full').length,
    country: countryByCode(q.code),
  })).sort((a, b) => a.correct - b.correct || Number(!!b.country.fact) - Number(!!a.country.fact) || b.country.tier - a.country.tier);
  const hardest = ranked[0];
  if (!hardest) return null;
  const fallback = players.length > 1
    ? `${hardest.country.fi}: ${hardest.correct}/${players.length} tunnisti tämän lipun.`
    : `${hardest.country.fi} sijaitsee alueella ${hardest.country.continent}.`;
  return {
    code: hardest.q.code,
    name: hardest.country.fi,
    image: `/api/flags/img/${imageToken(hardest.q.code)}`,
    text: hardest.country.fact ?? fallback,
  };
}

async function finishGame(room: Room) {
  clearTimeout(room.timer);
  room.scheduled = null;
  room.paused = null;
  room.phase = 'over';
  // The timer can run the questions out after everyone has left; that is not a finished game
  if (connectedPlayers(room).length > 0) countUsage(`flags_finished_${room.playKind ?? 'solo'}`);
  const standings = [...room.players.values()]
    .sort((a, b) => b.score - a.score || b.correct - a.correct || a.answerMs - b.answerMs)
    .map((p, i, arr) => ({
      userId: p.userId,
      username: p.username,
      avatarEmoji: p.avatarEmoji,
      avatarColor: p.avatarColor,
      avatarImage: p.avatarImage,
      score: p.score,
      correct: p.correct,
      half: p.half,
      // Equal points share the same place
      placement: arr.findIndex(o => o.score === p.score) + 1,
    }));
  const summary = room.questions.map((q, i) => ({
    index: i,
    code: q.code,
    name: countryByCode(q.code).fi,
    image: `/api/flags/img/${imageToken(q.code)}`,
    kind: q.kind,
    results: [...room.players.values()].map(p => ({ userId: p.userId, correctness: p.results[i]?.correctness ?? 'none', label: p.results[i]?.label ?? null })),
  }));

  // Solo record: compared with the previous best before saving
  let previousBest: number | null = null;
  const top = standings[0];
  if (room.solo && top && !room.practice) {
    try {
      const best = await pool.query(
        `SELECT MAX(fp.score)::int AS best FROM flag_game_players fp JOIN flag_games g ON g.id = fp.game_id
          WHERE fp.user_id = $1 AND g.solo AND g.level = $2 AND g.question_count = $3`,
        [top.userId, room.settings.level, room.settings.count]
      );
      previousBest = best.rows[0]?.best ?? null;
    } catch (err) { logger.error({ err }, 'fetching the record failed'); }
  }

  room.lastOver = {
    standings,
    summary,
    fact: factFor(room),
    level: room.settings.level,
    levelLabel: LEVEL_LABEL[room.settings.level],
    count: room.settings.count,
    newRecord: room.solo && top && !room.practice ? previousBest === null || top.score > previousBest : false,
    previousBest,
    practice: !!room.practice,
  };
  broadcastRoom(room);
  roomEmit(room, 'fq:over', room.lastOver);
  // Practice games are not saved to the statistics or records
  if (!room.practice) saveGame(room, standings).catch(err => logger.error({ err }, 'saving the flag quiz failed'));
}

async function saveGame(room: Room, standings: { userId: number; placement: number }[]) {
  const players = [...room.players.values()];
  if (players.length === 0) return;
  const winner = standings.length > 1 && standings[0]!.placement === 1 && standings[1]!.placement !== 1 ? standings[0]!.userId : null;
  const game = await pool.query(
    'INSERT INTO flag_games (room_code, level, question_count, solo, winner_user_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [room.code, room.settings.level, room.settings.count, room.solo, room.solo ? null : winner]
  );
  const gameId = game.rows[0].id;
  for (const p of players) {
    const placement = standings.find(s => s.userId === p.userId)?.placement ?? players.length;
    await pool.query(
      `INSERT INTO flag_game_players (game_id, user_id, score, correct, half, answered, answer_ms, placement)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [gameId, p.userId, p.score, p.correct, p.half, p.answered, p.answerMs, placement]
    );
  }
}

export function backToLobby(room: Room) {
  clearTimeout(room.timer);
  room.scheduled = null;
  room.paused = null;
  room.practice = null;
  room.phase = 'lobby';
  for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
  for (const p of room.players.values()) p.score = 0;
  broadcastRoom(room);
}
