import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { closeAllSockets, connectAs, expectNoEvent, sleep, startServer, waitFor } from './helpers';
import { gameQueriesMock, lobbyGames } from './mocks';

// Guessing room codes and making rooms without end over the socket connections. Every test uses its own users, because the
// limits are counted per user.
vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;

beforeAll(async () => { ({ url, close } = await startServer()); });
afterEach(() => closeAllSockets());
afterAll(async () => close());

const GAMES = {
  flags: { namespace: '/flags', join: 'fq:join', rejected: 'fq:joinRejected', joined: 'fq:state' },
  kpsl: { namespace: '', join: 'room:join', rejected: 'room:joinRejected', joined: 'room:state' },
};
type Game = keyof typeof GAMES;
const LIMIT = 15;
const TOO_MANY = /^Too many wrong room codes/;

const connectTo = (game: Game, userId: number) => connectAs(url, userId, `Pelaaja${userId}`, GAMES[game].namespace);

// Tries to join and tells how it went: "joined" or the message of the rejection
function tryJoin(socket: Socket, game: Game, roomCode: string): Promise<string> {
  const { join, rejected, joined } = GAMES[game];
  const answer = Promise.race([
    waitFor(socket, joined, undefined, 3000).then(() => 'joined'),
    waitFor(socket, rejected, undefined, 3000).then(d => d.message as string),
  ]);
  socket.emit(join, { roomCode });
  return answer;
}

const wrongCode = (i: number) => `W${String(i).padStart(3, '0')}`;
async function guess(socket: Socket, game: Game, count: number, from = 0) {
  const answers: string[] = [];
  for (let i = 0; i < count; i++) answers.push(await tryJoin(socket, game, wrongCode(from + i)));
  return answers;
}

let nextRoom = 0;
// A room that really exists, with its host in it
async function openRoom(game: Game, hostId: number) {
  const host = await connectTo(game, hostId);
  let roomCode: string;
  if (game === 'flags') {
    ({ roomCode } = await host.emitWithAck('fq:create', {}));
  } else {
    roomCode = `R${String(nextRoom++).padStart(3, '0')}`;
    lobbyGames.set(roomCode, { id: 500 + nextRoom, status: 'lobby', hostUserId: hostId });
  }
  expect(await tryJoin(host, game, roomCode)).toBe('joined');
  return { host, roomCode };
}

describe.each(['flags', 'kpsl'] as const)('guessing room codes: %s', (game) => {
  const base = game === 'flags' ? 100 : 200;

  it('too many wrong codes close the connection, and a new connection does not reset the limit', async () => {
    const { roomCode } = await openRoom(game, base);
    const guesser = await connectTo(game, base + 1);
    const answers = await guess(guesser, game, LIMIT);
    expect(answers.every(a => a.startsWith('Room not found'))).toBe(true);

    const closed = waitFor(guesser, 'disconnect', undefined, 3000);
    expect(await tryJoin(guesser, game, wrongCode(LIMIT))).toMatch(TOO_MANY);
    await closed;

    // The answer does not tell that this room exists
    const again = await connectTo(game, base + 1);
    expect(await tryJoin(again, game, roomCode)).toMatch(TOO_MANY);

    // Other players are not affected
    expect(await tryJoin(await connectTo(game, base + 2), game, roomCode)).toBe('joined');
  });

  it('a link with something extra in it is answered like an unknown room, and a code in lower case works', async () => {
    const { roomCode } = await openRoom(game, base + 40);
    const player = await connectTo(game, base + 41);
    for (const odd of [`${roomCode}.`, roomCode.slice(1), '<script>', 'A'.repeat(500)]) {
      expect(await tryJoin(player, game, odd), odd.slice(0, 20)).toMatch(/^Room not found in/);
    }
    expect(await tryJoin(player, game, roomCode.toLowerCase())).toBe('joined');
  });

  it('a few mistyped codes do not stop a player from joining', async () => {
    const { roomCode } = await openRoom(game, base + 10);
    const player = await connectTo(game, base + 11);
    await guess(player, game, 5);
    expect(await tryJoin(player, game, roomCode)).toBe('joined');
  });

  it('reconnecting again and again with the same code does not use up the limit', async () => {
    const { roomCode } = await openRoom(game, base + 20);
    // The room is gone (the server restarted): the page tries the same code on every connection
    for (let i = 0; i < LIMIT + 5; i++) {
      const socket = await connectTo(game, base + 21);
      expect(await tryJoin(socket, game, 'GONE')).toMatch(/^Room not found/);
      socket.disconnect();
    }
    // Coming back to a room that exists works just as well
    for (let i = 0; i < LIMIT + 5; i++) {
      const socket = await connectTo(game, base + 21);
      expect(await tryJoin(socket, game, roomCode)).toBe('joined');
      socket.disconnect();
    }
  });

  it('a player in the room can come back even when the limit is full', async () => {
    const { host, roomCode } = await openRoom(game, base + 30);
    const guesser = await connectTo(game, base + 30);
    await guess(guesser, game, LIMIT);
    expect(await tryJoin(guesser, game, wrongCode(LIMIT))).toMatch(TOO_MANY);
    expect(host.connected).toBe(true);
    expect(await tryJoin(await connectTo(game, base + 30), game, roomCode)).toBe('joined');
  });
});

