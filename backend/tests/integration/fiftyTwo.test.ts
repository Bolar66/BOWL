import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { mayTell, playableIn, type OwnHand } from '../../../shared/fiftyTwo';
import { POKER_DECK } from '../../../shared/poker';
import { TIMING } from '../../src/games/fiftyTwo/clock';
import { roomInfo, rooms, type Room } from '../../src/games/fiftyTwo/rooms';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

const NS = '/fifty-two';
const NAMES = ['Ville', 'Matti', 'Kaisa', 'Aino', 'Eetu', 'Liisa', 'Onni'];
const REAL_TIMING = structuredClone(TIMING);
type Info = ReturnType<typeof roomInfo> & { mine: OwnHand | null };

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => {
  poolMock.query.mockReset().mockImplementation(defaultQuery);
  // Fast, but a player has as long as before to decide
  Object.assign(TIMING, REAL_TIMING, { deal: 10, dealEach: 0, chosen: 1, look: 1, bot: 1, botMore: 1, pass: 1, passMore: 1, say: 1, trick: 1, taken: 1, score: 5, best: 5 });
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

const connect = (id: number) => connectAs(url, id, NAMES[id - 1]!, NS);
async function join(socket: Socket, roomCode: string) {
  const state = waitFor<Info>(socket, 'ft:state');
  socket.emit('ft:join', { roomCode });
  return state;
}
async function lobby(count: number, { bots = 0, solo = false } = {}) {
  const sockets: Record<number, Socket> = {};
  let roomCode = '';
  for (let id = 1; id <= count; id++) {
    const socket = sockets[id] = await connect(id);
    if (id === 1) ({ roomCode } = await socket.emitWithAck('ft:create', { solo }));
    await join(socket, roomCode);
  }
  const room = rooms.get(roomCode)!;
  for (let i = 0; i < bots; i++) sockets[1]!.emit('ft:addBot');
  if (!solo) await vi.waitFor(() => expect(room.bots).toHaveLength(bots));
  return { sockets, roomCode, room, host: sockets[1]! };
}

// These hands, in the order of the seats. Player 1 is the first on the left of the dealer.
function arrange(room: Room, hands: string[]) {
  const table = room.table!;
  table.seats = [...table.seats].sort((a, b) => (a < 0 ? 100 - a : a) - (b < 0 ? 100 - b : b));
  table.dealer = table.seats.length - 1;
  table.seats.forEach((id, i) => { table.hands[id] = hands[i]!.split(' '); });
  table.pack = POKER_DECK.filter(card => !hands.some(hand => hand.includes(card)));
}
// A game that is waiting for the cards to change, with these hands
async function swapping(count: number, hands: string[], options: Parameters<typeof lobby>[1] = {}) {
  const game = await lobby(count, options);
  Object.assign(TIMING, { deal: 60 });
  game.host.emit('ft:start', {});
  await vi.waitFor(() => expect(game.room.phase).toBe('deal'), { interval: 5 });
  arrange(game.room, hands);
  await vi.waitFor(() => expect(game.room.phase).toBe('swap'));
  return game;
}
async function telling(count: number, hands: string[], options: Parameters<typeof lobby>[1] = {}) {
  const game = await swapping(count, hands, options);
  for (const socket of Object.values(game.sockets)) socket.emit('ft:swap', { cards: [] });
  await vi.waitFor(() => expect(game.room.phase).toBe('call'));
  return game;
}
const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO fifty_two_games/.test(sql)).map(([, params]) => params as unknown[]);

const NINES = '9h 9s Kd 4c 2h';
const TENS = 'Th Ts 8d 4h 2c';
const NOTHING = 'Ah Kc 7s 5c 3h';

// Every device keeps its cards, tells every hand and plays the first card that is allowed
function playByItself(sockets: Record<number, Socket>) {
  for (const [name, socket] of Object.entries(sockets)) {
    const id = Number(name);
    socket.on('ft:room', ({ phase, game, mine, paused }: Info) => {
      if (paused || !game || !mine) return;
      if (phase === 'swap' && !mine.swap) socket.emit('ft:swap', { cards: mine.hand.slice(0, 1) });
      if (game.turn !== id) return;
      if (phase === 'call' && mayTell(mine.hand, game.told)) socket.emit('ft:tell', { aloud: true });
      if (phase === 'trick') socket.emit('ft:play', { card: playableIn(game.trick, mine.hand)[0] });
    });
  }
}

