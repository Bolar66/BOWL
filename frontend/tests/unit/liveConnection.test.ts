import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storeLogin } from '../../src/context/authStorage';
import { liveConnection, type LiveConnection } from '../../src/hooks/liveConnection';
import { useServerUpdate } from '../../src/hooks/serverUpdate';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ io: null as unknown }));
vi.mock('socket.io-client', () => ({ io: (_url: string, options: unknown) => (made.io as (o: unknown) => unknown)(options) }));

describe('liveConnection', () => {
  let socket: FakeSocket;
  let live: LiveConnection;
  // The login that each attempt was made with
  let attempts: (string | null)[];
  const loginEnded = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    loginEnded.mockReset();
    attempts = [];
    made.io = ({ auth }: { auth: (cb: (data: { token: string | null }) => void) => void }) => {
      socket = Object.assign(new FakeSocket(), { connect: () => { socket.active = true; auth(({ token }) => attempts.push(token)); } });
      return socket;
    };
    storeLogin('first', {});
    live = liveConnection('/presence', loginEnded);
    live.open();
  });
  afterEach(() => { live.close(); sessionStorage.clear(); localStorage.clear(); vi.useRealTimers(); });

  const closedByServer = () => { socket.active = false; socket.receive('disconnect', 'io server disconnect'); };
  const refused = (reason: string) => { socket.active = false; socket.receive('connect_error', new Error(reason)); };

  it('knows that the server is being updated until there is a connection again', () => {
    const { result } = renderHook(useServerUpdate);
    act(() => socket.receive('server:updating'));
    expect(result.current).toBe(true);
    act(closedByServer);
    expect(result.current).toBe(true);
    act(() => socket.receive('connect'));
    expect(result.current).toBe(false);
  });

  describe('a button pressed when the player is not in the room', () => {
    const sent = () => socket.sent.map(m => m.event);
    beforeEach(() => { live.socket.on('connect', () => { live.socket.emit('fq:join'); }); });

    it('waits until the player has joined again, unless it is old. A move in the game does not wait.', () => {
      socket.connected = false;
      live.socket.emit('fq:pause');
      vi.advanceTimersByTime(11_000);
      live.socket.emit('fq:start', { hard: true });
      expect(sent()).toEqual([]);
      live.socket.emit('fq:answer');
      socket.connected = true;
      socket.receive('connect');
      expect(sent()).toEqual(['fq:answer', 'fq:join']);
      socket.receive('fq:state');
      socket.receive('fq:room');
      expect(sent()).toEqual(['fq:answer', 'fq:join', 'fq:start']);
      expect(socket.sent.at(-1)!.payload).toEqual({ hard: true });
    });

    it('waits for the server after the page has been in the background', () => {
      const hidden = vi.spyOn(document, 'hidden', 'get');
      const look = (away: boolean) => { hidden.mockReturnValue(away); document.dispatchEvent(new Event('visibilitychange')); };
      look(true);
      vi.advanceTimersByTime(200);
      look(false);
      live.socket.emit('chat:send');
      expect(sent()).toEqual(['chat:send']);
      look(true);
      vi.advanceTimersByTime(20_000);
      look(false);
      live.socket.emit('fq:start');
      expect(sent()).toEqual(['chat:send']);
      socket.receive('fq:state');
      expect(sent()).toEqual(['chat:send', 'fq:start']);
      hidden.mockRestore();
    });
  });

  it('a new password closes the connection, and it is made again with the new login', () => {
    socket.receive('connect');
    closedByServer();
    storeLogin('second', {});
    vi.advanceTimersByTime(3_000);
    expect(attempts).toEqual(['first', 'second']);
    expect(loginEnded).not.toHaveBeenCalled();
  });

  it('a login that was ended on another device ends here, too', () => {
    socket.receive('connect');
    closedByServer();
    vi.advanceTimersByTime(3_000);
    refused('Invalid token');
    expect(loginEnded).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(600_000);
    expect(attempts).toHaveLength(2);
  });

  it('a new login that arrived while the old one was refused is tried', () => {
    storeLogin('second', {});
    refused('Invalid token');
    vi.advanceTimersByTime(3_000);
    expect(attempts).toEqual(['first', 'second']);
    expect(loginEnded).not.toHaveBeenCalled();
  });

  it('goes on trying when the server could not check the login, less and less often', () => {
    for (const wait of [3, 6, 12, 24, 48, 60, 60]) {
      refused('Server error. Please try again.');
      vi.advanceTimersByTime(wait * 1000 - 1);
      const before = attempts.length;
      vi.advanceTimersByTime(1);
      expect(attempts).toHaveLength(before + 1);
    }
    expect(loginEnded).not.toHaveBeenCalled();
  });

  it('leaves a broken network to the library, and does not come back after it was closed here', () => {
    socket.receive('connect_error', new Error('websocket error'));
    socket.receive('disconnect', 'transport close');
    vi.advanceTimersByTime(60_000);
    expect(attempts).toHaveLength(1);
    closedByServer();
    live.close();
    vi.advanceTimersByTime(60_000);
    expect(attempts).toHaveLength(1);
  });
});
