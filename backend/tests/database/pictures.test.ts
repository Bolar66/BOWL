import { randomBytes } from 'crypto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, writeLook } from '../../../shared/puppet';
import { waitFor } from '../integration/helpers';
import { addressOf, member, ok, open, useRealServer } from './helpers';

useRealServer();

const data = randomBytes(9000);
const image = `data:image/jpeg;base64,${data.toString('base64')}`;

describe('profile pictures in the rooms', () => {
  it('a room message has only the address of a picture, in every game', async () => {
    const [host, friend] = [await member(), await member()];
    await ok('/profile/me', { method: 'PATCH', token: host.token, body: { avatarImage: image } });

    // Rock-paper-scissors: the friend is told about the players
    const { game } = await ok('/games', { method: 'POST', token: host.token, body: { mode: 'classic', winsRequired: 3 } });
    await ok(`/games/${game.room_code}/join`, { method: 'POST', token: friend.token });
    const [a, b] = [await open(host), await open(friend)];
    const first = waitFor(a, 'room:players');
    a.emit('room:join', { roomCode: game.room_code });
    await first;
    const both = waitFor(b, 'room:players', (m: { players: { avatarImage: string | null }[] }) => m.players.length === 2);
    b.emit('room:join', { roomCode: game.room_code });
    const { players } = await both;
    const address = players[0]!.avatarImage!;
    expect(address.replace(/[a-f0-9]{32}$/, '…')).toBe(`/api/pictures/${host.id}/…`);
    // Nothing that is only for the server
    expect(players[0]).toEqual({ userId: host.id, username: host.name, isHost: true, isConnected: true, isBot: false, avatarEmoji: null, avatarColor: null, avatarImage: address, puppet: null });

    for (const [prefix, namespace, options] of [['fq', '/flags', { solo: false, level: 'tourist' }], ['tv', '/trivia', { solo: false }]] as const) {
      const socket = await open(host, namespace);
      const { roomCode } = await socket.emitWithAck(`${prefix}:create`, options);
      const state = waitFor(socket, `${prefix}:state`);
      socket.emit(`${prefix}:join`, { roomCode });
      const { players } = await state;
      expect(players[0].avatarImage, namespace).toBe(address);
      expect(JSON.stringify(players).length, namespace).toBeLessThan(500);
    }

    // The games that show the players in 3D get also the puppet
    const puppet = writeLook({ ...DEFAULT_LOOK, hat: 'crown' });
    await ok('/profile/me', { method: 'PATCH', token: host.token, body: { puppet } });
    for (const [prefix, namespace] of [['tv', '/trivia'], ['lc', '/last-card'], ['sb', '/shuffleboard'], ['ko', '/knockout']] as const) {
      const socket = await open(host, namespace);
      const { roomCode } = await socket.emitWithAck(`${prefix}:create`, { solo: false });
      const state = waitFor(socket, `${prefix}:state`);
      socket.emit(`${prefix}:join`, { roomCode });
      expect((await state).players[0].puppet, namespace).toBe(puppet);
    }

    // The browser gets the picture from the address without a login
    const picture = await fetch(addressOf(address));
    expect(picture.status).toBe(200);
    expect(Object.fromEntries(picture.headers)).toMatchObject({
      'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400, immutable', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff',
    });
    expect(Buffer.from(await picture.arrayBuffer()).equals(data)).toBe(true);
  });

  it('an address works only for the present picture of that player', async () => {
    const [owner, other] = [await member(), await member()];
    await ok('/profile/me', { method: 'PATCH', token: owner.token, body: { avatarImage: image } });
    const socket = await open(owner, '/trivia');
    const { roomCode } = await socket.emitWithAck('tv:create', { solo: false });
    const state = waitFor(socket, 'tv:state');
    socket.emit('tv:join', { roomCode });
    const address: string = (await state).players[0].avatarImage;
    const status = async (path: string) => (await fetch(addressOf(path))).status;

    expect(await status(address)).toBe(200);
    expect(await status(address.replace(`/${owner.id}/`, `/${other.id}/`))).toBe(404);
    expect(await status(`/api/pictures/${owner.id}/${'0'.repeat(32)}`)).toBe(404);
    expect(await status(`/api/pictures/${owner.id}/x`)).toBe(404);
    expect(await status(`/api/pictures/99999999999/${'0'.repeat(32)}`)).toBe(404);

    await ok('/profile/me', { method: 'PATCH', token: owner.token, body: { avatarImage: null } });
    expect(await status(address)).toBe(404);
  });
});
