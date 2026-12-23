import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQuizRoom } from '../../src/api/quizRooms';
import { AuthError, NO_ANSWER, NO_CONNECTION, request } from '../../src/api/request';

// A socket that the test drives: what the page asked, and how the connection answers
const sockets = vi.hoisted(() => [] as { active: boolean; closed: boolean; on: (event: string, handler: (...args: never[]) => void) => void; hear: (event: string, arg?: unknown) => void; asked: unknown[]; answer: (err: Error | null, res?: unknown) => void }[]);
vi.mock('socket.io-client', () => ({ io: () => {
  const handlers: Record<string, (arg?: unknown) => void> = {};
  const socket = {
    active: true, closed: false, asked: [] as unknown[], answer: vi.fn<(err: Error | null, res?: unknown) => void>(),
    on: (event: string, handler: (arg?: unknown) => void) => { handlers[event] = handler; },
    hear: (event: string, arg?: unknown) => handlers[event]?.(arg),
    connect: vi.fn(),
    disconnect: () => { socket.closed = true; },
    timeout: () => ({ emit: (event: string, options: unknown, done: typeof socket.answer) => { socket.asked = [event, options]; socket.answer = done; } }),
  };
  sockets.push(socket as never);
  return socket;
} }));

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const answer = (body: string, status = 200) => { const fetch = vi.fn(async () => new Response(body, { status })); vi.stubGlobal('fetch', fetch); return fetch; };

describe('requests to the server', () => {
  it('without a network the player is told so in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(request('/games')).rejects.toThrow(NO_CONNECTION);
  });

  it('a web page in the place of an answer is not shown as an error of JSON', async () => {
    answer('<!DOCTYPE html><html></html>', 502);
    await expect(request('/games')).rejects.toThrow(NO_ANSWER);
  });

  it('the server’s own reason is shown, and without one the text of the caller', async () => {
    answer('{"error":"Room not found"}', 404);
    await expect(request('/games', { failed: 'Joining failed' })).rejects.toThrow('Room not found');
    answer('{}', 500);
    await expect(request('/games', { failed: 'Joining failed' })).rejects.toThrow('Joining failed');
  });

  it('401 ends the login, but a wrong password when logging in is only an error', async () => {
    answer('{"error":"Wrong username or password"}', 401);
    await expect(request('/profile/me', { token: 't' })).rejects.toBeInstanceOf(AuthError);
    await expect(request('/auth/login', { method: 'POST', body: {} })).rejects.toThrow('Wrong username or password');
  });

  it('the login and the content go along', async () => {
    const fetch = answer('{"ok":true}');
    expect(await request('/profile/me', { method: 'PATCH', token: 't', body: { bio: 'Hi' } })).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/profile\/me$/), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' }, body: '{"bio":"Hi"}' });
  });
});

describe('making a quiz room', () => {
  const start = () => { const room = createQuizRoom('flags', 't', { solo: true }); return { room, socket: sockets.at(-1)! }; };

  it('gives the code of the room and closes the connection', async () => {
    const { room, socket } = start();
    socket.hear('connect');
    expect(socket.asked).toEqual(['fq:create', { solo: true }]);
    socket.answer(null, { roomCode: 'ABCD' });
    expect(await room).toBe('ABCD');
    expect(socket.closed).toBe(true);
  });

  it('tells in plain words when there is no connection, no answer or no permission', async () => {
    const failed = start();
    failed.socket.hear('connect_error', new Error('xhr poll error'));
    await expect(failed.room).rejects.toThrow(NO_CONNECTION);

    const silent = start();
    silent.socket.hear('connect');
    silent.socket.answer(new Error('operation has timed out'));
    await expect(silent.room).rejects.toThrow(NO_ANSWER);

    const refused = start();
    refused.socket.hear('connect');
    refused.socket.answer(null, { error: 'Too many rooms' });
    await expect(refused.room).rejects.toThrow('Too many rooms');

    const expired = start();
    expired.socket.active = false;
    expired.socket.hear('connect_error', new Error('Invalid token'));
    await expect(expired.room).rejects.toBeInstanceOf(AuthError);
  });

  it('does not wait for ever for a connection that has died', async () => {
    vi.useFakeTimers();
    const { room } = start();
    const told = expect(room).rejects.toThrow(NO_CONNECTION);
    await vi.advanceTimersByTimeAsync(8_000);
    await told;
  });
});
