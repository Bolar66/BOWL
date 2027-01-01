import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { MAX_CONNECTIONS } from '../../src/realtime/connectionLimit';
import { tellAboutUpdate } from '../../src/realtime/socketServer';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { defaultQuery, lobbyGames, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
afterEach(() => {
  closeAllSockets();
  poolMock.query.mockImplementation(defaultQuery);
});
afterAll(async () => close());

const openMany = async (count: number, userId: number, namespace: string) => {
  const sockets = [];
  for (let i = 0; i < count; i++) sockets.push(await connectAs(url, userId, 'Ville', namespace));
  return sockets;
};

// Otherwise the players would only see that the connection is lost
it('everybody is told when the server is being updated', async () => {
  const { io } = await import('../../src/index');
  const sockets = await Promise.all(['', '/flags', '/trivia', '/shuffleboard', '/knockout', '/last-card', '/fifty-two', '/holdem', '/presence'].map(namespace => connectAs(url, 5, 'Aino', namespace)));
  const told = Promise.all(sockets.map(socket => waitFor(socket, 'server:updating')));
  tellAboutUpdate(io);
  await told;
});

describe('the connections of one player', () => {
  it.each(['', '/flags', '/trivia', '/presence'])('the oldest is closed when there are too many (%s)', async namespace => {
    const other = await connectAs(url, 2, 'Aino', namespace);
    const sockets = await openMany(MAX_CONNECTIONS, 1, namespace);
    await sleep(50);
    expect(sockets.every(s => s.connected)).toBe(true);
    sockets.push(...await openMany(2, 1, namespace));
    await vi.waitFor(() => expect(sockets.map(s => s.connected)).toEqual([false, false, ...Array<boolean>(MAX_CONNECTIONS).fill(true)]));
    expect(other.connected).toBe(true);
    // A closed connection makes room for a new one
    sockets[sockets.length - 1]!.disconnect();
    await sleep(50);
    const again = await connectAs(url, 1, 'Ville', namespace);
    await sleep(50);
    expect([again.connected, sockets[2]!.connected]).toEqual([true, true]);
  });

  it('share the limit of the chat', async () => {
    lobbyGames.set('CHAT', { id: 1, status: 'lobby', hostUserId: 3 });
    const listener = await connectAs(url, 4, 'Aino');
    const sockets = await openMany(3, 3, '');
    for (const s of [sockets[0]!, listener]) {
      const state = waitFor(s, 'room:state');
      s.emit('room:join', { roomCode: 'CHAT' });
      await state;
    }
    const heard = vi.fn();
    listener.on('chat:message', heard);
    const slowdown = waitFor(sockets[2]!, 'chat:slowdown');
    for (const s of sockets) for (let i = 0; i < 4; i++) s.emit('chat:send', { roomCode: 'CHAT', text: 'x' });
    await slowdown;
    await sleep(100);
    expect(heard).toHaveBeenCalledTimes(5);
  });
});

// A room of each game, made by the player 1
const GAMES = [
  {
    game: 'rock-paper-scissors', namespace: '', prefix: 'room', limit: 4,
    make: async (_host: Socket) => {
      const roomCode = `JN${nextRoom++}K`;
      lobbyGames.set(roomCode, { id: 700, status: 'lobby', hostUserId: 1 });
      return roomCode;
    },
  },
  { game: 'flag quiz', namespace: '/flags', prefix: 'fq', limit: 8, make: async (host: Socket) => (await host.emitWithAck('fq:create', { solo: false })).roomCode as string },
  { game: 'trivia show', namespace: '/trivia', prefix: 'tv', limit: 6, make: async (host: Socket) => (await host.emitWithAck('tv:create', { solo: false })).roomCode as string },
];
let nextRoom = 2;

describe.each(GAMES)('joining while the database is slow ($game)', ({ namespace, prefix, limit, make }) => {
  // The pictures of these players take a moment to arrive
  const slowFor = (ids: number[]) => poolMock.query.mockImplementation(async (sql, params = []) => {
    if (/avatar_image FROM users/.test(sql) && ids.includes(params[0] as number)) await sleep(200);
    return defaultQuery(sql, params);
  });
  // The players of the room, as the server tells them to someone who comes in
  async function join(socket: Socket, roomCode: string): Promise<number[]> {
    let players: { userId: number }[] = [];
    socket.on(`${prefix}:players`, (d: { players: { userId: number }[] }) => { players = d.players; });
    const state = waitFor(socket, `${prefix}:state`);
    socket.emit(`${prefix}:join`, { roomCode });
    const { players: inState } = await state;
    return (inState ?? players).map((p: { userId: number }) => p.userId);
  }

  it('a player whose connection closes meanwhile does not stay in the room', async () => {
    slowFor([2]);
    const host = await connectAs(url, 1, 'Ville', namespace);
    const roomCode = await make(host);
    await join(host, roomCode);
    const visitor = await connectAs(url, 2, 'Aino', namespace);
    visitor.emit(`${prefix}:join`, { roomCode });
    await sleep(80);
    visitor.disconnect();
    await sleep(300);
    expect(await join(await connectAs(url, 3, 'Matti', namespace), roomCode)).toEqual([1, 3]);
  });

  it('players who come at the same moment do not get past the limit of the room', async () => {
    const late = [21, 22, 23];
    slowFor(late);
    const host = await connectAs(url, 1, 'Ville', namespace);
    const roomCode = await make(host);
    await join(host, roomCode);
    for (let i = 2; i < limit; i++) await join(await connectAs(url, i, `Player${i}`, namespace), roomCode);
    const sockets = await Promise.all(late.map(id => connectAs(url, id, `Player${id}`, namespace)));
    const got = vi.fn();
    const full = vi.fn();
    for (const s of sockets) {
      s.on(`${prefix}:state`, got);
      s.on(`${prefix}:joinRejected`, full);
      s.emit(`${prefix}:join`, { roomCode });
    }
    await sleep(500);
    expect([got.mock.calls.length, full.mock.calls.length]).toEqual([1, 2]);
    expect(full).toHaveBeenCalledWith({ message: 'The room is full' });
  });

  it('a player gets in without a picture when the database does not answer', async () => {
    const host = await connectAs(url, 1, 'Ville', namespace);
    const roomCode = await make(host);
    poolMock.query.mockImplementation(async (sql, params = []) => {
      if (/avatar_image FROM users/.test(sql)) throw new Error('the database is down');
      return defaultQuery(sql, params);
    });
    expect(await join(host, roomCode)).toEqual([1]);
  });
});
