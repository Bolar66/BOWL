import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { solutionOf } from '../../src/games/trivia/kinds';
import { rooms } from '../../src/games/trivia/rooms';
import { TIMING } from '../../src/games/trivia/timing';
import { said, voiceOf } from '../../../shared/speech';
import { SECRET_CHIPS, TOPICS, type AnswerValue, type OpeningKind, type QuestionKind } from '../../../shared/trivia';
import { closeAllSockets, connectAs, expectNoEvent, sleep, startServer, tokenFor, waitFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));
vi.mock('../../src/games/trivia/questions', async () => ({ QUESTIONS: (await import('./triviaBank')).QUESTIONS }));

const NS = '/trivia';
const REAL_TIMING = structuredClone(TIMING);

// The same player makes more rooms here than one may in ten minutes. The limit has its own tests (unit/createGuard.test.ts).
vi.mock('../../src/realtime/createGuard', async load => ({ ...await load<object>(), allowRoomCreation: () => true }));

let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ url, close } = await startServer());
});
beforeEach(() => {
  poolMock.query.mockReset().mockImplementation(defaultQuery);
  // Short waits, but the players still have their full time to choose and answer. The contest and the chips pass by
  // quickly unless a test is about them.
  Object.assign(TIMING, structuredClone(REAL_TIMING), {
    start: 30, again: 30, soloStart: 30, picked: 10, raised: 10, readingPace: 0, allAnswered: 10, revealPace: 0.005, grace: 40,
    openingIntro: { guess: 0, buzzer: 0, luck: 0 }, order: { guess: 10, buzzer: 10, luck: 10 }, rules: 0, secretRules: 0,
    look: 0, guess: 20, green: [5, 10], press: 20, luck: 20, earnedChips: 20, secretChips: 20, lastSecrets: 20,
  });
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

async function join(socket: Socket, roomCode: string) {
  const state = waitFor(socket, 'tv:state');
  socket.emit('tv:join', { roomCode });
  return state;
}

async function createRoom(host: Socket, solo = false): Promise<string> {
  const { roomCode } = await host.emitWithAck('tv:create', { solo });
  await join(host, roomCode);
  return roomCode;
}

// The same short time for every kind of question
function answerTime(ms: number) {
  for (const kind of Object.keys(TIMING.answer) as QuestionKind[]) TIMING.answer[kind] = ms;
  TIMING.grace = 20;
}

// The tests look up the correct answer from the server's memory, because the players are not told it
function rightAnswer(roomCode: string, index: number): AnswerValue {
  const { question, options } = rooms.get(roomCode)!.rounds[index]!;
  return solutionOf(question, options);
}
function wrongAnswer(roomCode: string, index: number): AnswerValue {
  const { question, options } = rooms.get(roomCode)!.rounds[index]!;
  const solution = solutionOf(question, options);
  if (question.kind === 'number') return question.stick.min;
  if (question.kind === 'order') return [...(solution as number[])].reverse();
  if (question.kind === 'pick') return [0, 1, 2, 3, 4, 5].filter(i => !(solution as number[]).includes(i));
  return typeof solution === 'boolean' ? !solution : ((solution as number) + 1) % 4;
}

async function twoPlayers() {
  const host = await connectAs(url, 1, 'Ville', NS);
  const roomCode = await createRoom(host);
  const guest = await connectAs(url, 2, 'Matti', NS);
  await join(guest, roomCode);
  return { host, guest, roomCode };
}

// Starts a game and answers as each player decides. Returns everything that the first player was sent.
async function playGame(sockets: Socket[], count: number, answerOf: (player: number, index: number) => AnswerValue) {
  const log = { topics: [] as any[], questions: [] as any[], reveals: [] as any[], dropped: [] as any[] };
  const over = waitFor(sockets[0]!, 'tv:over', () => true, 25_000);
  sockets[0]!.on('tv:topics', d => log.topics.push(d));
  sockets[0]!.on('tv:question', d => log.questions.push(d));
  sockets[0]!.on('tv:reveal', d => log.reveals.push(d));
  sockets[0]!.on('tv:chipDropped', d => log.dropped.push({ ...d, before: log.topics.length }));
  sockets.forEach((socket, i) => {
    // Everyone tries to choose; the server accepts only the one whose turn it is
    socket.on('tv:topics', d => socket.emit('tv:pickTopic', { topic: d.topics[0] }));
    socket.on('tv:question', q => socket.emit('tv:answer', { index: q.index, value: answerOf(i, q.index) }));
  });
  sockets[0]!.emit('tv:start', { settings: { count } });
  return { ...log, over: await over };
}

const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO trivia_games/.test(sql)).map(([, params]) => params as any[]);

describe('trivia quiz: what the host remembers', () => {
  // Matti (2) has won the latest games of the two
  const past = (games: number) => Array.from({ length: games }, (_, i) => [1, 2].map(id => ({ id: 100 - i, solo: false, user_id: id, placement: 3 - id, score: id * 100 }))).flat();
  const remembers = (games: number) => poolMock.query.mockImplementation(async (sql: string, params?: unknown[]) =>
    (/SELECT g\.id, g\.solo/.test(sql) ? { rows: past(games), rowCount: games * 2 } : defaultQuery(sql, params)));

  it('the opening waits for the story, and the end tells what the win means', async () => {
    remembers(3);
    Object.assign(TIMING, { start: 60, again: 60, readingPace: 0.1 });
    const { host, guest, roomCode } = await twoPlayers();
    const story = waitFor(guest, 'tv:story');
    const opening = waitFor(guest, 'tv:opening');
    const from = Date.now();
    const game = playGame([host, guest], 10, (player, index) => (player === 0 ? rightAnswer : wrongAnswer)(roomCode, index));
    expect(await story).toMatchObject({ kind: 'streak', winnerId: 2, loserId: 1, count: 3 });
    await opening;
    expect(Date.now() - from).toBeGreaterThan(60 + said('story-rivals') * 0.1 - 20);
    TIMING.readingPace = 0;
    expect((await game).over.story).toEqual({ kind: 'revenge', winnerId: 1, loserId: 2, count: 3 });
  });

  it('a slow database does not make the players wait', async () => {
    Object.assign(TIMING, { start: 60, story: 20 });
    poolMock.query.mockImplementation(async (sql: string, params?: unknown[]) => {
      if (!/SELECT g\.id, g\.solo/.test(sql)) return defaultQuery(sql, params);
      await new Promise(done => { setTimeout(done, 40); });
      return { rows: past(4), rowCount: 8 };
    });
    const { host, guest } = await twoPlayers();
    const quiet = expectNoEvent(guest, 'tv:story', 200);
    const opening = waitFor(guest, 'tv:opening');
    host.emit('tv:start', {});
    await opening;
    await quiet;
  });
});

describe('trivia quiz: a whole game', () => {
  it('two players play ten questions from the start to the saved result', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    const { topics, questions, reveals, dropped, over } = await playGame([host, guest], 10, (player, index) =>
      (player === 0 ? rightAnswer : wrongAnswer)(roomCode, index));

    expect(questions.map(q => q.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(questions.every(q => q.total === 10)).toBe(true);
    expect(reveals).toHaveLength(10);

    // All topics but the previous one rise from the bowl, and the question is about the chosen one
    for (const [i, offer] of topics.entries()) {
      expect(new Set(offer.topics).size).toBe(TOPICS.length - (i === 0 ? 0 : 1));
      expect(questions[i].topic).toBe(offer.topics[0]);
    }
    // The turns go there and back, so both choose five times
    const [a, b] = [topics[0].chooserId, topics[1].chooserId];
    expect([a, b].sort()).toEqual([1, 2]);
    expect(topics.map(t => t.chooserId)).toEqual([a, b, b, a, a, b, b, a, a, b]);

    // The pots start empty. Before every choice they hold what they have grown and the chips that were dropped.
    const pots = Object.fromEntries(TOPICS.map(t => [t, 0]));
    for (const [i, offer] of topics.entries()) {
      for (const d of dropped.filter(x => x.before === i)) pots[d.topic] += d.value;
      expect(offer.pots).toEqual(pots);
      for (const t of TOPICS) pots[t] = t === questions[i].topic ? 0 : Math.max(pots[t]!, Math.min(200, pots[t]! + 20));
    }
    // The starter had the first chip, then the only one who answers right was always the fastest, and the other one was
    // in the last place after every lap but the last
    expect(dropped[0]).toMatchObject({ userId: a, value: 40, before: 0 });
    expect(dropped.filter(d => d.value === 20).map(d => [d.userId, d.before])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(before => [1, before]));
    expect(dropped.filter(d => d.value === 60).map(d => [d.userId, d.before])).toEqual([2, 4, 6, 8].map(before => [2, before]));

    // Every kind of question was played, and none of them carries the answer in any field
    expect(new Set(questions.map(q => q.kind)).size).toBe(6);
    for (const q of questions) {
      expect(Object.keys(q).sort()).toEqual(['at', 'chooserId', 'clues', 'ends', 'first', 'index', 'kind', 'options', 'pot', 'remainingMs', 'stick', 'text', 'timeMs', 'topic', 'total']);
      if (q.kind === 'clues') expect(q.clues).toEqual(['Vaikea vihje']);
    }

    // The first player always knows: wins the pot on the own turns, and steals it on the other's turns
    for (const [i, { pot, results }] of reveals.entries()) {
      expect(pot).toEqual({ size: topics[i].pots[questions[i].topic], chooserId: topics[i].chooserId, outcome: pot.chooserId === 1 ? 'won' : 'stolen', secrets: [] });
      expect(results.map((r: any) => r.pot)).toEqual([pot.size, 0]);
    }

    // The points and pots of the reveals add up to the final result
    const total = (userId: number) => reveals.map(r => r.results.find((x: any) => x.userId === userId)).reduce((sum, r) => sum + r.points + r.pot, 0);
    expect(over.standings.map((s: any) => [s.userId, s.placement, s.score])).toEqual([[1, 1, total(1)], [2, 2, total(2)]]);
    expect(over.standings[0]).toMatchObject({ correct: 10, closest: questions.filter(q => q.kind === 'number').length });
    expect(over.standings[1]).toMatchObject({ score: 0, correct: 0, closest: 0, bestTopic: null });
    expect(over.summary.map((s: any) => s.text)).toEqual(questions.map(q => q.text));

    // The game and both players are saved in one go, with the winner and the questions
    await vi.waitFor(() => expect(saved()).toHaveLength(1));
    const [code, count, solo, winner, userIds, scores] = saved()[0]!;
    expect([code, count, solo, winner, userIds, scores]).toEqual([roomCode, 10, false, 1, [1, 2], [total(1), 0]]);
    // Each question was counted for both players, also for the draws of their later games
    const counted = poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO trivia_seen/.test(sql)).map(([, params]) => params);
    expect(counted).toEqual(rooms.get(roomCode)!.rounds.map(round => [[1, 2], round.question.id]));
    expect(countedUsage()).toEqual(['trivia_started_friends', 'trivia_finished_friends']);
  }, 30_000);

  it('a solo game is compared with the previous record', async () => {
    poolMock.query.mockImplementation(async (sql, params) =>
      /MAX\(p\.score\)/.test(sql) ? { rows: [{ best: 700 }], rowCount: 1 } : defaultQuery(sql, params));
    const player = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(player, true);
    const quiet = Promise.all(['tv:opening', 'tv:order', 'tv:chips'].map(event => expectNoEvent(player, event, 1_000)));
    const { topics, reveals, dropped, over } = await playGame([player], 10, (_player, index) => rightAnswer(roomCode, index));
    await quiet;

    // Alone the player always chooses. There is no contest and there are no chips, but the streaks give boosts.
    expect(topics).toHaveLength(10);
    expect(topics.every(t => t.chooserId === 1)).toBe(true);
    expect(dropped).toEqual([]);
    expect(reveals.flatMap((r, i) => r.boosts.map((b: any) => [i, b.value]))).toEqual([[2, 60], [4, 100], [7, 60]]);
    expect(over).toMatchObject({ newRecord: true, previousBest: 700 });
    // An exact guess gives the full 150, although nobody was farther away
    expect(over.summary.filter((s: any) => s.kind === 'number').every((s: any) => s.results[0].points === 150)).toBe(true);
    await vi.waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]!.slice(2, 4)).toEqual([true, null]);
  }, 30_000);

  it('questions that the players have had before come last', async () => {
    // Everything except the number guesses is familiar to one of the two players
    const familiar = TOPICS.flatMap(topic => ['choice', 'order', 'pick', 'clues', 'trueFalse'].flatMap(kind =>
      [1, 2, 3].map(n => ({ question_id: `${topic}/${kind}-${n}`, players: 1, times: 1 }))));
    poolMock.query.mockImplementation(async (sql, params) =>
      /FROM trivia_seen/.test(sql) ? { rows: familiar, rowCount: familiar.length } : defaultQuery(sql, params));
    const { host, guest, roomCode } = await twoPlayers();
    const { questions } = await playGame([host, guest], 10, (_player, index) => rightAnswer(roomCode, index));
    expect(poolMock.query.mock.calls.find(([sql]) => /FROM trivia_seen/.test(sql))![1]).toEqual([[1, 2]]);

    // A topic gives its three new questions first
    const times = new Map<string, number>();
    for (const q of questions) {
      const earlier = times.get(q.topic) ?? 0;
      expect(q.kind === 'number').toBe(earlier < 3);
      times.set(q.topic, earlier + 1);
    }
    expect(new Set(rooms.get(roomCode)!.rounds.map(round => round.question.id)).size).toBe(10);
  }, 30_000);
});

