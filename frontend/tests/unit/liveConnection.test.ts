import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeStored } from '../../src/context/authStorage';
import { liveConnection, type LiveConnection } from '../../src/hooks/liveConnection';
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
    writeStored('token', 'first');
    live = liveConnection('/presence', loginEnded);
    live.open();
  });
  afterEach(() => { live.close(); writeStored('token', null); vi.useRealTimers(); });

  const closedByServer = () => { socket.active = false; socket.receive('disconnect', 'io server disconnect'); };
  const refused = (reason: string) => { socket.active = false; socket.receive('connect_error', new Error(reason)); };

  it('a new password closes the connection, and it is made again with the new login', () => {
    socket.receive('connect');
    closedByServer();
    writeStored('token', 'second');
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
    writeStored('token', 'second');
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
