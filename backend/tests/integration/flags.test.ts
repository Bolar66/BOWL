import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import type { Question } from '../../src/games/flags/quiz';
import { countryByCode, hasOptions, rightOption } from '../../src/games/flags/quiz';
import { clock } from '../../src/games/flags/clock';
import { rooms } from '../../src/games/flags/rooms';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { countedUsage, generatedQuestions, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));
// A question that the next game begins with
const next = vi.hoisted(() => ({ first: null as Question | null }));
// The draw is real; the test only sees which questions were drawn
vi.mock('../../src/games/flags/quiz', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/games/flags/quiz')>();
  const { generatedQuestions } = await import('./mocks');
  return {
    ...actual,
    generateQuestions: (...args: Parameters<typeof actual.generateQuestions>) => {
      const qs = actual.generateQuestions(...args);
      if (next.first) qs[0] = next.first;
      next.first = null;
      generatedQuestions.push(qs);
      return qs;
    },
  };
});

let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ url, close } = await startServer());
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

const NS = '/flags';

function correctValue(q: Question): unknown {
  if (hasOptions(q)) return q.options!.indexOf(rightOption(q));
  if (q.kind === 'trueFalse') return q.claim === q.code;
  return countryByCode(q.code).en;
}
function wrongValue(q: Question): unknown {
  if (hasOptions(q)) return q.options!.findIndex(c => c !== rightOption(q));
  if (q.kind === 'trueFalse') return q.claim !== q.code;
  return 'Not a country';
}

async function createRoom(host: Socket, options: Record<string, unknown>): Promise<string> {
  const { roomCode } = await host.emitWithAck('fq:create', options);
  const state = waitFor(host, 'fq:state');
  host.emit('fq:join', { roomCode });
  await state;
  return roomCode;
}

async function join(socket: Socket, roomCode: string) {
  const state = waitFor(socket, 'fq:state');
  socket.emit('fq:join', { roomCode });
  return state;
}

describe('flag quiz: rooms', () => {
  it('another player cannot enter a solo game', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { solo: true, level: 'tourist' });
    const other = await connectAs(url, 2, 'Matti', NS);
    const rejected = waitFor(other, 'fq:joinRejected');
    other.emit('fq:join', { roomCode });
    expect((await rejected).message).toBe('This is another player’s solo game');
  });

  it('an unknown room is rejected', async () => {
    const s = await connectAs(url, 1, 'Ville', NS);
    const rejected = waitFor(s, 'fq:joinRejected');
    s.emit('fq:join', { roomCode: 'QQQQ' });
    expect((await rejected).message).toMatch(/^Room not found/);
  });

  it('a player who comes back during the countdown learns when the first flag comes', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { solo: true, level: 'tourist' });
    expect(await join(host, roomCode)).toMatchObject({ phase: 'lobby', startsInMs: null });
    const starting = waitFor(host, 'fq:starting');
    host.emit('fq:start', {});
    const { inMs } = await starting;
    await sleep(100);
    const again = await connectAs(url, 1, 'Ville', NS);
    const { phase, startsInMs } = await join(again, roomCode);
    expect(phase).toBe('starting');
    expect(startsInMs).toBeGreaterThan(0);
    expect(startsInMs).toBeLessThan(inMs - 50);
    // Also when the clock is stopped
    const paused = waitFor(host, 'fq:room');
    host.emit('fq:pause');
    await paused;
    expect((await join(again, roomCode)).startsInMs).toBeGreaterThan(0);
  });

  it('only the host can change settings, and invalid values are rejected', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { level: 'backpacker' });
    const guest = await connectAs(url, 2, 'Matti', NS);
    await join(guest, roomCode);

    const updated = waitFor(guest, 'fq:room', d => d.settings.count === 15);
    host.emit('fq:settings', { settings: { count: 15, hints: 99, choiceSeconds: 5 } });
    const { settings } = await updated;
    expect(settings).toMatchObject({ level: 'backpacker', count: 15, hints: 3, choiceSeconds: 5 });

    guest.emit('fq:settings', { settings: { count: 20 } });
    await sleep(300);
    const state = await join(guest, roomCode);
    expect(state.settings.count).toBe(15);
  });
});