describe('making rooms', () => {
  const makeRooms = (socket: Socket, event: 'fq:create' | 'tv:create', count: number) =>
    Promise.all(Array.from({ length: count }, () => socket.emitWithAck(event, { solo: true })));

  it('stops at 30 rooms for one player, all games and connections together', async () => {
    const answers = [
      ...await makeRooms(await connectTo('flags', 400), 'fq:create', 15),
      ...await makeRooms(await connectAs(url, 400, 'Pelaaja400', '/trivia'), 'tv:create', 15),
    ];
    expect(answers.every(a => /^[A-Z0-9]{4}$/.test(a.roomCode))).toBe(true);

    const tooMany = { error: expect.stringMatching(/^Too many rooms/) };
    expect(await makeRooms(await connectTo('flags', 400), 'fq:create', 1)).toEqual([tooMany]);
    expect(await makeRooms(await connectAs(url, 400, 'Pelaaja400', '/trivia'), 'tv:create', 1)).toEqual([tooMany]);

    // Other players are not affected
    const [other] = await makeRooms(await connectTo('flags', 401), 'fq:create', 1);
    expect(other.roomCode).toMatch(/^[A-Z0-9]{4}$/);
  });
});

describe('guessing room codes: both games', () => {
  it('the limit is shared', async () => {
    const flags = await connectTo('flags', 300);
    const kpsl = await connectTo('kpsl', 300);
    await guess(flags, 'flags', 8);
    await guess(kpsl, 'kpsl', LIMIT - 8, 8);
    expect(await tryJoin(kpsl, 'kpsl', wrongCode(50))).toMatch(TOO_MANY);
    expect(await tryJoin(flags, 'flags', wrongCode(51))).toMatch(TOO_MANY);
  });

  it('sending many codes at once does not get past the limit while the database is answering', async () => {
    const socket = await connectTo('kpsl', 310);
    gameQueriesMock.getLatestGameByRoomCode.mockClear();
    gameQueriesMock.getLatestGameByRoomCode.mockImplementation(async (roomCode: string) => {
      await sleep(200);
      return lobbyGames.get(roomCode) ?? null;
    });
    const closed = waitFor(socket, 'disconnect', undefined, 3000);
    for (let i = 0; i < LIMIT; i++) socket.emit('room:join', { roomCode: wrongCode(i) });
    // Every allowed code is now being looked for, and none has an answer yet
    await vi.waitFor(() => expect(gameQueriesMock.getLatestGameByRoomCode).toHaveBeenCalledTimes(LIMIT));
    for (let i = LIMIT; i < 35; i++) socket.emit('room:join', { roomCode: wrongCode(i) });
    await closed;
    expect(gameQueriesMock.getLatestGameByRoomCode).toHaveBeenCalledTimes(LIMIT);
    gameQueriesMock.getLatestGameByRoomCode.mockImplementation(async (roomCode: string) => lobbyGames.get(roomCode) ?? null);
  });

  it('rock-paper-scissors does not tell an outsider that a room exists', async () => {
    const { roomCode } = await openRoom('kpsl', 320);
    const outsider = await connectTo('kpsl', 321);
    for (const code of [wrongCode(0), roomCode]) {
      const silent = expectNoEvent(outsider, 'error:message', 300);
      outsider.emit('game:start', { roomCode: code });
      await silent;
      const answer = waitFor(outsider, 'error:message', undefined, 3000);
      outsider.emit('game:replay', { roomCode: code });
      expect((await answer).message, code).toBe('Room not found on the server');
    }
  });
});
