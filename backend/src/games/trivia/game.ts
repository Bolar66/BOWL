import { countUsage } from '../../usage/counters';
import { logger } from '../../utils/logger';
import { voiceOf } from '../../../../shared/speech';
import { revealSteps, roundsFor, SECRET_CHIPS, TOPICS, type AnswerValue, type Topic } from '../../../../shared/trivia';
import { QUESTIONS } from './questions';
import { endChipsIfReady, startChips } from './chipPhase';
import { chipsAfter, isFull, nextStreak, startersChip } from './chips';
import { schedule, stopClock } from './clock';
import { checkValue, optionsOf, scoreAnswers, solutionOf } from './kinds';
import { settleIfAllAnswered, startOpening } from './openingPhase';
import { addToPot, emptyPots, growPots, settlePot } from './pots';
import { shuffle } from './random';
import { bestTopic, drawQuestion, offerTopics, planKinds, rank } from './rules';
import { getSoloBest, loadSeen, markSeen, saveGame } from './records';
import {
  broadcastRoom, connectedPlayers, currentRound, presentIds, publicChips, publicOffer, publicOpening, publicQuestion, roomEmit, type Room, type Round,
} from './rooms';
import { readingMs, TIMING } from './timing';
import { nextTurn, thereAndBack } from './turns';

// Trivia quiz: the course of a game. Start → the contest for the first turn → chips → topic → question → reveal → chips
// → … → results. The contest and the chips are in openingPhase.ts and chipPhase.ts; a player alone has neither.

const RUNNING = ['starting', 'opening', 'order', 'chips', 'topic', 'question', 'reveal'];
export const isRunning = (room: Room) => RUNNING.includes(room.phase);

// ---------- Pause ----------
export function pauseGame(room: Room, byName: string) {
  if (room.paused || !isRunning(room)) return;
  clearTimeout(room.timer);
  const remainingMs = room.scheduled ? Math.max(0, room.scheduled.dueAt - Date.now()) : 0;
  room.paused = { byName, ready: new Set(), at: Date.now(), remainingMs };
  broadcastRoom(room);
}

export function checkAllReady(room: Room) {
  const paused = room.paused;
  const present = connectedPlayers(room);
  if (!paused || present.length === 0 || !present.every(p => paused.ready.has(p.userId))) return;
  room.paused = null;
  // The clock of the current step moves forward by the length of the pause, so no time is lost
  const pausedMs = Date.now() - paused.at;
  room.startedAt += pausedMs;
  if (room.opening?.greenAt) room.opening.greenAt += pausedMs;
  if (room.scheduled) schedule(room, room.scheduled.fn, paused.remainingMs);
  broadcastRoom(room);
  roomEmit(room, 'tv:resumed', stateOfPhase(room));
  // Someone may have left during the pause
  stopWaiting(room);
}

// Nobody waits for a player who has left, whatever the step is
export function stopWaiting(room: Room) {
  settleIfAllAnswered(room);
  endChipsIfReady(room);
  if (room.offer && !presentIds(room).has(room.offer.chooserId)) pickTopic(room, null, null);
  revealIfAllAnswered(room);
}

// What a player needs to draw the current view, when joining, coming back or after a pause
export function stateOfPhase(room: Room) {
  return {
    opening: room.phase === 'opening' || room.phase === 'order' ? publicOpening(room) : null,
    chips: room.phase === 'chips' ? publicChips(room) : null,
    offer: room.phase === 'topic' ? publicOffer(room) : null,
    question: room.phase === 'question' ? publicQuestion(room) : null,
    reveal: room.phase === 'reveal' ? publicReveal(room) : null,
    over: room.phase === 'over' ? room.lastOver : null,
  };
}

// ---------- The start ----------
// Players who left during a game are not carried over to the next one
function forgetAbsentPlayers(room: Room) {
  for (const p of [...room.players.values()]) if (p.sockets.size === 0) room.players.delete(p.userId);
}

