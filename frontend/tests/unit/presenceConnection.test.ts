import { beforeEach, expect, it, vi } from 'vitest';
import { writeStored } from '../../src/context/authStorage';
import { connectPresence } from '../../src/context/presenceConnection';
import { FakeSocket } from './fakeSocket';

const made = vi.hoisted(() => ({ connect: null as unknown }));
vi.mock('socket.io-client', () => ({ io: (_url: string, options: unknown) => (made.connect as (o: unknown) => unknown)(options) }));

let socket: FakeSocket & { active: boolean; connect: () => void };
let logins: (string | null)[];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  logins = [];
  made.connect = ({ auth }: { auth: (cb: (data: { token: string | null }) => void) => void }) => {
    const connect = () => { socket.active = true; auth(({ token }) => logins.push(token)); };
    socket = Object.assign(new FakeSocket(), { active: true, connect });
    connect();
    return socket;
  };
});
const closedByServer = () => { socket.active = false; socket.receive('disconnect', 'io server disconnect'); };

it('connects again with the new login after a new password, in whichever order the news arrive', () => {
  writeStored('token', 'first');
  const { onNewLogin } = connectPresence();
  closedByServer();
  expect(logins).toEqual(['first']);
  writeStored('token', 'second');
  onNewLogin();
  expect(logins).toEqual(['first', 'second']);

  writeStored('token', 'third');
  onNewLogin(); // the connection is still open
  expect(logins).toHaveLength(2);
  closedByServer();
  expect(logins).toEqual(['first', 'second', 'third']);
});

it('does not try again with a login that was ended elsewhere', () => {
  writeStored('token', 'first');
  const { onNewLogin } = connectPresence();
  closedByServer();
  onNewLogin();
  // Logging out here leaves nothing to connect with
  writeStored('token', null);
  onNewLogin();
  expect(logins).toEqual(['first']);
});
