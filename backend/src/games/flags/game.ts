import { pool } from '../../db/pool';
import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { neighbourCount } from './neighbours';
import {
  LEVEL_LABEL, checkAnswer, countryByCode, generateQuestions, hasOptions, rightOption, scoreAnswer,
  type Correctness, type Question,
} from './quiz';
import {
  FIRST_QUESTION_DELAY_MS, MAX_STREAK_BONUS, REVEAL_MS, SOLO_REVEAL_MS, STREAK_STEP,
  broadcastRoom, ensureHost, imageToken, isRunning, optionLabel, publicQuestion, roomEmit, type Answer, type Room,
} from './rooms';
import { connectedPlayers } from '../clock';
import { clock } from './clock';
import { saveGame } from './records';

// Flag quiz: the course of a game. Start → question → answers → reveal → … → results.

clock.define({
  steps: { nextQuestion, revealQuestion },
  isRunning,
  paused: broadcastRoom,
  shift: (room, pausedMs) => { room.questionStartedAt += pausedMs; },
  regrouped: (room) => { ensureHost(room); broadcastRoom(room); },
  resumed: (room) => {
    broadcastRoom(room);
    if (room.phase === 'question') roomEmit(room, 'fq:resumed', { question: publicQuestion(room) });
    // Someone may have left during the pause
    stopWaiting(room);
  },
});

// Nobody waits for the answer of a player who has left
export function stopWaiting(room: Room) {
  const present = connectedPlayers(room);
  if (room.phase === 'question' && !room.paused && present.length > 0 && present.every(p => room.answers.has(p.userId))) {
    clock.schedule(room, 'revealQuestion', 300);
  }
}

export function startGame(room: Room) {
  clock.stop(room);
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
  clock.schedule(room, 'nextQuestion', FIRST_QUESTION_DELAY_MS);
}

function nextQuestion(room: Room) {
  room.index += 1;
  const q = room.questions[room.index];
  if (!q) { void finishGame(room); return; }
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
  clock.schedule(room, 'revealQuestion', q.timeMs + 300);
}

function evaluate(q: Question, value: unknown): { correctness: Correctness; label: string } | null {
  if (hasOptions(q)) {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= q.options!.length) return null;
    const picked = q.options![value]!;
    return { correctness: picked === rightOption(q) ? 'full' : 'wrong', label: optionLabel(picked) };
  }
  if (q.kind === 'trueFalse') {
    if (typeof value !== 'boolean') return null;
    const truth = q.claim === q.code;
    return { correctness: value === truth ? 'full' : 'wrong', label: value ? 'True' : 'False' };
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
    clock.schedule(room, 'revealQuestion', room.solo ? 150 : 600);
  }
}

function revealQuestion(room: Room) {
  if (room.phase !== 'question') return;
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
    name: country.en,
    image: `/api/flags/img/${imageToken(q.code)}`,
    kind: q.kind,
    correctOption: q.options ? q.options.indexOf(rightOption(q)) : null,
    // Only two of them were in the option
    neighbours: q.kind === 'neighbours' ? neighbourCount(q.code) : null,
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
  clock.schedule(room, 'nextQuestion', room.solo ? SOLO_REVEAL_MS : REVEAL_MS);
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
    ? `${hardest.country.en}: ${hardest.correct}/${players.length} knew ${hardest.q.kind === 'neighbours' ? 'its neighbours' : 'this flag'}.`
    : `A flag from ${hardest.country.continent}.`;
  return {
    code: hardest.q.code,
    name: hardest.country.en,
    image: `/api/flags/img/${imageToken(hardest.q.code)}`,
    text: hardest.country.fact ?? fallback,
  };
}

async function finishGame(room: Room) {
  clock.stop(room);
  room.phase = 'over';
  // The timer can run the questions out after everyone has left; that is not a finished game
  const abandoned = connectedPlayers(room).length === 0;
  if (!abandoned) countUsage(`flags_finished_${room.playKind ?? 'solo'}`);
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
    name: countryByCode(q.code).en,
    image: `/api/flags/img/${imageToken(q.code)}`,
    kind: q.kind,
    results: [...room.players.values()].map(p => ({ userId: p.userId, correctness: p.results[i]?.correctness ?? 'none', label: p.results[i]?.label ?? null })),
  }));

  // Solo record: compared with the previous best before saving. Without the answer nothing is called a record.
  let previousBest: number | null = null;
  let newRecord = false;
  const top = standings[0];
  if (room.solo && top && !room.practice) {
    try {
      const best = await pool.query(
        `SELECT MAX(fp.score)::int AS best FROM flag_game_players fp JOIN flag_games g ON g.id = fp.game_id
          WHERE fp.user_id = $1 AND g.solo AND g.level = $2 AND g.question_count = $3`,
        [top.userId, room.settings.level, room.settings.count]
      );
      previousBest = best.rows[0]?.best ?? null;
      newRecord = top.score > (previousBest ?? 0);
    } catch (err) { logger.error({ err }, 'fetching the record failed'); }
  }

  room.lastOver = {
    standings,
    summary,
    fact: factFor(room),
    level: room.settings.level,
    levelLabel: LEVEL_LABEL[room.settings.level],
    count: room.settings.count,
    newRecord,
    previousBest,
    practice: !!room.practice,
  };
  broadcastRoom(room);
  roomEmit(room, 'fq:over', room.lastOver);
  // Practice games are not saved to the statistics or records
  if (!room.practice && !abandoned) saveResults(room, standings).catch(err => logger.error({ err }, 'saving the flag quiz failed'));
}

async function saveResults(room: Room, standings: { userId: number; placement: number }[]) {
  const players = [...room.players.values()];
  if (players.length === 0) return;
  const winner = standings.length > 1 && standings[0]!.placement === 1 && standings[1]!.placement !== 1 ? standings[0]!.userId : null;
  await saveGame(
    { roomCode: room.code, level: room.settings.level, count: room.settings.count, solo: room.solo, winnerId: room.solo ? null : winner },
    players.map(p => ({
      userId: p.userId, score: p.score, correct: p.correct, half: p.half, answered: p.answered, answerMs: p.answerMs,
      placement: standings.find(s => s.userId === p.userId)?.placement ?? players.length,
    })),
  );
}

export function backToLobby(room: Room) {
  clock.stop(room);
  room.practice = null;
  room.phase = 'lobby';
  for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
  for (const p of room.players.values()) p.score = 0;
  broadcastRoom(room);
}