describe('trivia quiz: choosing the topic', () => {
  it('only the player whose turn it is can choose, and only an offered topic', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    host.emit('tv:start', {});
    const offer = await waitFor(host, 'tv:topics');
    const [chooser, other] = offer.chooserId === 1 ? [host, guest] : [guest, host];
    const quiet = expectNoEvent(host, 'tv:topicPicked', 200);
    other.emit('tv:pickTopic', { topic: offer.topics[0] });
    chooser.emit('tv:pickTopic', { topic: 'cooking' });
    await quiet;

    const picked = waitFor(other, 'tv:topicPicked');
    chooser.emit('tv:pickTopic', { topic: offer.topics[2] });
    const { voice, ...told } = await picked;
    expect(told).toMatchObject({ index: 0, topic: offer.topics[2], byUserId: offer.chooserId, boost: 0, pot: offer.pots[offer.topics[2]] });
    const question = await waitFor(other, 'tv:question');
    expect(question.topic).toBe(offer.topics[2]);
    // The recording of the question can be loaded beforehand
    expect(voice).toBe(voiceOf(question.text));

    // The same topic rests on the next round
    const next = waitFor(host, 'tv:topics');
    for (const s of [host, guest]) s.emit('tv:answer', { index: 0, value: rightAnswer(roomCode, 0) });
    const { topics, chooserId } = await next;
    expect(topics).not.toContain(offer.topics[2]);
    const stillQuiet = expectNoEvent(host, 'tv:topicPicked', 200);
    (chooserId === 1 ? host : guest).emit('tv:pickTopic', { topic: offer.topics[2] });
    await stillQuiet;
  });

  it('the bowl draws the topic when the time runs out', async () => {
    TIMING.topic = 60;
    const { host } = await twoPlayers();
    const picked = waitFor(host, 'tv:topicPicked');
    host.emit('tv:start', {});
    const offer = await waitFor(host, 'tv:topics');
    const { byUserId, topic } = await picked;
    expect(byUserId).toBeNull();
    expect(offer.topics).toContain(topic);
  });

  it('nobody waits for a chooser who left', async () => {
    const { host, guest } = await twoPlayers();
    host.emit('tv:start', {});
    const offer = await waitFor(host, 'tv:topics');
    const [chooser, other] = offer.chooserId === 1 ? [host, guest] : [guest, host];
    const picked = waitFor(other, 'tv:topicPicked', () => true, 1_000);
    chooser.disconnect();
    expect((await picked).byUserId).toBeNull();
  });
});