export function startGame(room: Room) {
  stopClock(room);
  forgetAbsentPlayers(room);
  const ids = [...room.players.keys()];
  const count = roundsFor(room.settings.count, ids.length);
  Object.assign(room, {
    phase: 'starting', plan: planKinds(count), index: -1, opening: null, order: ids, turns: [], offer: null, pots: emptyPots(), hidden: [], earned: [],
    chips: null, next: null, rounds: [], lastReveal: null, lastOver: null,
  });
  for (const p of room.players.values()) {
    Object.assign(p, { score: 0, correct: 0, closest: 0, answered: 0, answerMs: 0, streak: 0, boost: 0, secrets: SECRET_CHIPS });
  }

  // There is plenty of time for this before the first question. If it fails, the questions are drawn without knowing
  // what the players have had before.
  loadSeen(ids)
    .then(seen => { room.seen = seen; })
    .catch(err => logger.error({ err }, 'fetching the seen trivia questions failed'));

  room.games += 1;
  room.playKind = ids.length > 1 ? 'friends' : 'solo';
  countUsage(`trivia_started_${room.playKind}`);
  broadcastRoom(room);
  const first = room.games === 1;
  const inMs = ids.length === 1 ? TIMING.soloStart : first ? TIMING.start : TIMING.again;
  roomEmit(room, 'tv:starting', { inMs, first });
  const begin = (order: number[]) => {
    room.order = order;
    room.turns = thereAndBack(order, count / order.length);
    nextRound(room);
  };
  schedule(room, () => (ids.length > 1 ? startOpening(room, order => begin(order.map(o => o.userId))) : begin(ids)), inMs);
}

// ---------- The chips and the topic ----------
const isAlone = (room: Room) => room.players.size === 1;

function nextRound(room: Room) {
  if (!nextTurn(room.turns, presentIds(room))) { void finishGame(room); return; }
  room.index += 1;
  // A player alone has nobody to hide chips from, and would always be the fastest and the last one
  if (isAlone(room)) { openTopics(room); return; }
  const first = room.index === 0;
  const explain = room.games > 1 ? null : first ? 'rules' : room.index === 1 ? 'secret' : null;
  startChips(room, { earned: first ? [startersChip(room.order[0]!)] : room.earned, secret: !first, explain }, () => openTopics(room));
}

function openTopics(room: Room) {
  // Somebody may have left during the chips
  const turn = nextTurn(room.turns, presentIds(room));
  if (!turn) { void finishGame(room); return; }
  room.turns = turn.rest;
  room.offer = {
    topics: offerTopics(TOPICS.filter(t => QUESTIONS[t].length > 0), room.offer?.picked ?? null),
    pots: room.pots,
    chooserId: turn.chooserId,
    picked: null,
  };
  room.next = null;
  room.phase = 'topic';
  room.startedAt = Date.now();
  broadcastRoom(room);
  roomEmit(room, 'tv:topics', publicOffer(room));
  schedule(room, () => pickTopic(room, null, null), TIMING.topic);
}

// The chooser's topic, or one drawn by the bowl when the time runs out or the chooser leaves
export function pickTopic(room: Room, userId: number | null, topic: Topic | null, boost = false) {
  const offer = room.offer;
  if (room.phase !== 'topic' || room.paused || !offer || offer.picked) return;
  if (userId !== null && (userId !== offer.chooserId || !topic || !offer.topics.includes(topic))) return;
  offer.picked = topic ?? shuffle(offer.topics)[0]!;
  const chooser = userId === null ? undefined : room.players.get(userId);
  const raised = boost && chooser ? chooser.boost : 0;
  if (chooser && raised) {
    chooser.boost = 0;
    room.pots = addToPot(room.pots, offer.picked, raised);
  }
  room.next = nextQuestion(room, offer.picked);
  roomEmit(room, 'tv:topicPicked', {
    index: room.index, topic: offer.picked, byUserId: userId, boost: raised, pot: room.pots[offer.picked],
    // The recording is loaded while the ball flies, so that the host can start to read at once
    voice: voiceOf(room.next.text),
  });
  schedule(room, () => askQuestion(room), raised || userId === null ? TIMING.raised : TIMING.picked);
}

// ---------- The question ----------
function nextQuestion(room: Room, topic: Topic) {
  const questions = QUESTIONS[topic];
  // The whole topic has been used in this room: it starts again from the beginning
  if (questions.every(q => room.used.has(q.id))) for (const q of questions) room.used.delete(q.id);
  const question = drawQuestion(questions, room.plan[room.index]!, room.used, room.seen);
  room.used.add(question.id);
  return question;
}

