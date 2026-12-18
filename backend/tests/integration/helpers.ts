import jwt from 'jsonwebtoken';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { io as connect, type Socket } from 'socket.io-client';

// Testipalvelin käynnistyy, kun src/index.ts tuodaan (PORT=0 → vapaa portti)
export async function startServer(): Promise<{ url: string; close: () => Promise<void> }> {
  const mod = await import('../../src/index');
  const server: Server = mod.httpServer;
  if (!server.listening) await new Promise<void>(resolve => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>(resolve => { mod.io.close(); server.close(() => resolve()); }),
  };
}

export function tokenFor(userId: number, username: string, tokenVersion = 0) {
  return jwt.sign({ userId, username, tv: tokenVersion }, process.env.JWT_SECRET!, { algorithm: 'HS256', expiresIn: '1h' });
}

const openSockets: Socket[] = [];

export async function connectAs(url: string, userId: number, username: string, namespace = ''): Promise<Socket> {
  const socket = connect(`${url}${namespace}`, {
    auth: { token: tokenFor(userId, username) },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  openSockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return socket;
}

export function closeAllSockets() {
  while (openSockets.length) openSockets.pop()!.disconnect();
}

// Odottaa seuraavaa tapahtumaa (valinnaisesti ehdon täyttävää) tai epäonnistuu aikarajan jälkeen
export function waitFor<T = any>(socket: Socket, event: string, predicate: (data: T) => boolean = () => true, timeoutMs = 15_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Aikaraja: ${event}`));
    }, timeoutMs);
    const handler = (data: T) => {
      if (!predicate(data)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(data);
    };
    socket.on(event, handler);
  });
}

// Varmistaa, ettei tapahtumaa tule annetun ajan kuluessa
export function expectNoEvent(socket: Socket, event: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const handler = (data: unknown) => {
      clearTimeout(timer);
      reject(new Error(`Odottamaton tapahtuma ${event}: ${JSON.stringify(data)}`));
    };
    const timer = setTimeout(() => { socket.off(event, handler); resolve(); }, ms);
    socket.on(event, handler);
  });
}

export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