describe('trivia quiz: who starts', () => {
  // The next game of the room begins with this contest
  async function startWith(kind: OpeningKind, players: Socket[], roomCode: string) {
    rooms.get(roomCode)!.openingsLeft = [kind];
    const opening = waitFor(players[0]!, 'tv:opening');
    players[0]!.emit('tv:start', {});
    return opening;
  }

  it('the closest guess of the balls starts, and nobody sees the guesses before that', async () => {
    TIMING.guess = 5_000;
    const { host, guest, roomCode } = await twoPlayers();
    const opening = await startWith('guess', [host, guest], roomCode);
    expect(opening).toMatchObject({ kind: 'guess', answered: [], order: null, timeMs: 5_000 });
    const [mark, order, chips] = [waitFor(guest, 'tv:openingAnswered'), waitFor(guest, 'tv:order'), waitFor(guest, 'tv:chips')];
    host.emit('tv:openingAnswer', { value: opening.balls + 6 });
    host.emit('tv:openingAnswer', { value: opening.balls }); // the first guess counts
    expect(await mark).toMatchObject({ userId: 1 });
    expect((await join(guest, roomCode)).opening).toMatchObject({ kind: 'guess', answered: [1], order: null });
    guest.emit('tv:openingAnswer', { value: 41 }); // not on the stick
    guest.emit('tv:openingAnswer', { value: opening.balls - 2 });
    expect((await order).order).toEqual([{ userId: 2, value: opening.balls - 2 }, { userId: 1, value: opening.balls + 6 }]);
    // The starter drops the first chip, and nobody hides anything yet
    expect(await chips).toMatchObject({ index: 0, total: 10, earned: [{ userId: 2, value: 40, reason: 'start' }], secret: false });
    expect((await waitFor(guest, 'tv:topics')).chooserId).toBe(2);
  });

  it('one who presses before the green light goes last', async () => {
    Object.assign(TIMING, { green: [300, 300], press: 5_000 });
    const { host, guest, roomCode } = await twoPlayers();
    expect(await startWith('buzzer', [host, guest], roomCode)).toMatchObject({ kind: 'buzzer', balls: null, green: false });
    const order = waitFor(host, 'tv:order');
    host.emit('tv:openingAnswer', { value: 1 });
    await waitFor(guest, 'tv:green');
    await sleep(150);
    guest.emit('tv:openingAnswer', { value: 140 });
    expect((await order).order).toEqual([{ userId: 2, value: 140 }, { userId: 1, value: -1 }]);
  });

  it('the draw needs no answers, and the contests change from game to game', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    const order = waitFor(guest, 'tv:order');
    await startWith('luck', [host, guest], roomCode);
    expect((await order).order.map((o: any) => o.userId).sort()).toEqual([1, 2]);
    expect(rooms.get(roomCode)!.openingsLeft).toEqual([]);
  });

  it('nobody waits for a player who leaves in the middle of the contest', async () => {
    TIMING.guess = 20_000;
    const { host, guest, roomCode } = await twoPlayers();
    const { balls } = await startWith('guess', [host, guest], roomCode);
    const order = waitFor(host, 'tv:order', () => true, 1_500);
    host.emit('tv:openingAnswer', { value: balls });
    guest.disconnect();
    expect((await order).order[0].userId).toBe(1);
  });
});

