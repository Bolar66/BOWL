import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import type { OwnCards } from '../../../shared/holdem';
import { POKER_DECK } from '../../../shared/poker';
import { TIMING } from '../../src/games/holdem/clock';
import { roomInfo, rooms, type Room } from '../../src/games/holdem/rooms';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

const NS = '/holdem';
const NAMES = ['Ville', 'Matti', 'Kaisa', 'Aino', 'Eetu', 'Liisa', 'Onni'];
const REAL_TIMING = structuredClone(TIMING);
type Info = ReturnType<typeof roomInfo> & { mine: OwnCards | null };

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => {
  poolMock.query.mockReset().mockImplementation(defaultQuery);
  // Fast, but a player has as long as before to decide
  Object.assign(TIMING, REAL_TIMING, { deal: 10, dealEach: 0, helped: 1, bot: 1, botMore: 1, botHard: 1, collect: 1, look: 1, runOut: 1, river: 1, show: 5, won: 5, fold: 5 });
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

const connect = (id: number) => connectAs(url, id, NAMES[id - 1]!, NS);
async function join(socket: Socket, roomCode: string) {
  const state = waitFor<Info>(socket, 'he:state');
  socket.emit('he:join', { roomCode });
  return state;
}
async function lobby(count: number, { bots = 0, solo = false } = {}) {
  const sockets: Record<number, Socket> = {};
  let roomCode = '';
  for (let id = 1; id <= count; id++) {
    const socket = sockets[id] = await connect(id);
    if (id === 1) ({ roomCode } = await socket.emitWithAck('he:create', { solo }));
    await join(socket, roomCode);
  }
  const room = rooms.get(roomCode)!;
  for (let i = 0; i < bots; i++) sockets[1]!.emit('he:addBot');
  if (!solo) await vi.waitFor(() => expect(room.bots).toHaveLength(bots));
  return { sockets, roomCode, room, host: sockets[1]! };
}

// These cards, in the order of the seats. Player 1 has the button.
function arrange(room: Room, hands: string[], shared = '2c 7d 9h Jc 3s') {
  const table = room.table!;
  const old = table.seats;
  table.seats = [...old].sort((a, b) => (a < 0 ? 100 - a : a) - (b < 0 ? 100 - b : b));
  const to = new Map(old.map((id, i) => [id, table.seats[(i - table.button + old.length) % old.length]!]));
  const turned = <T,>(record: Record<number, T>) => Object.fromEntries(Object.entries(record).map(([id, value]) => [to.get(Number(id))!, value])) as Record<number, T>;
  Object.assign(table, {
    dealt: table.dealt.map(id => to.get(id)!), turn: to.get(table.turn!)!, chips: turned(table.chips), bets: turned(table.bets), paid: turned(table.paid),
    small: (table.small - table.button + old.length) % old.length, big: (table.big - table.button + old.length) % old.length, button: 0,
  });
  table.seats.forEach((id, i) => { table.cards[id] = hands[i]!.split(' '); });
  table.deck = [...shared.split(' '), ...POKER_DECK.slice(0, 5)];
}
// A game that waits for the first decision, with these cards
async function betting(count: number, hands: string[], options: Parameters<typeof lobby>[1] & { settings?: object } = {}) {
  const game = await lobby(count, options);
  Object.assign(TIMING, { deal: 60 });
  game.host.emit('he:start', { settings: options.settings });
  await vi.waitFor(() => expect(game.room.phase).toBe('deal'), { interval: 5 });
  arrange(game.room, hands);
  Object.assign(TIMING, { deal: 10 });
  await vi.waitFor(() => expect(game.room.phase).toBe('bet'));
  return game;
}
const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO holdem_games/.test(sql)).map(([, params]) => params as unknown[]);
const turnOf = (room: Room, id: number) => vi.waitFor(() => expect([room.phase, room.table!.turn]).toEqual(['bet', id]));

const ACES = 'Ah Ad';
const KINGS = 'Kh Kd';
const LOW = '4c 5c';

// Every device does this on its own turn
function playByItself(sockets: Record<number, Socket>, act: (socket: Socket, info: Info) => void) {
  for (const [id, socket] of Object.entries(sockets)) socket.on('he:room', (info: Info) => { if (!info.paused && info.game?.turn === Number(id)) act(socket, info); });
}