function askQuestion(room: Room) {
  const question = room.next!;
  const first = !room.rounds.some(r => r.question.kind === question.kind);
  // Counted when it is asked, so that also the questions of an unfinished game are remembered
  markSeen(connectedPlayers(room).map(p => p.userId), question.id)
    .catch(err => logger.error({ err }, 'saving a seen trivia question failed'));
  room.rounds[room.index] = {
    question,
    first,
    options: optionsOf(question),
    timeMs: TIMING.answer[question.kind],
    cluesShown: 1,
    answers: new Map(),
    results: new Map(),
    pot: room.pots[question.topic],
    chooserId: room.offer?.chooserId ?? null,
    potResult: null,
  };
  room.phase = 'question';
  room.startedAt = Date.now() + readingMs(question.text, question.kind, first, isAlone(room));
  broadcastRoom(room);
  roomEmit(room, 'tv:question', publicQuestion(room));
  waitForAnswers(room);
}

// The reveal comes when the time runs out. In a question with clues the next clue comes first, and it is sent only
// when it is its turn.
function waitForAnswers(room: Room) {
  const { question, timeMs, cluesShown } = currentRound(room)!;
  const until = (ms: number) => room.startedAt + ms - Date.now();
  if (question.kind === 'clues' && cluesShown < question.clues.length) schedule(room, () => showNextClue(room), until((timeMs / question.clues.length) * cluesShown));
  else schedule(room, () => revealQuestion(room), until(timeMs) + TIMING.grace);
}

function showNextClue(room: Room) {
  const round = currentRound(room);
  if (room.phase !== 'question' || round?.question.kind !== 'clues') return;
  round.cluesShown += 1;
  roomEmit(room, 'tv:clue', { index: room.index, clues: round.question.clues.slice(0, round.cluesShown) });
  waitForAnswers(room);
}

export function submitAnswer(room: Room, userId: number, index: number, value: AnswerValue) {
  const round = currentRound(room);
  if (room.phase !== 'question' || room.paused || index !== room.index || !round) return;
  if (!room.players.has(userId) || round.answers.has(userId)) return;
  // The question is still being read. The clocks of the devices follow the clock of the server closely but not exactly.
  if (Date.now() < room.startedAt - TIMING.grace) return;
  const elapsedMs = Math.max(0, Date.now() - room.startedAt);
  const checked = checkValue(round.question, round.options, value);
  if (checked === null || elapsedMs > round.timeMs + TIMING.grace) return;
  round.answers.set(userId, { value: checked, elapsedMs });
  // The others are told that and when a player answered, but the answer itself only at the reveal
  roomEmit(room, 'tv:answered', { userId, elapsedMs });
  revealIfAllAnswered(room);
}

function revealIfAllAnswered(room: Room) {
  const present = connectedPlayers(room);
  const answers = currentRound(room)?.answers;
  if (room.phase !== 'question' || room.paused || !answers || present.length === 0) return;
  if (present.every(p => answers.has(p.userId))) schedule(room, () => revealQuestion(room), TIMING.allAnswered);
}

// ---------- The reveal ----------
function publicResults(room: Room, round: Round) {
  return [...room.players.values()].map(p => ({
    userId: p.userId,
    value: round.answers.get(p.userId)?.value ?? null,
    ...(round.results.get(p.userId) ?? { points: 0, bonus: 0, correct: false, closest: false }),
    pot: round.potResult?.gains.get(p.userId) ?? 0,
  }));
}

// The question with its answer: only after the reveal
function answeredQuestion(room: Room, round: Round, index: number) {
  const { question: q, options } = round;
  return {
    index,
    topic: q.topic,
    kind: q.kind,
    text: q.text,
    options,
    stick: q.kind === 'number' ? q.stick : null,
    ends: q.kind === 'order' ? q.ends : null,
    clues: q.kind === 'clues' ? q.clues : null,
    solution: solutionOf(q, options),
    // The numbers behind the correct order, from the first to the last
    values: q.kind === 'order' ? { numbers: q.items.map(i => i.value), format: q.format } : null,
    fact: q.fact ?? null,
    sources: q.sources,
    pot: {
      size: round.pot,
      chooserId: round.chooserId,
      outcome: round.potResult?.outcome ?? 'kept',
      // The secret chips that came out. One that stays in the pot is not told to anyone.
      secrets: (round.potResult?.opened ?? []).map(({ userId, value }) => ({ userId, value })),
    },
    results: publicResults(room, round),
  };
}

// How long ago it started tells a player who comes back where the show is
const publicReveal = (room: Room) => room.lastReveal && { ...room.lastReveal, elapsedMs: Date.now() - room.startedAt };