describe('trivia quiz: chips', () => {
  // Two players who always choose the first topic, up to the first break where secret chips can be hidden
  async function firstBreak(answers: [boolean, boolean]) {
    const { host, guest, roomCode } = await twoPlayers();
    const sockets = [host, guest];
    sockets.forEach((s, i) => {
      s.on('tv:topics', d => s.emit('tv:pickTopic', { topic: d.topics[0] }));
      s.on('tv:question', q => s.emit('tv:answer', { index: q.index, value: (answers[i] ? rightAnswer : wrongAnswer)(roomCode, q.index) }));
      // The first chip comes before the time for the secret ones is made long
      s.on('tv:order', () => { Object.assign(TIMING, { earnedChips: 20 }); });
    });
    const chips = waitFor(host, 'tv:chips', d => d.secret);
    host.on('tv:reveal', () => { Object.assign(TIMING, { earnedChips: 5_000, secretChips: 5_000 }); });
    host.emit('tv:start', {});
    return { host, guest, roomCode, chips: await chips };
  }

  it('an earned chip goes to a pot in the open, and only from its owner', async () => {
    const { host, guest, chips } = await firstBreak([true, false]);
    expect(chips.earned).toEqual([{ userId: 1, value: 20, reason: 'fastest' }]);
    const quiet = expectNoEvent(host, 'tv:chipDropped', 200);
    guest.emit('tv:chip', { topic: 'food', value: 20, secret: false });
    host.emit('tv:chip', { topic: 'food', value: 60, secret: false });
    host.emit('tv:chipsDone'); // not before the earned chip has been dropped
    await quiet;
    const dropped = waitFor(guest, 'tv:chipDropped');
    host.emit('tv:chip', { topic: 'food', value: 20, secret: false });
    expect(await dropped).toMatchObject({ userId: 1, topic: 'food', value: 20, pots: { ...chips.pots, food: chips.pots.food + 20 } });
    // The game goes on when nobody has anything to add
    const topics = waitFor(guest, 'tv:topics');
    for (const s of [host, guest]) s.emit('tv:chipsDone');
    expect((await topics).pots.food).toBe(chips.pots.food + 20);
  });

  it('the break gets shorter when the last earned chip has been dropped', async () => {
    const { host, guest, chips } = await firstBreak([true, false]);
    expect(chips.timeMs).toBe(5_000);
    Object.assign(TIMING, { secretChips: 50, lastSecrets: 150 });
    const [dropped, topics] = [waitFor(guest, 'tv:chipDropped'), waitFor(guest, 'tv:topics', () => true, 1_500)];
    host.emit('tv:chip', { topic: 'food', value: 20, secret: false });
    const { timeMs, remainingMs } = await dropped;
    expect(timeMs).toBeLessThan(1_500);
    expect(remainingMs).toBeLessThanOrEqual(150);
    // Nobody hides a chip, and the topics still come soon
    await topics;
  });

  it('everyone is told who has nothing to add', async () => {
    const { host, guest } = await firstBreak([true, false]);
    const told = waitFor(host, 'tv:chipsDone');
    guest.emit('tv:chipsDone');
    expect(await told).toMatchObject({ userId: 2 });
  });

  it('others are told only who hid a secret chip, until somebody wins the pot', async () => {
    const { host, guest, roomCode, chips } = await firstBreak([true, false]);
    host.emit('tv:chip', { topic: 'food', value: 20, secret: false });
    const seen: unknown[] = [];
    host.onAny((_event, data) => seen.push(data));
    const [told, hand] = [waitFor(host, 'tv:chipHidden'), waitFor(guest, 'tv:hand')];
    const previous = rooms.get(roomCode)!.rounds[0]!.question.topic;
    // Any topic that can be chosen next
    const topic = TOPICS.find(t => t !== previous)!;
    guest.emit('tv:chip', { topic, value: 60, secret: true });
    guest.emit('tv:chip', { topic, value: 40, secret: true }); // only one in a break
    // Nothing else is told, only when it happened
    expect(await told).toEqual({ userId: 2, at: expect.any(Number) });
    expect(await hand).toEqual({ secrets: [20, 40], hidden: [{ topic, value: 60 }] });

    // Also a player who opens the page again sees only the own chips, and how many the others have left
    const state = await join(host, roomCode);
    expect(state.hand).toEqual({ secrets: [...SECRET_CHIPS], hidden: [] });
    expect(state.players.map((p: any) => p.secrets)).toEqual([3, 2]);
    expect(state.chips).toMatchObject({ secret: true, hid: [2], done: [], earned: [] });
    expect((await join(guest, roomCode)).hand.hidden).toEqual([{ topic, value: 60 }]);

    // The next chooser takes that topic, and the player who knew gets the pot with the secret chip in it
    for (const s of [host, guest]) { s.off('tv:topics'); s.on('tv:topics', () => s.emit('tv:pickTopic', { topic })); }
    const [offer, reveal] = [waitFor(host, 'tv:topics'), waitFor(host, 'tv:reveal')];
    host.emit('tv:chipsDone');
    const size = (await offer).pots[topic];
    expect(size).toBe(chips.pots[topic] + (topic === 'food' ? 20 : 0));
    const before = JSON.stringify(seen.filter((d: any) => !d?.solution));
    expect(before).not.toMatch(/"hidden":\[\{/);
    const { pot, results } = await reveal;
    expect(pot).toMatchObject({ size, secrets: [{ userId: 2, value: 60 }] });
    expect(results.map((r: any) => r.pot)).toEqual([size + 60, 0]);
    expect(rooms.get(roomCode)!.hidden).toEqual([]);
  });

  it('a boost raises the pot of an own topic once', async () => {
    const player = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(player, true);
    const picked: any[] = [];
    player.on('tv:topicPicked', d => picked.push(d));
    // Offered every time, but there is nothing to add before the third right answer
    player.on('tv:topics', d => player.emit('tv:pickTopic', { topic: d.topics[0], boost: true }));
    player.on('tv:question', q => player.emit('tv:answer', { index: q.index, value: rightAnswer(roomCode, q.index) }));
    const question = waitFor(player, 'tv:question', q => q.index === 3, 8_000);
    const told = waitFor(player, 'tv:room', d => d.players[0].boost === 60, 8_000);
    const later = waitFor(player, 'tv:topicPicked', d => d.index === 4, 8_000);
    player.emit('tv:start', {});
    await told;
    expect((await question).pot).toBe(picked[3].pot);
    await later;
    expect(picked.map(p => p.boost)).toEqual([0, 0, 0, 60, 0]);
  });
});

describe('trivia quiz: equal turns', () => {
  it('when a player leaves for good, the others still choose equally often', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    const third = await connectAs(url, 3, 'Liisa', NS);
    await join(third, roomCode);
    third.on('tv:question', q => { if (q.index === 2) third.disconnect(); });
    const { topics, over } = await playGame([host, guest, third], 10, (_player, index) => rightAnswer(roomCode, index));
    const times = (id: number) => topics.filter(t => t.chooserId === id).length;
    expect([times(1), times(2)]).toEqual([4, 4]);
    expect(times(3)).toBeLessThanOrEqual(1);
    expect(over.count).toBe(topics.length);
    // The length that is shown follows who is there
    expect([topics[0].total, topics[topics.length - 1].total]).toEqual([12, topics.length]);
  }, 30_000);
});

describe('trivia quiz: answering', () => {
  // The first question of a game, with the correct answer
  async function firstQuestion(host: Socket, sockets: Socket[]) {
    for (const s of sockets) s.on('tv:topics', d => s.emit('tv:pickTopic', { topic: d.topics[0] }));
    host.emit('tv:start', {});
    return waitFor(host, 'tv:question');
  }

  it('the first answer counts, and the others see only that it was given', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    await firstQuestion(host, [host, guest]);
    const [right, wrong] = [rightAnswer(roomCode, 0), wrongAnswer(roomCode, 0)];
    const seen: any[] = [];
    guest.on('tv:answered', d => seen.push(d));
    const mark = waitFor(guest, 'tv:answered');
    host.emit('tv:answer', { index: 0, value: wrong });
    host.emit('tv:answer', { index: 0, value: right });
    expect(Object.keys(await mark).sort()).toEqual(['at', 'elapsedMs', 'userId']);

    // The player's own answer comes back when the page is opened again; the others get nothing of it
    expect((await join(host, roomCode)).myAnswer).toEqual(wrong);
    const guestState = await join(guest, roomCode);
    expect(guestState.myAnswer).toBeNull();
    expect(JSON.stringify(guestState)).not.toMatch(/solution|sources/);

    const reveal = waitFor(host, 'tv:reveal');
    guest.emit('tv:answer', { index: 0, value: right });
    const { results, solution } = await reveal;
    expect(solution).toEqual(right);
    expect(results.find((r: any) => r.userId === 1)).toMatchObject({ correct: false });
    expect(results.find((r: any) => r.userId === 2)).toMatchObject({ correct: true });
    expect(seen.filter(d => d.userId === 1)).toHaveLength(1);
  });

  it('impossible answers and answers to another question are ignored', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    await firstQuestion(host, [host, guest]);
    const quiet = expectNoEvent(guest, 'tv:answered', 250);
    for (const value of [-1, 1e9, Number.MAX_VALUE, '1', null, [], [0, 0], {}]) host.emit('tv:answer', { index: 0, value });
    host.emit('tv:answer', { index: 1, value: wrongAnswer(roomCode, 0) });
    await quiet;
  });

  it('an unanswered question gives nothing, and the game goes on', async () => {
    answerTime(90);
    const { host, guest } = await twoPlayers();
    const reveal = waitFor(host, 'tv:reveal');
    await firstQuestion(host, [host, guest]);
    expect((await reveal).results).toEqual([1, 2].map(userId => ({ userId, value: null, points: 0, bonus: 0, correct: false, closest: false, pot: 0 })));
    expect((await waitFor(host, 'tv:topics')).index).toBe(1);
  });

  it('a pause stops the clock, and the game goes on when everyone is ready', async () => {
    answerTime(700);
    const { host, guest, roomCode } = await twoPlayers();
    await firstQuestion(host, [host, guest]);
    const paused = waitFor(host, 'tv:room', d => d.paused !== null);
    guest.emit('tv:pause', {});
    expect((await paused).paused).toMatchObject({ byName: 'Matti', ready: [], total: 2 });

    // Longer than the answer time: nothing is revealed and no answer is accepted
    const quiet = Promise.all([expectNoEvent(host, 'tv:reveal', 900), expectNoEvent(host, 'tv:answered', 900)]);
    host.emit('tv:answer', { index: 0, value: rightAnswer(roomCode, 0) });
    await quiet;

    const resumed = waitFor(host, 'tv:resumed');
    host.emit('tv:ready', { ready: true });
    guest.emit('tv:ready', { ready: true });
    expect((await resumed).question.remainingMs).toBeGreaterThan(300);
    await waitFor(host, 'tv:reveal', () => true, 1_500);
  });
});