describe('flag quiz: course of a game', () => {
  it('practice: correct answers get points and the result is not saved', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    await createRoom(host, { level: 'tourist', practice: ['fi', 'se', 'xx'] });
    const before = generatedQuestions.length;
    poolMock.query.mockClear();

    const starting = waitFor(host, 'fq:starting');
    host.emit('fq:start', {});
    await starting;
    const questions = generatedQuestions[before]!;
    expect(questions.map(q => q.code).sort()).toEqual(['fi', 'se']); // the unknown code was filtered out

    let total = 0;
    for (let i = 0; i < questions.length; i++) {
      const q = await waitFor(host, 'fq:question', d => d.index === i);
      expect(q.total).toBe(2);
      // The image address does not reveal the country
      if (q.image) expect(q.image).not.toContain(questions[i]!.code);
      const reveal = waitFor(host, 'fq:reveal', d => d.index === i);
      host.emit('fq:answer', { index: i, value: correctValue(questions[i]!) });
      const r = await reveal;
      expect(r.code).toBe(questions[i]!.code);
      const mine = r.results.find((x: any) => x.userId === 1);
      expect(mine.correctness).toBe('full');
      expect(mine.points).toBeGreaterThanOrEqual(100);
      total += mine.points;
    }
    const over = await waitFor(host, 'fq:over');
    expect(over.practice).toBe(true);
    expect(over.standings[0]).toMatchObject({ userId: 1, score: total, correct: 2 });
    await sleep(50);
    expect(poolMock.query.mock.calls.some(([sql]) => /INSERT INTO flag_games/.test(sql))).toBe(false);
    // Anonymous totals still show that a practice round was played
    expect(countedUsage()).toEqual(['flags_started_practice', 'flags_finished_practice']);
  });

  it('multiplayer: answers, the 50/50 hint, pause and resume', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { level: 'tourist' });
    const guest = await connectAs(url, 2, 'Matti', NS);
    await join(guest, roomCode);
    const before = generatedQuestions.length;

    // Someone other than the host cannot start
    guest.emit('fq:start', {});
    await sleep(200);
    expect(generatedQuestions.length).toBe(before);

    host.emit('fq:start', { settings: { hints: 3, count: 10 } });
    const q0 = await waitFor(guest, 'fq:question', d => d.index === 0);
    const questions = generatedQuestions[before]!;
    expect(questions).toHaveLength(10);
    const first = questions[0]!;
    expect(q0.kind).toBe('choice'); // Tourist level has only multiple choice

    // 50/50 removes two wrong options, only for the player who asked
    const hint = waitFor(host, 'fq:hint');
    host.emit('fq:hint', { index: 0, type: 'fifty' });
    const { removed, hintsLeft } = await hint;
    expect(hintsLeft).toBe(2);
    expect(removed).toHaveLength(2);
    expect(removed).not.toContain(first.options!.indexOf(first.code));

    // The others see when a player answered, but whether it was correct only at the reveal
    const answered = waitFor(guest, 'fq:answered', d => d.userId === 1);
    host.emit('fq:answer', { index: 0, value: correctValue(first) });
    const mark = await answered;
    expect(mark.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(mark).not.toHaveProperty('correctness');

    const reveal = waitFor(host, 'fq:reveal', d => d.index === 0);
    guest.emit('fq:answer', { index: 0, value: wrongValue(first) });
    const r = await reveal;
    const byUser = Object.fromEntries(r.results.map((x: any) => [x.userId, x]));
    expect(byUser[1].correctness).toBe('full');
    expect(byUser[2]).toMatchObject({ correctness: 'wrong', points: 0 });
    expect(r.correctOption).toBe(first.options!.indexOf(first.code));

    // Pause during the next question; it goes on when both are ready
    await waitFor(host, 'fq:question', d => d.index === 1);
    const paused = waitFor(guest, 'fq:room', d => d.paused !== null);
    guest.emit('fq:pause', {});
    expect((await paused).paused).toMatchObject({ byName: 'Matti', ready: [], total: 2 });

    // No answers are accepted during a pause
    host.emit('fq:answer', { index: 1, value: correctValue(questions[1]!) });
    await sleep(200);

    const resumed = waitFor(host, 'fq:resumed');
    host.emit('fq:ready', {});
    guest.emit('fq:ready', {});
    const { question } = await resumed;
    expect(question.index).toBe(1);
    expect(question.remainingMs).toBeGreaterThan(question.timeMs - 3_000);

    const state = await join(host, roomCode);
    expect(state.myAnswered).toBe(false);
  });

  it('neighbours: the flag and four pairs of countries, and the reveal tells how many there are', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { level: 'lottery' });
    const guest = await connectAs(url, 2, 'Matti', NS);
    await join(guest, roomCode);
    next.first = { code: 'de', kind: 'neighbours', display: 'normal', options: ['es+pt', 'dk+pl', 'ua+md', 'ba+hr'], right: 'dk+pl', timeMs: 15_000 };
    const question = waitFor(guest, 'fq:question');
    host.emit('fq:start', {});
    const seen = await question;
    expect(seen).toMatchObject({ kind: 'neighbours', name: null, image: expect.stringMatching(/^\/api\/flags\/img\//) });
    expect(seen.options.map((o: { label: string }) => o.label)).toEqual(['Spain & Portugal', 'Denmark & Poland', 'Ukraine & Moldova', 'Bosnia and Herzegovina & Croatia']);
    // Nothing tells the right one before the reveal
    expect(JSON.stringify(seen)).not.toMatch(/dk|"de"|right|Germany/);
    const hint = waitFor(host, 'fq:hint');
    host.emit('fq:hint', { index: 0, type: 'fifty' });
    expect((await hint).removed).not.toContain(1);
    const reveal = waitFor(guest, 'fq:reveal');
    host.emit('fq:answer', { index: 0, value: 1 });
    guest.emit('fq:answer', { index: 0, value: 3 });
    const { results, ...told } = await reveal;
    expect(told).toMatchObject({ name: 'Germany', correctOption: 1, neighbours: 9 });
    expect(results).toEqual([expect.objectContaining({ userId: 1, correctness: 'full' }), expect.objectContaining({ userId: 2, correctness: 'wrong', label: 'Bosnia and Herzegovina & Croatia' })]);
  });

  it('a player who leaves during a pause is not waited for after it', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { level: 'tourist' });
    const [guest, third] = [await connectAs(url, 2, 'Matti', NS), await connectAs(url, 3, 'Aino', NS)];
    await join(guest, roomCode);
    await join(third, roomCode);
    host.emit('fq:start', { settings: { choiceSeconds: 15 } });
    const question = await waitFor(host, 'fq:question');
    for (const s of [host, guest]) s.emit('fq:answer', { index: 0, value: question.kind === 'write' ? 'x' : 0 });
    await vi.waitFor(() => expect(rooms.get(roomCode)!.answers.size).toBe(2));

    const paused = waitFor(host, 'fq:room', d => d.paused !== null);
    host.emit('fq:pause', {});
    await paused;
    third.emit('fq:leave');
    await vi.waitFor(() => expect(rooms.get(roomCode)!.players.get(3)!.sockets.size).toBe(0));
    const reveal = waitFor(host, 'fq:reveal', undefined, 2_000);
    for (const s of [host, guest]) s.emit('fq:ready', {});
    expect((await reveal).index).toBe(0);
  });

  // The end of a solo game without a single right answer
  async function lastFlagOf(host: Socket) {
    const room = rooms.get(await createRoom(host, { solo: true, level: 'tourist' }))!;
    host.emit('fq:start', { settings: { count: 10 } });
    await waitFor(host, 'fq:question');
    room.index = room.questions.length - 1;
    return room;
  }
  const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO flag_games/.test(sql)).length;

  it('no points is not a record, although it is the first game', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const room = await lastFlagOf(host);
    const before = saved();
    const over = waitFor(host, 'fq:over');
    clock.schedule(room, 'nextQuestion', 0);
    expect(await over).toMatchObject({ newRecord: false, previousBest: null });
    await vi.waitFor(() => expect(saved()).toBe(before + 1));
  });

  it('a game that the player has left is not saved', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const room = await lastFlagOf(host);
    const before = saved();
    host.disconnect();
    await vi.waitFor(() => expect(room.emptySince).toBeTruthy());
    clock.schedule(room, 'nextQuestion', 0);
    await vi.waitFor(() => expect(room.lastOver).toBeTruthy());
    await sleep(50);
    expect(saved()).toBe(before);
  });

  it('flag images are fetched with a token, and an unknown token gives 404', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    await createRoom(host, { level: 'tourist', practice: ['fi'] });
    host.emit('fq:start', {});
    const q = await waitFor(host, 'fq:question');
    const image = q.image ?? q.options[0].image;
    const ok = await fetch(`${url}${image}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('image/svg+xml');
    // The picture does not name the country either
    expect(await ok.text()).not.toContain('flag-icons');
    expect((await fetch(`${url}/api/flags/img/abcdef`)).status).toBe(404);
  });
});