describe('a game of 52', () => {
  it('friends play to 52 points, and the result is saved', async () => {
    // A connection may send only so many messages in a second. If one is dropped, the game plays for the player soon.
    Object.assign(TIMING, { swap: 60, tell: 60, play: 60 });
    const { sockets, room, host, roomCode } = await lobby(3);
    playByItself(sockets);
    host.emit('ft:start', {});
    await vi.waitFor(() => expect(room.table?.deal ?? 0).toBeGreaterThan(2), { timeout: 15_000 });
    const dealers = room.table!.dealer;
    expect(dealers).toBeGreaterThanOrEqual(0);
    // Not all of it is played here
    for (const id of room.table!.seats) room.scores[id] = 51;
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 15_000 });
    const [params] = saved();
    const [code, deals, players, , ids, places, points] = params as [string, number, number, boolean, number[], number[], number[]];
    expect([code, deals, players]).toEqual([roomCode, room.table!.deal, 3]);
    expect([...ids].sort()).toEqual([1, 2, 3]);
    expect(places[0]).toBe(1);
    expect(points).toEqual([...points].sort((a, b) => b - a));
    expect(points[0]).toBeGreaterThanOrEqual(52);
    expect(countedUsage()).toEqual(['fiftytwo_started_friends', 'fiftytwo_finished_friends']);
    host.emit('ft:toLobby');
    await waitFor<Info>(host, 'ft:room', info => info.phase === 'lobby' && info.game === null);
  });

  it('a deal has three rounds, and it is played to its end although somebody already has 52 points', async () => {
    const { room, sockets } = await telling(2, [NINES, TENS]);
    playByItself(sockets);
    room.scores[1] = 60;
    sockets[1]!.emit('ft:tell', { aloud: true });
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 8_000 });
    expect(room.table!.deal).toBe(1);
    expect(room.table!.results.map(r => [r.what, r.round])).toEqual([['hand', 1], ['hand', 2], ['trick', 3], ['best', 3]]);
    expect(room.wins).toEqual({ 1: 1 });
  });

  it('a straight flush ends the game at once', async () => {
    const { room, sockets } = await swapping(2, ['5h 6h 7h 8h 9h', TENS]);
    const over = waitFor<Info>(sockets[2]!, 'ft:room', info => info.phase === 'best');
    for (const socket of Object.values(sockets)) socket.emit('ft:swap', { cards: [] });
    const { game } = await over;
    expect(game).toMatchObject({ open: { 1: ['5h', '6h', '7h', '8h', '9h'] }, scores: { 1: 52, 2: 0 } });
    expect(Object.keys(game!.open!)).toEqual(['1']);
    await vi.waitFor(() => expect(room.phase).toBe('over'));
    expect(saved()[0]!.slice(1, 4)).toEqual([1, 2, true]);
  });

  it('nobody is told the cards of the others or the pack, or who kept quiet on purpose', async () => {
    const { sockets, room } = await swapping(3, [NOTHING, NINES, TENS]);
    const heard: Info[] = [];
    sockets[3]!.on('ft:room', (info: Info) => heard.push(info));
    for (const socket of Object.values(sockets)) socket.emit('ft:swap', { cards: [] });
    await vi.waitFor(() => expect(heard.some(info => info.game!.turn === 2)).toBe(true));
    // The same clock is seen for somebody who has nothing to tell
    sockets[2]!.emit('ft:tell', { aloud: false });
    sockets[3]!.on('ft:room', ({ game }: Info) => { if (game!.turn === 3) sockets[3]!.emit('ft:tell', { aloud: true }); });
    await vi.waitFor(() => expect(heard.some(info => info.phase === 'score')).toBe(true));
    const text = JSON.stringify(heard.map(({ mine: _, ...info }) => info));
    for (const card of [...NOTHING.split(' '), ...NINES.split(' '), ...room.table!.pack]) expect(text).not.toContain(`"${card}"`);
    const { game } = heard.find(info => info.phase === 'score')!;
    expect(game!.said[1]).toEqual({ text: 'Pass', pass: true });
    expect(game!.said[2]).toEqual(game!.said[1]);
    expect(game!.results).toEqual([{ what: 'hand', round: 1, winners: [3], points: 1, kind: 1, name: null }]);
  });

  it('the clock looks the same whether the player in turn has something to tell or not', async () => {
    Object.assign(TIMING, { pass: 200 });
    const clocks: Record<number, unknown> = {};
    for (const [i, hand] of [NOTHING, NINES].entries()) {
      const { sockets } = await telling(2, [hand, TENS]);
      const info = await join(await connect(2), Object.values(sockets)[0] ? [...rooms.keys()].pop()! : '');
      clocks[i] = [info.game!.turn, info.game!.clock?.totalMs];
      closeAllSockets();
    }
    expect(clocks[0]).toEqual([1, REAL_TIMING.tell]);
    expect(clocks[1]).toEqual(clocks[0]);
  });

  it('wrong moves do nothing', async () => {
    const { room, sockets } = await swapping(4, [NINES, TENS, NOTHING, 'Qh Js 6d 6c 8s']);
    for (const cards of [['Th'], ['9h', '9s', 'Kd', '4c'], ['9h', '9h'], ['XX'], 'no']) sockets[1]!.emit('ft:swap', { cards });
    sockets[1]!.emit('ft:play', { card: '9h' });
    sockets[1]!.emit('ft:tell', { aloud: true });
    await sleep(60);
    expect(room.table!.chosen).toEqual({});
    for (const socket of Object.values(sockets)) socket.emit('ft:swap', { cards: [] });
    await vi.waitFor(() => expect(room.phase).toBe('call'));
    // Not this player's turn
    sockets[2]!.emit('ft:tell', { aloud: true });
    await sleep(40);
    expect(room.table!.asked).toBe(0);
  });

  it('the others wait for a decision only so long, and the game plays for somebody who does not answer twice', async () => {
    Object.assign(TIMING, { tell: 30, play: 5_000 });
    const { room, host } = await swapping(1, [NINES, TENS], { bots: 1 });
    // The hand is told when the time runs out, because only a told hand gets points. It is seen only for a moment.
    const told = waitFor<Info>(host, 'ft:room', ({ game }) => !!game?.said[1]);
    // Only now, so that the first round does not go by before somebody listens
    TIMING.swap = 30;
    host.emit('ft:swap', { cards: [] });
    expect((await told).game!.said[1]).toEqual({ text: 'Pair', pass: false });
    await vi.waitFor(() => expect(room.players.get(1)!.missed).toBe(2));
    // Without this the turns would now last five seconds each
    await vi.waitFor(() => expect(room.table!.deal).toBeGreaterThan(1), { timeout: 4_000 });
  });

  it('the cards that were picked are changed when the time runs out, also for somebody whose connection was cut', async () => {
    TIMING.swap = 150;
    const { room, sockets } = await swapping(3, [NINES, TENS, NOTHING]);
    const told: Info[] = [];
    sockets[3]!.on('ft:room', (info: Info) => told.push(info));
    sockets[1]!.emit('ft:pick', { cards: ['Kd'] });
    // The last ones count, and wrong ones are not taken
    sockets[1]!.emit('ft:pick', { cards: ['4c', '2h'] });
    for (const cards of [['Th'], ['4c', '4c'], ['9h', '9s', 'Kd', '4c', '2h']]) sockets[1]!.emit('ft:pick', { cards });
    sockets[2]!.emit('ft:pick', { cards: ['8d'] });
    await vi.waitFor(() => expect(room.table!.picked).toEqual({ 1: ['4c', '2h'], 2: ['8d'] }));
    sockets[2]!.close();
    // Nobody is told of it, and it does not count as a decision
    expect(room.phase).toBe('swap');
    expect(JSON.stringify(told)).not.toMatch(/picked|4c|8d/);
    await vi.waitFor(() => expect(room.phase).toBe('call'));
    expect(room.table!.given).toEqual({ 1: ['4c', '2h'], 2: ['8d'], 3: [] });
    expect([1, 3].map(id => room.players.get(id)!.missed)).toEqual([0, 1]);
  });

  it('a player who comes back gets the own cards and the turn', async () => {
    const { room, sockets, roomCode } = await telling(2, [NINES, TENS]);
    sockets[1]!.close();
    await vi.waitFor(() => expect(room.players.get(1)!.sockets.size).toBe(0));
    const back = await connect(1);
    const state = await join(back, roomCode);
    if (state.game!.turn === 1) {
      expect(state.mine).toEqual({ hand: NINES.split(' '), swap: [] });
      back.emit('ft:tell', { aloud: false });
    }
    await vi.waitFor(() => expect(room.table!.said[1]).toBeDefined());
  });

  it('a solo game has three bots, starts at once and stops when the player leaves', async () => {
    const { host, room } = await lobby(1, { solo: true });
    expect(room.bots).toHaveLength(3);
    host.emit('ft:start', {});
    await vi.waitFor(() => expect(room.phase).toBe('swap'));
    expect(room.table!.seats).toHaveLength(4);
    expect(countedUsage()).toEqual(['fiftytwo_started_bots']);
    host.emit('ft:pause');
    await waitFor<Info>(host, 'ft:room', info => info.paused !== null);
    host.emit('ft:swap', { cards: [] });
    await sleep(30);
    expect(room.table!.chosen[1]).toBeUndefined();
  });

  it('somebody who comes to the results takes the place of a bot only in the next game', async () => {
    const { room, host } = await lobby(1, { bots: 5 });
    room.phase = 'over';
    expect((await join(await connect(2), room.code)).players).toHaveLength(7);
    await sleep(40);
    expect(room.bots).toHaveLength(5);
    host.emit('ft:start', {});
    await vi.waitFor(() => expect(room.table!.seats).toHaveLength(6));
    expect(room.bots).toHaveLength(4);
  });

  it('one person alone cannot start, and the seventh does not fit', async () => {
    const { host, room, roomCode } = await lobby(6);
    const seventh = await connect(7);
    const rejected = waitFor<{ message: string }>(seventh, 'ft:joinRejected');
    seventh.emit('ft:join', { roomCode });
    expect((await rejected).message).toMatch(/full/i);
    expect(room.players.size).toBe(6);
    host.emit('ft:start', {});
    await vi.waitFor(() => expect(room.phase).toBe('swap'));
    const alone = await lobby(1);
    alone.host.emit('ft:start', {});
    await sleep(30);
    expect(alone.room.phase).toBe('lobby');
  });
});