describe('trivia quiz: clues', () => {
  it('the clues appear one by one, and the next ones are not sent beforehand', async () => {
    // Only the questions with clues are new to the player, so the first question is one of them
    const others = TOPICS.flatMap(topic => ['choice', 'number', 'order', 'pick', 'trueFalse'].flatMap(kind =>
      [1, 2, 3].map(n => ({ question_id: `${topic}/${kind}-${n}`, players: 1, times: 1 }))));
    poolMock.query.mockImplementation(async (sql, params) =>
      /FROM trivia_seen/.test(sql) ? { rows: others, rowCount: others.length } : defaultQuery(sql, params));
    answerTime(600);
    const player = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(player, true);
    const appeared: { clues: string[]; at: number }[] = [];
    player.on('tv:clue', d => appeared.push({ clues: d.clues, at: Date.now() }));
    player.on('tv:topics', d => player.emit('tv:pickTopic', { topic: d.topics[0] }));
    const reveal = waitFor(player, 'tv:reveal');
    player.emit('tv:start', {});
    const q = await waitFor(player, 'tv:question');
    const start = Date.now();
    expect(q).toMatchObject({ kind: 'clues', clues: ['Vaikea vihje'] });

    // Coming back between the clues gives only the ones that have appeared
    await waitFor(player, 'tv:clue');
    expect((await join(player, roomCode)).question.clues).toEqual(['Vaikea vihje', 'Vihje']);
    expect((await reveal).clues).toHaveLength(3);
    expect(appeared.map(a => a.clues.length)).toEqual([2, 3]);
    expect(appeared[1]!.at - start).toBeGreaterThan(350);
  });
});

