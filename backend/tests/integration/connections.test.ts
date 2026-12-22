import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_CONNECTIONS } from '../../src/realtime/connectionLimit';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { lobbyGames } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
afterEach(closeAllSockets);
afterAll(async () => close());

const openMany = async (count: number, userId: number, namespace: string) => {
  const sockets = [];
  for (let i = 0; i < count; i++) sockets.push(await connectAs(url, userId, 'Ville', namespace));
  return sockets;
};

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