function revealQuestion(room: Room) {
  const round = currentRound(room);
  if (room.phase !== 'question' || !round) return;
  const alone = isAlone(room);
  const { topic, kind } = round.question;
  round.results = scoreAnswers(round.question, round.options, round.answers, { timeMs: round.timeMs, alone });
  round.potResult = settlePot(round.pot, room.hidden.filter(c => c.topic === topic), round.chooserId, round.results, alone);
  room.pots = growPots(room.pots, topic, round.potResult.outcome);
  const { opened } = round.potResult;
  room.hidden = room.hidden.filter(c => !opened.includes(c));
  for (const [userId, result] of round.results) {
    const p = room.players.get(userId);
    if (!p) continue;
    p.score += result.points + (round.potResult.gains.get(userId) ?? 0);
    p.answered += 1;
    p.answerMs += round.answers.get(userId)!.elapsedMs;
    if (result.correct) p.correct += 1;
    if (result.closest) p.closest += 1;
  }
  const boosts = rewardFullAnswers(room, new Map([...round.answers].filter(([userId]) => isFull(round.results.get(userId), kind, alone))));
  const last = !nextTurn(room.turns, presentIds(room));
  const steps = revealSteps({ kind, alone, last, potSize: round.pot, outcome: round.potResult.outcome, secrets: opened.length, boosts: boosts.length, fact: round.question.fact?.length });
  const nextInMs = steps.end * TIMING.revealPace;
  room.phase = 'reveal';
  room.startedAt = Date.now();
  room.lastReveal = { ...answeredQuestion(room, round, room.index), boosts, alone, last, nextInMs };
  broadcastRoom(room);
  roomEmit(room, 'tv:reveal', publicReveal(room));
  schedule(room, () => nextRound(room), nextInMs);
}

// The streaks go on or break, and the chips of the next break are given. Returns the boosts that were gained.
function rewardFullAnswers(room: Room, full: ReadonlyMap<number, { elapsedMs: number }>) {
  const boosts: { userId: number; value: number }[] = [];
  for (const p of room.players.values()) {
    const { streak, boost, gained } = nextStreak(p, full.has(p.userId), room.turns.includes(p.userId));
    Object.assign(p, { streak, boost });
    if (gained) boosts.push({ userId: p.userId, value: gained });
  }
  const scores = new Map(connectedPlayers(room).map(p => [p.userId, p.score]));
  room.earned = chipsAfter(full, scores, (room.index + 1) % room.order.length === 0);
  return boosts;
}

// ---------- The end ----------
async function finishGame(room: Room) {
  stopClock(room);
  room.phase = 'over';
  // The timer can run the questions out after everyone has left; that is not a finished game
  const abandoned = connectedPlayers(room).length === 0;
  // The host may start the next game while the database is answering, so this game's rounds are kept here
  const { rounds } = room;
  if (!abandoned) countUsage(`trivia_finished_${room.playKind ?? 'solo'}`);

  const ranked = rank([...room.players.values()]);
  const standings = ranked.map(({ userId, username, avatarEmoji, avatarColor, avatarImage, score, correct, closest, placement }) => ({
    userId, username, avatarEmoji, avatarColor, avatarImage, score, correct, closest, placement,
    bestTopic: bestTopic(rounds.map(r => ({ topic: r.question.topic, points: r.results.get(userId)?.points ?? 0 }))),
  }));
  const winners = standings.filter(s => s.placement === 1);
  const top = standings[0];

  // Solo record: compared with the previous best before saving. Without the answer nothing is called a record.
  let previousBest: number | null = null;
  let newRecord = false;
  if (room.solo && top) {
    try {
      previousBest = await getSoloBest(top.userId, rounds.length);
      newRecord = top.score > (previousBest ?? 0);
    } catch (err) { logger.error({ err }, 'fetching the trivia record failed'); }
  }

  if (room.phase === 'over' && room.rounds === rounds) {
    room.lastOver = {
      standings,
      summary: rounds.map((round, i) => answeredQuestion(room, round, i)),
      count: rounds.length,
      newRecord,
      previousBest,
    };
    broadcastRoom(room);
    roomEmit(room, 'tv:over', room.lastOver);
  }

  if (abandoned || !top) return;
  try {
    await saveGame({
      roomCode: room.code,
      solo: room.solo,
      count: rounds.length,
      winnerId: ranked.length > 1 && winners.length === 1 ? top.userId : null,
    }, ranked);
  } catch (err) { logger.error({ err }, 'saving the trivia game failed'); }
}

export function backToLobby(room: Room) {
  stopClock(room);
  forgetAbsentPlayers(room);
  Object.assign(room, { phase: 'lobby', offer: null, rounds: [], index: -1 });
  for (const p of room.players.values()) p.score = 0;
  broadcastRoom(room);
}
