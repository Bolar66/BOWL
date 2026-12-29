import { randomBytes } from 'crypto';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';
import { pool } from '../../src/db/pool';
import { logger } from '../../src/utils/logger';
import { startServer, waitFor } from '../integration/helpers';

// The tests of this folder use the real server and a real database. The accounts are made and the results are read through
// the same addresses as the app uses. Every file runs at the same time with a server of its own.

let url: string;
let close: () => Promise<void>;
const made: number[] = [];
const sockets: Socket[] = [];
// A failed query is often only logged, so that it does not disturb the players. Here it fails the test.
const errors: unknown[] = [];

// Call at the beginning of a file: starts the server, and at the end deletes the accounts that the file made
export function useRealServer() {
  beforeAll(async () => {
    vi.spyOn(logger, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
    ({ url, close } = await startServer());
  });
  afterEach(() => {
    while (sockets.length) sockets.pop()!.disconnect();
    expect(errors.splice(0)).toEqual([]);
  });
  afterAll(async () => {
    await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [made]);
    await close();
    await pool.end();
  });
}

export interface Account { id: number; name: string; token: string; password: string }

// The tests make more accounts than one address may, so every request without a login comes from an address of its own
let strangers = 0;
const nextAddress = () => `203.0.113.${strangers++ % 250}`;

export async function api(path: string, { token, method = 'GET', body }: { token?: string; method?: string; body?: unknown } = {}) {
  const res = await fetch(`${url}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : { 'X-Forwarded-For': nextAddress() }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}
export async function ok(path: string, options: Parameters<typeof api>[1] = {}) {
  const { status, data } = await api(path, options);
  expect(status, `${path}: ${JSON.stringify(data)}`).toBeLessThan(300);
  return data;
}

// The full address of a path that the server has given
export const addressOf = (path: string) => `${url}${path}`;

export const newName = () => `DBT${randomBytes(5).toString('hex')}`;
export async function guest(): Promise<Account> {
  const { token, user } = await ok('/auth/guest', { method: 'POST', body: { username: newName() } });
  made.push(user.id);
  return { id: user.id, name: user.username, token, password: '' };
}
export async function member(email?: string): Promise<Account> {
  const [username, password] = [newName(), randomBytes(12).toString('hex')];
  const { token, user } = await ok('/auth/register', { method: 'POST', body: { username, password, email } });
  made.push(user.id);
  return { id: user.id, name: username, token, password };
}

export async function open(account: Account, namespace = ''): Promise<Socket> {
  const socket = connect(`${url}${namespace}`, { auth: { token: account.token }, transports: ['websocket'], forceNew: true, reconnection: false });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
  return socket;
}
export async function enter(socket: Socket, prefix: 'fq' | 'tv' | 'sb' | 'ko' | 'lc' | 'ft' | 'he', roomCode: string) {
  const state = waitFor(socket, `${prefix}:state`);
  socket.emit(`${prefix}:join`, { roomCode });
  await state;
}
