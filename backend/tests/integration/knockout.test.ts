import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { TIMING } from '../../src/games/knockout/clock';
import { roomInfo, rooms, type Room } from '../../src/games/knockout/rooms';
import { playersOf, sideOf } from '../../../shared/knockout';
import { closeAllSockets, connectAs, sleep, startServer, tokenFor, waitFor } from './helpers';
import { countedUsage, defaultQuery, gameQueriesMock, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

const NS = '/knockout';
const NAMES = ['Ville', 'Matti', 'Kaisa', 'Aino', 'Eetu', 'Liisa', 'Onni', 'Helmi', 'Pekka'];
const REAL_TIMING = structuredClone(TIMING);
type Info = ReturnType<typeof roomInfo>;

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => {
  poolMock.query.mockReset().mockImplementation(defaultQuery);
  // Fast, but the waits for a player are as long as before
  Object.assign(TIMING, structuredClone(REAL_TIMING), { draw: 20, drawEach: 1, look: 40, guessed: 20, settle: 5, bots: 20, drawn: 20, won: 20, through: 20, champion: 20 });
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

async function join(socket: Socket, roomCode: string) {
  const state = waitFor<Info & { mine: { guess: number | null; pick: string | null } }>(socket, 'ko:state');
  socket.emit('ko:join', { roomCode });
  return state;
}
const connect = (id: number) => connectAs(url, id, NAMES[id - 1]!, NS);

// The sockets by the number of the player. The first one is the host.
async function lobby(count: number, bots = 0) {
  const sockets: Record<number, Socket> = {};
  let roomCode = '';
  for (let id = 1; id <= count; id++) {
    const socket = sockets[id] = await connect(id);
    if (id === 1) ({ roomCode } = await socket.emitWithAck('ko:create', {}));
    await join(socket, roomCode);
  }
  const room = rooms.get(roomCode)!;
  for (let i = 0; i < bots; i++) sockets[1]!.emit('ko:addBot');
  await vi.waitFor(() => expect(room.bots).toHaveLength(bots));
  return { sockets, roomCode, room, host: sockets[1]! };
}
const phase = (socket: Socket, wanted: Info['phase'], when: (info: Info) => boolean = () => true) =>
  waitFor<Info>(socket, 'ko:room', info => info.phase === wanted && when(info));

async function started(count: number, { bots = 0, wins = 1 } = {}) {
  const game = await lobby(count, bots);
  const next = phase(game.host, 'break');
  game.host.emit('ko:start', { settings: { wins, mode: 'classic' } });
  await next;
  return game;
}
const inMatch = (room: Room) => playersOf(room.bracket, room.match!);
// Everybody who does not play guesses the same side
function guessAll(sockets: Record<number, Socket>, room: Room, side: 0 | 1) {
  for (const [id, socket] of Object.entries(sockets)) {
    if (sideOf(room.bracket, room.match!, Number(id)) === null) socket.emit('ko:guess', { match: room.match, side });
  }
}
function pickBoth(sockets: Record<number, Socket>, room: Room, symbols: [string, string]) {
  inMatch(room).forEach((id, side) => sockets[id]?.emit('ko:pick', { match: room.match, round: room.round, symbol: symbols[side] }));
}
const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO knockout_games/.test(sql)).map(([, params]) => params as unknown[]);

describe('a knockout cup', () => {
  it('goes from the draw to the final, one match at a time, and the result and the guesses are saved', async () => {
    const { sockets, room, host, roomCode } = await started(5);
    const over = phase(host, 'over');
    let matches = 0;
    while (room.phase !== 'over') {
      const match = room.match!;
      const pick = phase(host, 'pick', i => i.cup.match === match);
      guessAll(sockets, room, 0);
      await pick;
      const shown = phase(host, 'shown', i => i.cup.match === match);
      pickBoth(sockets, room, ['paper', 'rock']);
      expect((await shown).cup.shown).toEqual({ hands: ['paper', 'rock'], winner: 0, through: 'win' });
      matches += 1;
      await vi.waitFor(() => expect(room.phase === 'over' || (room.phase === 'break' && room.match !== match)).toBe(true));
    }
    expect(matches).toBe(4);
    const { cup, cups } = await over;
    const champion = cup.bracket[1]!;
    expect(cups).toEqual({ [champion]: 1 });
    expect(Object.values(cup.results)).toEqual(Array(4).fill({ score: [1, 0], by: 'win' }));

    const [[code, mode, wins, players, winner, ids, places, won, guesses, right]] = saved() as [unknown[]] as [[string, string, number, number, number, number[], number[], number[], number[], number[]]];
    expect([code, mode, wins, players, winner]).toEqual([roomCode, 'classic', 1, 5, champion]);
    expect([...ids].sort()).toEqual([1, 2, 3, 4, 5]);
    expect([...places].sort()).toEqual([1, 2, 3, 3, 5]);
    expect(places[ids.indexOf(champion)]).toBe(1);
    expect(won.reduce((a, b) => a + b)).toBe(4);
    // Three of the five guessed in every match, and always right
    expect(guesses.reduce((a, b) => a + b)).toBe(12);
    expect(right).toEqual(guesses);
    expect(countedUsage()).toEqual(['knockout_started_friends', 'knockout_finished_friends']);

    host.emit('ko:toLobby');
    expect(await phase(host, 'lobby')).toMatchObject({ cup: { match: null, bracket: [] }, cups: { [champion]: 1 } });
  });

  it('a draw is played again, and the match goes to the first with enough wins', async () => {
    const { sockets, room, host } = await started(3, { wins: 2 });
    const rounds: [[string, string], object][] = [
      [['rock', 'rock'], { winner: null, through: null }],
      [['rock', 'scissors'], { winner: 0, through: null }],
      [['rock', 'paper'], { winner: 1, through: null }],
      [['scissors', 'rock'], { winner: 1, through: 'win' }],
    ];
    const players = inMatch(room);
    guessAll(sockets, room, 0);
    for (const [i, [hands, result]] of rounds.entries()) {
      await vi.waitFor(() => expect([room.phase, room.round]).toEqual(['pick', i + 1]));
      const shown = phase(host, 'shown', info => info.cup.round === i + 1);
      pickBoth(sockets, room, hands);
      expect((await shown).cup.shown).toEqual({ hands, ...result });
    }
    expect(room.results[3]).toEqual({ score: [1, 2], by: 'win' });
    expect(room.bracket[3]).toBe(players[1]);
    const guesser = [1, 2, 3].find(id => !players.includes(id))!;
    expect(room.tally).toEqual({ [guesser]: { right: 0, of: 1 } });
  });

  it('nobody hears a hand before both are shown, or a guess before the match begins', async () => {
    const { sockets, room, host } = await started(4);
    const heard: Info[] = [];
    host.on('ko:room', (info: Info) => heard.push(info));
    const [a, b] = inMatch(room);
    const watchers = [1, 2, 3, 4].filter(id => id !== a && id !== b);
    sockets[watchers[0]!]!.emit('ko:guess', { match: room.match, side: 1 });
    await vi.waitFor(() => expect(heard.some(i => i.cup.guessed.length === 1)).toBe(true));
    expect(heard.every(i => i.cup.guesses === null)).toBe(true);
    // Only the guesser is told their own guess, also when they come back
    const back = await connect(watchers[0]!);
    expect((await join(back, room.code)).mine).toEqual({ guess: 1, pick: null });
    sockets[watchers[1]!]!.emit('ko:guess', { match: room.match, side: 0 });
    await vi.waitFor(() => expect(room.phase).toBe('pick'));
    heard.length = 0;
    sockets[a]!.emit('ko:pick', { match: room.match, round: 1, symbol: 'scissors' });
    await vi.waitFor(() => expect(heard.some(i => i.cup.picked[0])).toBe(true));
    expect(JSON.stringify(heard)).not.toContain('scissors');
    expect(heard[0]!.cup.guesses).toEqual({ [watchers[0]!]: 1, [watchers[1]!]: 0 });
    const other = await connect(b);
    expect((await join(other, room.code)).mine.pick).toBeNull();
    const same = await connect(a);
    expect((await join(same, room.code)).mine.pick).toBe('scissors');
  });

  it('only the two in the match pick, only the others guess, and only once and in time', async () => {
    const { sockets, room } = await started(4);
    const [a, b] = inMatch(room);
    const [c, d] = [1, 2, 3, 4].filter(id => id !== a && id !== b) as [number, number];
    sockets[a]!.emit('ko:guess', { match: room.match, side: 0 });
    sockets[c]!.emit('ko:guess', { match: room.match! + 1, side: 0 });
    sockets[c]!.emit('ko:guess', { match: room.match, side: 2 });
    await sleep(60);
    expect(room.guesses.size).toBe(0);
    guessAll(sockets, room, 1);
    await vi.waitFor(() => expect(room.phase).toBe('pick'));
    sockets[c]!.emit('ko:guess', { match: room.match, side: 0 });
    sockets[d]!.emit('ko:pick', { match: room.match, round: 1, symbol: 'rock' });
    sockets[a]!.emit('ko:pick', { match: room.match, round: 2, symbol: 'rock' });
    sockets[a]!.emit('ko:pick', { match: room.match, round: 1, symbol: 'spock' });
    await sleep(60);
    expect(room.picks).toEqual([null, null]);
    sockets[a]!.emit('ko:pick', { match: room.match, round: 1, symbol: 'rock' });
    sockets[a]!.emit('ko:pick', { match: room.match, round: 1, symbol: 'paper' });
    await vi.waitFor(() => expect(room.picks).toEqual(['rock', null]));
    expect(room.guesses.get(c)).toBe(1);
  });

  it('whoever does not pick loses the round, and when neither does, lots are drawn', async () => {
    Object.assign(TIMING, { first: 400, later: 60 });
    const { sockets, room, host } = await started(4, { wins: 3 });
    const match = room.match!;
    const players = inMatch(room);
    // Every step is waited for from the messages, because a short one could pass between two looks at the room
    const [pick, shown, decided] = [phase(host, 'pick'), phase(host, 'shown'), waitFor<Info>(host, 'ko:room', info => !!info.cup.results[match])];
    guessAll(sockets, room, 0);
    await pick;
    sockets[players[1]]!.emit('ko:pick', { match, round: 1, symbol: 'rock' });
    expect((await shown).cup.shown).toEqual({ hands: [null, 'rock'], winner: 1, through: null });
    const { cup } = await decided;
    expect(cup.results[match]).toEqual({ score: [0, 1], by: 'lots' });
    expect(players).toContain(cup.bracket[match]);
  });

  it('a player who is not here when the match begins loses it, and one who comes back in time does not', async () => {
    Object.assign(TIMING, { first: 150, later: 150 });
    const { sockets, room } = await started(4, { wins: 2 });
    const [a, b] = inMatch(room);
    guessAll(sockets, room, 0);
    await vi.waitFor(() => expect(room.phase).toBe('pick'));
    // In the middle of a round there is time to come back
    sockets[a]!.disconnect();
    await sleep(30);
    sockets[a] = await connect(a);
    await join(sockets[a]!, room.code);
    pickBoth(sockets, room, ['paper', 'rock']);
    await vi.waitFor(() => expect(room.score).toEqual([1, 0]));
    sockets[b]!.disconnect();
    await vi.waitFor(() => expect(room.results).toMatchObject({ 2: { by: 'walkover' } }));
    expect(room.bracket[2]).toBe(a);
  });

  it('nothing goes on in an empty room, and the cup continues when somebody comes back', async () => {
    const { sockets, room } = await started(1, { bots: 4 });
    sockets[1]!.disconnect();
    await vi.waitFor(() => expect(room.held).not.toBeNull());
    const before = { match: room.match, round: room.round, phase: room.phase };
    await sleep(100);
    expect({ match: room.match, round: room.round, phase: room.phase }).toEqual(before);
    await join(await connect(1), room.code);
    await vi.waitFor(() => expect(room.held).toBeNull());
  });

  it('a pause stops the clock, and the time that was left is still there', async () => {
    const { sockets, room, host } = await started(3);
    guessAll(sockets, room, 0);
    await vi.waitFor(() => expect(room.phase).toBe('pick'));
    const paused = phase(host, 'pick', i => i.paused !== null);
    sockets[2]!.emit('ko:pause');
    const { cup } = await paused;
    pickBoth(sockets, room, ['paper', 'rock']);
    await sleep(80);
    expect(room.picks).toEqual([null, null]);
    const resumed = phase(host, 'pick', i => i.paused === null);
    for (const socket of Object.values(sockets)) socket.emit('ko:ready', { ready: true });
    expect((await resumed).cup.clock!.remainingMs).toBeGreaterThan(cup.clock!.remainingMs - 40);
  });
});

describe('the players of a cup', () => {
  it('needs three, and the host can add bots', async () => {
    const { room, host, sockets } = await lobby(2);
    host.emit('ko:start', {});
    await sleep(40);
    expect(room.phase).toBe('lobby');
    sockets[2]!.emit('ko:addBot');
    await sleep(40);
    expect(room.bots).toEqual([]);
    for (let i = 0; i < 9; i++) host.emit('ko:addBot');
    await vi.waitFor(() => expect(room.bots).toHaveLength(6));
    expect(new Set(room.bots.map(b => b.username)).size).toBe(6);
    host.emit('ko:removeBot', { userId: room.bots[2]!.userId });
    await vi.waitFor(() => expect(room.bots).toHaveLength(5));
    host.emit('ko:addBot');
    await vi.waitFor(() => expect(room.bots).toHaveLength(6));
    expect(new Set(room.bots.map(b => b.userId)).size).toBe(6);
    // A person takes the place of a bot
    await join(await connect(3), room.code);
    await vi.waitFor(() => expect(room.bots).toHaveLength(5));
  });

  it('one person can play alone against bots, and a cup won by a bot has no winner in the database', async () => {
    Object.assign(TIMING, { guess: 30, first: 30, later: 30 });
    const { room } = await started(1, { bots: 7 });
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 10_000 });
    const [params] = saved() as [unknown[]];
    expect(params.slice(1, 6)).toEqual(['classic', 1, 8, null, [1]]);
    expect(countedUsage()).toEqual(['knockout_started_bots', 'knockout_finished_bots']);
  });

  it('somebody who comes to the results takes the place of a bot only in the next cup', async () => {
    const { room, host } = await lobby(1, 7);
    room.phase = 'over';
    expect((await join(await connect(2), room.code)).players).toHaveLength(9);
    await sleep(40);
    expect(room.bots).toHaveLength(7);
    host.emit('ko:start', {});
    await vi.waitFor(() => expect(room.phase).not.toBe('over'));
    expect(room.bots).toHaveLength(6);
  });

  it('somebody who comes late can watch and guess', async () => {
    const { room } = await started(3);
    const late = await connect(6);
    const state = await join(late, room.code);
    expect(state).toMatchObject({ phase: 'break', cup: { match: 3 } });
    late.emit('ko:guess', { match: 3, side: 1 });
    await vi.waitFor(() => expect(room.guesses.get(6)).toBe(1));
  });

  it('the code of a cup works in the same place as the code of a table', async () => {
    const { roomCode } = await lobby(1);
    const res = await fetch(`${url}/api/games/${roomCode.toLowerCase()}/join`, { method: 'POST', headers: { authorization: `Bearer ${tokenFor(2, 'Matti')}` } });
    expect([res.status, await res.json()]).toEqual([200, { roomCode, knockout: true }]);
    // So a new table must not get the code of a cup
    await fetch(`${url}/api/games`, { method: 'POST', headers: { 'Content-Type': 'application/json', authorization: `Bearer ${tokenFor(2, 'Matti')}` }, body: JSON.stringify({ mode: 'classic', winsRequired: 3 }) });
    const inUse = gameQueriesMock.createGameRow.mock.lastCall![4]!;
    expect([inUse(roomCode), inUse('NONE')]).toEqual([true, false]);
  });
});