describe('trivia quiz: throwing things', () => {
  it('everyone sees what flies between the questions, and nothing flies while a question is open', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    // Not in the lobby
    const quiet = expectNoEvent(host, 'tv:thrown', 80);
    guest.emit('tv:throw', { to: 1, what: 'tomato' });
    await quiet;
    TIMING.start = 300;
    const starting = waitFor(host, 'tv:starting');
    host.emit('tv:start', {});
    await starting;
    const seen = waitFor(host, 'tv:thrown');
    guest.emit('tv:throw', { to: 1, what: 'tomato' });
    expect(await seen).toMatchObject({ from: 2, to: 1, what: 'tomato' });
    const atHost = waitFor(host, 'tv:thrown');
    guest.emit('tv:throw', { to: 0, what: 'rose' });
    expect(await atHost).toMatchObject({ from: 2, to: 0, what: 'rose' });
    // Not at oneself, at a stranger, or something that does not exist
    const nothing = expectNoEvent(host, 'tv:thrown', 80);
    for (const wrong of [{ to: 2, what: 'rose' }, { to: 99, what: 'rose' }, { to: 1, what: 'brick' }]) guest.emit('tv:throw', wrong);
    await nothing;
    for (const phase of ['question', 'opening'] as const) {
      rooms.get(roomCode)!.phase = phase;
      const still = expectNoEvent(host, 'tv:thrown', 80);
      guest.emit('tv:throw', { to: 1, what: 'tomato' });
      await still;
    }
  });

  it('nobody can fill the studio with tomatoes', async () => {
    const { host, guest } = await twoPlayers();
    TIMING.start = 500;
    const starting = waitFor(host, 'tv:starting');
    host.emit('tv:start', {});
    await starting;
    let count = 0;
    host.on('tv:thrown', () => { count++; });
    for (let i = 0; i < 15; i++) guest.emit('tv:throw', { to: 1, what: 'tomato' });
    await sleep(150);
    expect(count).toBe(4);
  });
});