describe("a game of Texas hold'em", () => {
  it('a tournament ends when one player has all the chips, and it is saved', async () => {
    const { sockets, room, host, roomCode } = await lobby(3);
    playByItself(sockets, (socket, { mine }) => (mine!.can!.raise ? socket.emit('he:raise', { to: mine!.can!.raise.most }) : socket.emit('he:call')));
    host.emit('he:start', {});
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 15_000 });
    const table = room.table!;
    expect(Object.values(table.chips).sort((a, b) => b - a)).toEqual([3000, 0, 0]);
    const [params] = saved();
    const [code, game, hands, players, ids, places, chips, pots, biggest] = params as [string, string, number, number, number[], number[], number[], number[], number[]];
    expect([code, game, hands, players]).toEqual([roomCode, 'tournament', table.hand, 3]);
    expect(places[0]).toBe(1);
    expect(chips[0]).toBe(3000);
    expect(room.wins).toEqual({ [ids[0]!]: 1 });
    expect(pots[0]).toBeGreaterThan(0);
    expect(biggest[0]).toBeGreaterThanOrEqual(2000);
    expect(countedUsage()).toEqual(['holdem_started_friends', 'holdem_finished_friends']);
    host.emit('he:toLobby');
    await waitFor<Info>(host, 'he:room', info => info.phase === 'lobby' && info.game === null);
  });

  it('a table game lasts for the chosen number of hands, and the result is what was won', async () => {
    const { room, host } = await lobby(1, { bots: 2 });
    Object.assign(TIMING, { bet: 1 });
    host.emit('he:start', { settings: { game: 'table', hands: 10 } });
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 15_000 });
    expect(room.table!.hand).toBe(10);
    expect(room.table!.blinds).toEqual({ small: 10, big: 20 });
    const { game } = roomInfo(room);
    expect(Object.values(game!.scores).reduce((a, b) => a + b, 0)).toBe(0);
    expect(saved()[0]!.slice(1, 4)).toEqual(['table', 10, 3]);
  });

  it('nobody is told the cards of the others, the rest of the pack, or the hand that a loser did not show', async () => {
    const { sockets, room } = await betting(3, [ACES, KINGS, LOW]);
    const heard: Info[] = [];
    sockets[3]!.on('he:room', (info: Info) => heard.push(info));
    // Player 1 bets last, so the kings are beaten before they are shown
    playByItself(sockets, (socket, { mine, game }) => {
      if (socket === sockets[1] && game!.shared.length === 5 && mine!.can!.raise) socket.emit('he:raise', { to: mine!.can!.raise.from });
      else socket.emit('he:call');
    });
    sockets[1]!.emit('he:call');
    await vi.waitFor(() => expect(heard.some(info => info.phase === 'end')).toBe(true));
    const first = heard.filter(info => info.game!.hand === 1);
    const text = JSON.stringify(first.map(({ mine: _, ...info }) => info));
    for (const card of KINGS.split(' ')) expect(text).not.toContain(`"${card}"`);
    // The shared cards were told only when they were opened
    for (const card of ['2c', '3s']) expect(JSON.stringify(first.filter(info => info.game!.shared.length === 0))).not.toContain(`"${card}"`);
    expect(first.filter(info => info.phase === 'bet').every(info => !JSON.stringify(info.game).includes('"Ah"'))).toBe(true);
    const { game } = first.find(info => info.phase === 'end')!;
    expect(game!.open).toEqual({ 1: ACES.split(' ') });
    expect(game!.wins).toEqual([{ by: 1, amount: 120, name: 'Pair of aces' }]);
    expect(room.table).not.toBeNull();
  });

  it('opens the hands at once when nobody can bet any more', async () => {
    Object.assign(TIMING, { collect: 40 });
    const { sockets } = await betting(2, [ACES, KINGS]);
    const opened = waitFor<Info>(sockets[2]!, 'he:room', info => info.phase === 'board' && Object.keys(info.game!.open).length === 2);
    sockets[1]!.emit('he:raise', { to: 1000 });
    await waitFor<Info>(sockets[2]!, 'he:room', info => info.game!.turn === 2);
    sockets[2]!.emit('he:call');
    expect((await opened).game!.shared).toEqual([]);
    const over = await waitFor<Info>(sockets[2]!, 'he:room', info => info.phase === 'over');
    expect(over.game).toMatchObject({ chips: { 1: 2000, 2: 0 }, out: { 2: 2 } });
  });

  it('wrong moves do nothing', async () => {
    const { room, sockets } = await betting(4, [ACES, KINGS, LOW, 'Qh Js']);
    // The first decision is player 4's
    await turnOf(room, 4);
    sockets[1]!.emit('he:raise', { to: 100 });
    sockets[1]!.emit('he:fold');
    for (const to of [30, 45, -40, 2000, 1e9, 'all', null]) sockets[4]!.emit('he:raise', { to });
    await sleep(60);
    expect(room.table).toMatchObject({ turn: 4, bets: { 1: 0, 2: 10, 3: 20, 4: 0 }, folded: [] });
    sockets[4]!.emit('he:raise', { to: 60 });
    await turnOf(room, 1);
    expect(room.table!.price).toBe(60);
  });

  it('checks for a player who is late if it costs nothing, and folds if it does', async () => {
    Object.assign(TIMING, { bet: 200 });
    const { room, sockets } = await betting(2, [ACES, KINGS]);
    sockets[1]!.emit('he:call');
    await vi.waitFor(() => expect(room.table!.shared.length).toBeGreaterThanOrEqual(3));
    // The big blind was late, and it cost nothing
    expect(room.table!.folded).not.toContain(2);
    expect(room.players.get(2)!.missed).toBeGreaterThan(0);
    await vi.waitFor(() => expect(room.players.get(2)!.missed).toBe(2), { timeout: 3_000 });
    const helped = await waitFor<Info>(sockets[2]!, 'he:room', info => info.game!.helped.includes(2));
    expect(helped.game!.helped).toContain(2);
    sockets[2]!.emit('he:back');
    await vi.waitFor(() => expect(room.players.get(2)!.missed).toBeLessThan(2));
  });

  it('a player who comes back gets the own cards and the turn', async () => {
    const { room, sockets, roomCode } = await betting(2, [ACES, KINGS]);
    sockets[1]!.close();
    await vi.waitFor(() => expect(room.players.get(1)!.sockets.size).toBe(0));
    const back = await connect(1);
    const state = await join(back, roomCode);
    expect(state.mine).toEqual({ cards: ACES.split(' '), can: { call: 10, raise: { from: 40, most: 1000 } } });
    back.emit('he:call');
    await turnOf(room, 2);
  });

  it('a tournament against bots ends when the player is out', async () => {
    const { host, room } = await lobby(1, { solo: true });
    expect(room.bots).toHaveLength(3);
    playByItself({ 1: host }, (socket, { mine }) => (mine!.can!.raise ? socket.emit('he:raise', { to: mine!.can!.raise.most }) : socket.emit('he:call')));
    host.emit('he:start', {});
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 15_000 });
    const { game } = roomInfo(room);
    expect(1 in game!.out || Object.keys(game!.out).length === 3).toBe(true);
    expect(countedUsage()).toEqual(['holdem_started_bots', 'holdem_finished_bots']);
  });

  it('somebody who comes to the results takes the place of a bot only in the next game', async () => {
    const { room, host } = await lobby(1, { bots: 5 });
    room.phase = 'over';
    expect((await join(await connect(2), room.code)).players).toHaveLength(7);
    await sleep(40);
    expect(room.bots).toHaveLength(5);
    host.emit('he:start', {});
    await vi.waitFor(() => expect(room.table!.seats).toHaveLength(6));
    expect(room.bots).toHaveLength(4);
  });

  it('nothing happens during a pause, one person alone cannot start, and the seventh does not fit', async () => {
    const { host, room, roomCode } = await lobby(6);
    const seventh = await connect(7);
    const rejected = waitFor<{ message: string }>(seventh, 'he:joinRejected');
    seventh.emit('he:join', { roomCode });
    expect((await rejected).message).toMatch(/full/i);
    host.emit('he:start', {});
    await vi.waitFor(() => expect(room.phase).toBe('bet'));
    host.emit('he:pause');
    await vi.waitFor(() => expect(room.paused).not.toBeNull());
    const { turn } = room.table!;
    host.emit('he:fold');
    await sleep(30);
    expect(room.table!.turn).toBe(turn);
    const alone = await lobby(1);
    alone.host.emit('he:start', {});
    await sleep(30);
    expect(alone.room.phase).toBe('lobby');
  });

  it('only the host changes the settings, and wrong ones are not taken', async () => {
    const { sockets, room, host } = await lobby(2);
    sockets[2]!.emit('he:settings', { settings: { game: 'table' } });
    host.emit('he:settings', { settings: { game: 'casino', hands: 7 } });
    await sleep(40);
    expect(room.settings).toEqual({ game: 'tournament', hands: 10 });
    host.emit('he:settings', { settings: { game: 'table', hands: 30 } });
    await vi.waitFor(() => expect(room.settings).toEqual({ game: 'table', hands: 30 }));
  });
});
