import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMING } from '../../src/games/shuffleboard/clock';
import { rooms } from '../../src/games/shuffleboard/rooms';
import { speedFor, throwOf, WEIGHTS, type Shot, type TableState, type Thrown } from '../../../shared/shuffleboard';
import { closeAllSockets, connectAs, expectNoEvent, sleep, startServer, waitFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

const NS = '/shuffleboard';
const REAL_TIMING = structuredClone(TIMING);

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => {
  poolMock.query.mockReset().mockImplementation(defaultQuery);
  Object.assign(TIMING, structuredClone(REAL_TIMING), { grace: 0 });
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

async function join(socket: Socket, roomCode: string) {
  const state = waitFor(socket, 'sb:state');
  socket.emit('sb:join', { roomCode });
  return state;
}
async function createRoom(host: Socket, solo = false): Promise<string> {
  const { roomCode } = await host.emitWithAck('sb:create', { solo });
  await join(host, roomCode);
  return roomCode;
}
async function twoPlayers() {
  const host = await connectAs(url, 1, 'Ville', NS);
  const roomCode = await createRoom(host);
  const guest = await connectAs(url, 2, 'Matti', NS);
  await join(guest, roomCode);
  const room = rooms.get(roomCode)!;
  // The host is side 0
  const inTurn = () => [host, guest][room.table.team]!;
  return { host, guest, roomCode, room, inTurn };
}
async function started(solo = false) {
  const game = solo ? null : await twoPlayers();
  const host = game?.host ?? await connectAs(url, 1, 'Ville', NS);
  const roomCode = game?.roomCode ?? await createRoom(host, true);
  const begun = waitFor<{ table: TableState }>(host, 'sb:started');
  host.emit('sb:start', {});
  await begun;
  const room = rooms.get(roomCode)!;
  return { host, guest: game?.guest ?? host, roomCode, room, inTurn: game?.inTurn ?? (() => host) };
}
// A weight that stops here when nothing is in its way
const to = (y: number, x = 0): Shot => throwOf(x, 5, 0, speedFor(y - 5), 0);
const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO shuffleboard_games/.test(sql)).map(([, params]) => params as unknown[]);

describe('shuffleboard between two friends', () => {
  it('a whole game: the turns, the points, the last weight and the saved result', async () => {
    const { host, guest, room, inTurn } = await started();
    const heard: Thrown[] = [];
    guest.on('sb:thrown', (t: Thrown) => heard.push(t));
    const over = waitFor(guest, 'sb:over');

    while (room.phase === 'playing') {
      const { index, team, stones } = room.table;
      const told = waitFor<Thrown>(guest, 'sb:thrown', t => t.index === index);
      // Only the host's weights stay on the table, side by side, 2 points each
      const shot = team === 0 ? to(26, -1.5 + stones.length * 0.4) : to(15);
      inTurn().emit('sb:throw', { index, shot });
      expect(await told).toMatchObject({ team, shot, byOtto: false });
    }
    expect(heard.map(t => t.index)).toEqual(heard.map((_, i) => i));
    expect(heard).toHaveLength(WEIGHTS * 2);
    for (const [i, t] of heard.entries()) if (i > 0) expect(t.team).toBe(1 - heard[i - 1]!.team);
    const last = heard[heard.length - 1]!;
    expect(last.round).toEqual({ team: 0, points: expect.any(Number) });
    expect(last.next).toBeNull();
    const { points } = last.round!;
    expect(points).toBeGreaterThanOrEqual(7);
    expect(await over).toMatchObject({ winner: 0, score: [points, 0], rounds: 1, tally: [{ best: points }, { best: 0 }] });
    expect(room.phase).toBe('over');

    expect(saved()).toEqual([[room.code, 7, false, null, 1, 1, [1, 2], [points, 0], [points, 0], [0, 0], [0, 0], [1, 2]]]);
    expect(countedUsage()).toEqual(['shuffleboard_started_friends', 'shuffleboard_finished_friends']);
    host.emit('sb:toLobby');
    expect(await waitFor(guest, 'sb:room')).toMatchObject({ phase: 'lobby' });
  });

  it('whoever scores begins the next round, and after a round without points the last weight changes sides', async () => {
    const { host, room, inTurn } = await started();
    host.emit('sb:pause');
    await waitFor(host, 'sb:room');
    // Straight to the last weight of a round
    async function endRound(shot: Shot, first: 0 | 1) {
      room.paused = null;
      room.table = { ...room.table, first, team: first === 0 ? 1 : 0, stones: Array.from({ length: 7 }, (_, i) => ({ team: (i % 2) as 0 | 1, x: 0, y: 1, vx: 0, vy: 0, spin: 0, state: 'gutter' as const })) };
      const told = waitFor<Thrown>(host, 'sb:thrown');
      inTurn().emit('sb:throw', { index: room.table.index, shot });
      return (await told);
    }
    const scored = await endRound(to(24), 0);
    expect(scored.round).toEqual({ team: 1, points: 1 });
    expect(scored.next).toMatchObject({ round: 2, first: 1, team: 1, stones: [], score: [0, 1] });
    const empty = await endRound(to(15), 1);
    expect(empty.round).toEqual({ team: null, points: 0 });
    expect(empty.next).toMatchObject({ round: 3, first: 0, team: 0, score: [0, 1] });
  });

  it('nobody throws out of turn, twice, or in a way that a hand cannot', async () => {
    const { host, guest, room, inTurn } = await started();
    const waiting = inTurn() === host ? guest : host;
    const quiet = expectNoEvent(host, 'sb:thrown', 150);
    waiting.emit('sb:throw', { index: 0, shot: to(24) });
    inTurn().emit('sb:throw', { index: 1, shot: to(24) });
    inTurn().emit('sb:throw', { index: 0, shot: [0, 5000, 0, 15_000, 0] });
    inTurn().emit('sb:throw', { index: 0, shot: [0, 5000, 0, 9000.5, 0] });
    inTurn().emit('sb:throw', { index: 0, shot: [0, 5000, 0, 9000] });
    await quiet;
    const told = waitFor<Thrown>(host, 'sb:thrown');
    const thrower = inTurn();
    thrower.emit('sb:throw', { index: 0, shot: to(24) });
    thrower.emit('sb:throw', { index: 0, shot: to(20) });
    expect((await told).shot).toEqual(to(24));
    await sleep(50);
    expect(room.table.index).toBe(1);
  });

  it('the other player sees the hand that aims', async () => {
    const { host, guest, inTurn } = await started();
    const [thrower, watcher] = inTurn() === host ? [host, guest] : [guest, host];
    const seen = waitFor(watcher, 'sb:aim');
    watcher.emit('sb:aim', { x: 1, y: 2 });
    thrower.emit('sb:aim', { x: 500, y: 3000 });
    expect(await seen).toMatchObject({ index: 0, x: 500, y: 3000 });
  });
});

describe('the clock of a turn', () => {
  it('starts when the player has seen the last throw, and Otto throws when the time runs out', async () => {
    TIMING.turn = 60;
    const { host, room, inTurn } = await started();
    await expectNoEvent(host, 'sb:turn', 100);
    const clock = waitFor(host, 'sb:turn');
    const told = waitFor<Thrown>(host, 'sb:thrown');
    const team = room.table.team;
    inTurn().emit('sb:shown', { index: 0 });
    expect(await clock).toMatchObject({ turn: { index: 0, timeMs: 60 } });
    expect(await told).toMatchObject({ index: 0, team, byOtto: true });
  });

  it('a device that never tells is not waited for', async () => {
    Object.assign(TIMING, { show: 40, turn: 40 });
    const { host } = await started();
    expect(await waitFor<Thrown>(host, 'sb:thrown')).toMatchObject({ index: 0, byOtto: true });
  });

  it('a pause stops it, and nobody can throw', async () => {
    TIMING.turn = 150;
    const { host, guest, room, inTurn } = await started();
    const clock = waitFor(host, 'sb:turn');
    inTurn().emit('sb:shown', { index: 0 });
    await clock;
    guest.emit('sb:pause');
    await waitFor(host, 'sb:room', (r: { paused: unknown }) => !!r.paused);
    inTurn().emit('sb:throw', { index: 0, shot: to(24) });
    await expectNoEvent(host, 'sb:thrown', 250);
    const resumed = waitFor(host, 'sb:resumed');
    host.emit('sb:ready', { ready: true });
    guest.emit('sb:ready', { ready: true });
    const { turn } = await resumed;
    expect(turn.remainingMs).toBeGreaterThan(50);
    expect(turn.remainingMs).toBeLessThanOrEqual(150);
    inTurn().emit('sb:throw', { index: 0, shot: to(24) });
    await waitFor(host, 'sb:thrown');
    expect(room.table.index).toBe(1);
  });
});

describe('a player who leaves', () => {
  it('Otto throws for them, sooner the second time, and they can come back to the same game', async () => {
    Object.assign(TIMING, { turn: 120, missing: 20 });
    const { host, guest, roomCode, room } = await started();
    guest.disconnect();
    await waitFor(host, 'sb:room', (r: { players: { connected: boolean }[] }) => r.players.some(p => !p.connected));
    // The host throws, and Otto throws for the other one
    const throwAll = async (until: number) => {
      while (room.table.index < until) {
        const { index, team } = room.table;
        const told = waitFor<Thrown>(host, 'sb:thrown', t => t.index === index);
        if (team === 0) host.emit('sb:throw', { index, shot: to(24) });
        expect((await told).byOtto).toBe(team === 1);
      }
    };
    await throwAll(5);
    expect(room.players.get(2)!.missed).toBeGreaterThanOrEqual(2);
    const back = await connectAs(url, 2, 'Matti', NS);
    const state = await join(back, roomCode);
    expect(state).toMatchObject({ phase: 'playing', teams: [1, 2], table: { index: room.table.index } });
    TIMING.turn = 5000;
    while (room.table.team !== 1 || room.turn?.timeMs === 20) {
      if (room.table.team === 0) host.emit('sb:throw', { index: room.table.index, shot: to(24) });
      await sleep(30);
    }
    const { index } = room.table;
    const told = waitFor<Thrown>(host, 'sb:thrown', t => t.index === index);
    back.emit('sb:throw', { index, shot: to(25) });
    expect(await told).toMatchObject({ team: 1, byOtto: false });
    expect(room.players.get(2)!.missed).toBe(0);
  });

  it('an empty room waits, and the game goes on when somebody comes back', async () => {
    Object.assign(TIMING, { turn: 30, missing: 10, show: 20 });
    const { host, guest, roomCode, room } = await started();
    host.disconnect();
    guest.disconnect();
    await sleep(60);
    const { index } = room.table;
    await sleep(120);
    expect(room.table.index).toBe(index);
    const back = await connectAs(url, 1, 'Ville', NS);
    const told = waitFor<Thrown>(back, 'sb:thrown');
    await join(back, roomCode);
    expect((await told).byOtto).toBe(true);
  });

  it('a third player does not fit in, and a game with friends needs two', async () => {
    const { host, roomCode } = await twoPlayers();
    const third = await connectAs(url, 3, 'Aino', NS);
    const rejected = waitFor(third, 'sb:joinRejected');
    third.emit('sb:join', { roomCode });
    expect((await rejected).message).toBe('The room is full');
    const alone = await connectAs(url, 4, 'Eero', NS);
    await createRoom(alone);
    alone.emit('sb:start', {});
    await expectNoEvent(alone, 'sb:started', 100);
    host.emit('sb:settings', { settings: { target: 15, level: 'impossible' } });
    expect(await waitFor(host, 'sb:room')).toMatchObject({ settings: { target: 15, level: 'easy' } });
  });
});

describe('a game against Otto', () => {
  it('Otto throws at once in its turn, the player has no clock, and the result is saved', async () => {
    Object.assign(TIMING, { turn: 20, show: 20 });
    const { host, room } = await started(true);
    expect(room.teams).toEqual([1, null]);
    const over = waitFor(host, 'sb:over', () => true, 20_000);
    const turns: boolean[] = [];
    host.on('sb:thrown', (t: Thrown) => turns.push(t.byOtto === (t.team === 1)));
    host.on('sb:turn', () => { throw new Error('a clock in a solo game'); });
    while (room.phase === 'playing') {
      if (room.table.team === 0) host.emit('sb:throw', { index: room.table.index, shot: to(26.6 + Math.random(), Math.random() - 0.5) });
      await sleep(5);
    }
    const { winner } = await over;
    expect(turns.every(Boolean)).toBe(true);
    expect(saved()[0]!.slice(1, 5)).toEqual([7, true, 'easy', winner === 0 ? 1 : null]);
    expect(countedUsage()).toEqual(['shuffleboard_started_solo', 'shuffleboard_finished_solo']);
  });

  it('a pause in the middle of the thoughts of Otto does not stop the game for good', async () => {
    const { host, room } = await started(true);
    if (room.table.team === 0) host.emit('sb:throw', { index: 0, shot: to(24) });
    host.emit('sb:pause');
    await waitFor(host, 'sb:room', (r: { paused: unknown }) => !!r.paused);
    await sleep(60);
    host.emit('sb:ready', { ready: true });
    await vi.waitFor(() => expect(room.table.team).toBe(0));
    expect(room.thinking).toBeNull();
  });
});