describe('trivia quiz: rooms', () => {
  it('rejects an unknown room, a stranger in a solo game and a game that is already running', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const other = await connectAs(url, 2, 'Matti', NS);
    const message = async (roomCode: string) => {
      const rejected = waitFor(other, 'tv:joinRejected');
      other.emit('tv:join', { roomCode });
      return (await rejected).message;
    };
    expect(await message('QQQQ')).toMatch(/^Room not found/);
    expect(await message(await createRoom(host, true))).toBe('This is another player’s solo game');

    const roomCode = await createRoom(host);
    const starting = waitFor(host, 'tv:starting');
    host.emit('tv:start', {});
    await starting;
    expect(await message(roomCode)).toMatch(/^The game is already running/);
  });

  it('takes six players, not seven', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host);
    const others = await Promise.all([2, 3, 4, 5, 6, 7].map(id => connectAs(url, id, `Pelaaja${id}`, NS)));
    const rejected = Promise.race(others.map(s => waitFor(s, 'tv:joinRejected')));
    for (const s of others) s.emit('tv:join', { roomCode });
    expect((await rejected).message).toBe('The room is full');
    await sleep(100);
    expect(rooms.get(roomCode)!.players.size).toBe(6);
  });

  it('only the host changes the length, starts the game and returns to the lobby', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    const updated = waitFor(guest, 'tv:room', d => d.settings.count === 20);
    host.emit('tv:settings', { settings: { count: 20 } });
    await updated;
    host.emit('tv:settings', { settings: { count: 1000 } });
    guest.emit('tv:settings', { settings: { count: 15 } });
    guest.emit('tv:start', {});
    await sleep(200);
    expect(await join(guest, roomCode)).toMatchObject({ phase: 'lobby', settings: { count: 20 } });
  });

  it('tells its time, and every message tells when it was sent', async () => {
    const { host, guest } = await twoPlayers();
    const before = Date.now();
    const now: number = await host.emitWithAck('tv:time');
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
    const [first, second] = [waitFor(host, 'tv:starting'), waitFor(guest, 'tv:starting')];
    host.emit('tv:start', {});
    // Every device gets the same moment, so they can show the same thing at the same time
    expect((await first).at).toBe((await second).at);
    expect((await first).at).toBeGreaterThanOrEqual(now);
  });

  it('one who comes back during an answer sees how far the show has got', async () => {
    TIMING.revealPace = 1;
    const { host, guest, roomCode } = await twoPlayers();
    for (const [i, s] of [host, guest].entries()) {
      s.on('tv:topics', d => s.emit('tv:pickTopic', { topic: d.topics[0] }));
      s.on('tv:question', q => s.emit('tv:answer', { index: q.index, value: (i ? rightAnswer : wrongAnswer)(roomCode, q.index) }));
    }
    const reveal = waitFor(guest, 'tv:reveal');
    host.emit('tv:start', {});
    expect((await reveal).elapsedMs).toBeLessThan(50);
    await sleep(120);
    const state = await join(guest, roomCode);
    expect(state.reveal.elapsedMs).toBeGreaterThanOrEqual(110);
    expect(state.reveal.elapsedMs).toBeLessThan(1_000);
  });

  it('a player who comes back during the game keeps the score', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    guest.on('tv:topics', d => guest.emit('tv:pickTopic', { topic: d.topics[0] }));
    host.on('tv:topics', d => host.emit('tv:pickTopic', { topic: d.topics[0] }));
    host.emit('tv:start', {});
    await waitFor(guest, 'tv:question');
    guest.emit('tv:answer', { index: 0, value: rightAnswer(roomCode, 0) });
    await waitFor(host, 'tv:answered');
    // The host is still answering when the guest's phone loses the connection
    const reveal = waitFor(host, 'tv:reveal');
    guest.disconnect();
    host.emit('tv:answer', { index: 0, value: wrongAnswer(roomCode, 0) });
    await reveal;
    const again = await connectAs(url, 2, 'Matti', NS);
    const state = await join(again, roomCode);
    expect(state.players.find((p: any) => p.userId === 2).score).toBeGreaterThanOrEqual(50);
  });
});

describe('trivia quiz: records', () => {
  const records = (query: string, token = tokenFor(1, 'Ville')) =>
    fetch(`${url}/api/trivia/records?${query}`, { headers: { Authorization: `Bearer ${token}` } });

  it('gives the records of the user and their friends for a length of the game', async () => {
    poolMock.query.mockImplementation(async (sql, params) => /FROM people/.test(sql)
      ? { rows: [{ id: 2, username: 'Matti', best: 900 }, { id: 1, username: 'Ville', best: 800 }], rowCount: 2 }
      : defaultQuery(sql, params));
    const res = await records('count=10');
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).records).toMatchObject([{ userId: 2, best: 900, isMe: false }, { userId: 1, best: 800, isMe: true }]);
  });

  it('requires a login and a real length', async () => {
    expect((await records('count=11')).status).toBe(400);
    // Each game has its own lengths
    expect((await records('game=ten&count=5')).status).toBe(200);
    expect((await records('count=5')).status).toBe(400);
    expect((await records('count=10', 'x')).status).toBe(401);
  });
});

describe('trivia quiz: Ten Bowls', () => {
  // Reads the right bowls from the memory of the server, because the players are not told
  const bowlAt = (roomCode: string, right: boolean) => {
    const { tables, index } = rooms.get(roomCode)!;
    const table = tables[index]!;
    return table.options.findIndex((option, i) => table.question.right.includes(option) === right && !table.opened.some(o => o.option === i));
  };
  type Told = { what: string; table: any };
  // Plays a game where every player does what they decide on their own turn. Returns everything that the first one was sent.
  async function playTen(roomCode: string, sockets: Socket[], act: (player: number, table: any) => 'right' | 'wrong' | 'stop' | null) {
    const log: Told[] = [];
    const over = waitFor(sockets[0]!, 'tv:over', () => true, 20_000);
    sockets[0]!.on('tv:table', (d: Told) => log.push(d));
    sockets.forEach((socket, i) => socket.on('tv:table', ({ what, table }: Told) => {
      if ((what !== 'new' && what !== 'turn') || table.turnId !== i + 1) return;
      const move = act(i, table);
      if (move === 'stop') socket.emit('tv:stop', { turn: table.turn });
      else if (move) socket.emit('tv:open', { turn: table.turn, option: bowlAt(roomCode, move === 'right') });
    }));
    sockets[0]!.emit('tv:start', { settings: { game: 'ten', count: 3 } });
    return { log, over: await over };
  }
  beforeEach(() => { TIMING.ten = { first: 1_000, turn: 1_000, after: { right: 5, wrong: 5, stop: 5, slow: 5 } }; });

  it('two players play three tables from the start to the saved result', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    // The first one opens two right ones and stops, the second one gets greedy
    const { log, over } = await playTen(roomCode, [host, guest], (player, { seats }) => {
      const mine = seats.find((s: any) => s.userId === player + 1);
      return player === 1 ? (mine.points > 0 ? 'wrong' : 'right') : (mine.points > 60 ? 'stop' : 'right');
    });
    const tables = log.filter(l => l.what === 'new').map(l => l.table);
    expect(tables.map(t => [t.index, t.total, t.options.length, t.turnId !== null])).toEqual([[0, 3, 10, true], [1, 3, 10, true], [2, 3, 10, true]]);
    // The starter changes from table to table
    expect(tables[0].turnId).not.toBe(tables[1].turnId);
    expect(tables[0].turnId).toBe(tables[2].turnId);
    // Nothing tells the answers before the end
    for (const { what, table } of log) {
      if (what !== 'over') { expect(JSON.stringify(table)).not.toMatch(/solution|sources|fact/); expect(table.over).toBeNull(); }
      else expect(table.over.solution).toHaveLength(table.right);
    }
    expect(over).toMatchObject({ game: 'ten', count: 3 });
    expect(over.standings[0]).toMatchObject({ userId: 1, placement: 1 });
    expect(over.standings[1]).toMatchObject({ userId: 2, placement: 2, score: 0 });
    expect(over.summary[0]).toMatchObject({ kind: 'ten', fact: expect.any(String) });
    expect(over.standings[0].score).toBe(over.summary.reduce((sum: number, q: any) => sum + q.results.find((r: any) => r.userId === 1).points, 0));
    // What is saved: the length and the game
    const [params] = saved();
    expect([params![1], params![2], params![3], params![11]]).toEqual([3, false, 1, 'ten']);
  });

  it('only the player whose turn it is can move, once and in time', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    const sockets = [host, guest];
    const started = waitFor(host, 'tv:table', (d: Told) => d.what === 'new');
    host.emit('tv:start', { settings: { game: 'ten', count: 3 } });
    const { table } = await started;
    const [mover, other] = [sockets[table.turnId - 1]!, sockets[2 - table.turnId]!];
    const quiet = expectNoEvent(host, 'tv:table', 80);
    other.emit('tv:open', { turn: table.turn, option: 0 });
    other.emit('tv:stop', { turn: table.turn });
    mover.emit('tv:open', { turn: table.turn - 1, option: 0 });
    mover.emit('tv:open', { turn: table.turn, option: 10 });
    await quiet;
    const moved = waitFor(host, 'tv:table', (d: Told) => d.what === 'move');
    const option = bowlAt(roomCode, true);
    mover.emit('tv:open', { turn: table.turn, option });
    mover.emit('tv:open', { turn: table.turn, option });
    expect((await moved).table).toMatchObject({ opened: [{ option, right: true }], move: { kind: 'right', points: 20 }, worth: 30, turnId: null });
    expect((await waitFor(host, 'tv:table', (d: Told) => d.what === 'turn')).table).toMatchObject({ turnId: 3 - table.turnId, turn: table.turn + 1, opened: [{ option }] });
  });

  it('a slow player stops with the points, and one who leaves is not waited for', async () => {
    TIMING.ten = { first: 60, turn: 60, after: { right: 5, wrong: 5, stop: 5, slow: 5 } };
    const { host, guest } = await twoPlayers();
    const slow = waitFor(host, 'tv:table', (d: Told) => d.what === 'move');
    host.emit('tv:start', { settings: { game: 'ten', count: 3 } });
    expect((await slow).table.move).toMatchObject({ kind: 'slow', points: 0 });
    // From now on the host stops at once, so it is soon the turn of the guest to begin a table, whoever began the first one
    TIMING.ten = { first: 5_000, turn: 5_000, after: { right: 5, wrong: 5, stop: 5, slow: 5 } };
    host.on('tv:table', ({ table }: Told) => { if (table.turnId === 1) host.emit('tv:stop', { turn: table.turn }); });
    const mine = await waitFor(host, 'tv:table', (d: Told) => d.what === 'new' && d.table.turnId === 2);
    const moved = waitFor(host, 'tv:table', (d: Told) => d.what === 'move', 1_000);
    guest.emit('tv:leave');
    expect((await moved).table).toMatchObject({ index: mine.table.index, move: { kind: 'slow', userId: 2 } });
  });

  it('a pause stops the clock of the turn, and a player who comes back sees the same table', async () => {
    const { host, guest, roomCode } = await twoPlayers();
    const started = waitFor(host, 'tv:table', (d: Told) => d.what === 'new');
    host.emit('tv:start', { settings: { game: 'ten', count: 3 } });
    const { table } = await started;
    host.emit('tv:pause');
    await waitFor(guest, 'tv:room', (r: any) => r.paused);
    [host, guest][table.turnId - 1]!.emit('tv:open', { turn: table.turn, option: 0 });
    const again = await connectAs(url, 2, 'Matti', NS);
    const state = await join(again, roomCode);
    expect(state).toMatchObject({ phase: 'ten', table: { text: table.text, options: table.options, opened: [], turnId: table.turnId, turn: table.turn } });
    const resumed = waitFor(host, 'tv:resumed');
    for (const s of [host, guest]) s.emit('tv:ready', { ready: true });
    expect((await resumed).table).toMatchObject({ turnId: table.turnId });
  });

  it('alone: all of them found, and the record is that of Ten Bowls', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, true);
    const { log, over } = await playTen(roomCode, [host], () => 'right');
    const [first] = over.summary;
    const right = first.solution.length;
    expect(first.results).toEqual([expect.objectContaining({ correct: true, points: Array.from({ length: right }, (_, i) => 20 + 10 * i).reduce((a, b) => a + b) })]);
    expect(log.filter(l => l.what === 'over').map(l => l.table.over.alone)).toEqual([true, true, true]);
    expect(over.newRecord).toBe(true);
    expect(poolMock.query.mock.calls.find(([sql]) => /SELECT MAX\(p\.score\)/.test(sql))![1]).toEqual([1, 3, 'ten']);
  });

  it('the length belongs to the game: changing the game changes it', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    await createRoom(host);
    const settings = async (change: object) => {
      const room = waitFor(host, 'tv:room');
      host.emit('tv:settings', { settings: change });
      return (await room).settings;
    };
    expect(await settings({ game: 'ten' })).toMatchObject({ game: 'ten', count: 3 });
    expect(await settings({ count: 8 })).toMatchObject({ game: 'ten', count: 8 });
    expect(await settings({ count: 10 })).toMatchObject({ game: 'ten', count: 8 });
    expect(await settings({ game: 'pots' })).toMatchObject({ game: 'pots', count: 10 });
    expect(await settings({ game: 'poker' })).toMatchObject({ game: 'pots', count: 10 });
  });
});
