import { describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { allRooms } from '../../src/games/kpsl/rooms';
import { TIMING as FIFTY_TWO_TIMING } from '../../src/games/fiftyTwo/clock';
import { rooms as fiftyTwoRooms } from '../../src/games/fiftyTwo/rooms';
import { rooms as flagRooms } from '../../src/games/flags/rooms';
import { TIMING as CUP_TIMING } from '../../src/games/knockout/clock';
import { rooms as cupRooms, type roomInfo } from '../../src/games/knockout/rooms';
import { TIMING as HOLDEM_TIMING } from '../../src/games/holdem/clock';
import { rooms as holdemRooms } from '../../src/games/holdem/rooms';
import { TIMING as CARD_TIMING } from '../../src/games/lastCard/clock';
import { rooms as lastCardRooms } from '../../src/games/lastCard/rooms';
import { rooms as shuffleboardRooms } from '../../src/games/shuffleboard/rooms';
import { rooms as triviaRooms } from '../../src/games/trivia/rooms';
import { TIMING } from '../../src/games/trivia/timing';
import { pool } from '../../src/db/pool';
import { saveRooms } from '../../src/games/savedRooms';
import { speedFor, throwOf, type Thrown } from '../../../shared/shuffleboard';
import { expectNoEvent, waitFor } from '../integration/helpers';
import { guest, ok, open, useRealServer, type Account } from './helpers';

vi.mock('../../src/games/flags/rooms', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../src/games/flags/rooms')>(), REVEAL_MS: 20, FIRST_QUESTION_DELAY_MS: 20,
}));
useRealServer();

// The server stops: the rooms go to the database, the memory is empty and the connections are gone
async function restart(sockets: Socket[], ...codes: string[]) {
  expect(await saveRooms({ crashed: false })).toBeGreaterThanOrEqual(codes.length);
  sockets.forEach(s => s.disconnect());
  const inMemory = [...flagRooms.keys(), ...triviaRooms.keys(), ...shuffleboardRooms.keys(), ...cupRooms.keys(), ...lastCardRooms.keys(), ...fiftyTwoRooms.keys(), ...holdemRooms.keys(), ...[...allRooms()].map(r => r.code)];
  for (const code of codes) expect(inMemory).not.toContain(code);
}
async function comeBack(accounts: Account[], namespace: string, join: string, state: string, roomCode: string) {
  const sockets = await Promise.all(accounts.map(a => open(a, namespace)));
  const states = await Promise.all(sockets.map(socket => {
    const answer = waitFor(socket, state);
    socket.emit(join, { roomCode });
    return answer;
  }));
  return { sockets, states };
}

describe('a restart of the server in the middle of a game', () => {
  it('the flag quiz goes on with the same question, points and pictures', async () => {
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/flags')));
    const { roomCode } = await before[0]!.emitWithAck('fq:create', { solo: false, level: 'tourist' });
    for (const socket of before) { const state = waitFor(socket, 'fq:state'); socket.emit('fq:join', { roomCode }); await state; }
    const asked = waitFor(before[1]!, 'fq:question');
    before[0]!.emit('fq:start', { settings: { count: 10 } });
    await asked;
    const question = flagRooms.get(roomCode)!.questions[0]!;
    flagRooms.get(roomCode)!.players.get(accounts[0]!.id)!.score = 123;
    await restart(before, roomCode);

    const { sockets, states } = await comeBack(accounts, '/flags', 'fq:join', 'fq:state', roomCode);
    expect(states[0].players.map((p: { score: number }) => p.score).sort()).toEqual([0, 123]);
    expect(states[0].hostId).toBe(accounts[0]!.id);
    expect(flagRooms.get(roomCode)!.questions[0]).toEqual(question);
    await waitFor(sockets[0]!, 'fq:resumed');
    const revealed = waitFor(sockets[0]!, 'fq:reveal');
    sockets.forEach(s => s.emit('fq:answer', { index: 0, value: 0 }));
    expect((await revealed).index).toBe(0);
  });

  it('a character that the database refuses does not stop the rooms from being saved', async () => {
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/flags')));
    const { roomCode } = await before[0]!.emitWithAck('fq:create', { solo: false, level: 'tourist' });
    for (const socket of before) { const state = waitFor(socket, 'fq:state'); socket.emit('fq:join', { roomCode }); await state; }
    const asked = waitFor(before[0]!, 'fq:question');
    before[0]!.emit('fq:start', { settings: { count: 10 } });
    await asked;
    Object.assign(flagRooms.get(roomCode)!.questions[0]!, { kind: 'write', options: undefined });
    const answered = waitFor(before[1]!, 'fq:answered');
    before[0]!.emit('fq:answer', { index: 0, value: 'Fin\0land \ud83c' });
    await answered;
    await restart(before, roomCode);
    await comeBack(accounts, '/flags', 'fq:join', 'fq:state', roomCode);
    expect(flagRooms.get(roomCode)!.answers.get(accounts[0]!.id)!.label).toBe('Finland ');
  });

  it('the trivia show goes on with the same topics', async () => {
    Object.assign(TIMING, { start: 30, openingIntro: { guess: 0, buzzer: 0, luck: 0 }, order: { guess: 10, buzzer: 10, luck: 10 }, rules: 0, guess: 20, green: [5, 10], press: 20, luck: 20, earnedChips: 20 });
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/trivia')));
    const { roomCode } = await before[0]!.emitWithAck('tv:create', { solo: false });
    for (const socket of before) { const state = waitFor(socket, 'tv:state'); socket.emit('tv:join', { roomCode }); await state; }
    const offered = waitFor(before[0]!, 'tv:topics');
    before[0]!.emit('tv:start', { settings: { count: 10 } });
    const offer = await offered;
    await restart(before, roomCode);

    const { sockets } = await comeBack(accounts, '/trivia', 'tv:join', 'tv:state', roomCode);
    await waitFor(sockets[0]!, 'tv:resumed');
    expect(triviaRooms.get(roomCode)!.offer).toMatchObject({ topics: offer.topics, chooserId: offer.chooserId, picked: null });
    const asked = waitFor(sockets[0]!, 'tv:question');
    sockets.forEach(s => s.emit('tv:pickTopic', { topic: offer.topics[0] }));
    expect(await asked).toMatchObject({ index: 0, topic: offer.topics[0] });
  });

  it('shuffleboard goes on with the same weights, points and turn', async () => {
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/shuffleboard')));
    const { roomCode } = await before[0]!.emitWithAck('sb:create', { solo: false });
    for (const socket of before) { const state = waitFor(socket, 'sb:state'); socket.emit('sb:join', { roomCode }); await state; }
    const begun = waitFor(before[0]!, 'sb:started');
    before[0]!.emit('sb:start', { settings: { target: 15 } });
    const { table } = await begun;
    const shot = throwOf(0.5, 5, 0, speedFor(20), 2);
    const told = waitFor<Thrown>(before[0]!, 'sb:thrown');
    before[table.team]!.emit('sb:throw', { index: table.index, shot });
    const { next } = await told;
    await restart(before, roomCode);

    const { sockets, states } = await comeBack(accounts, '/shuffleboard', 'sb:join', 'sb:state', roomCode);
    expect(states[0]).toMatchObject({ phase: 'playing', settings: { target: 15 }, table: next });
    expect(shuffleboardRooms.get(roomCode)!.table).toEqual(next);
    await waitFor(sockets[0]!, 'sb:resumed');
    const again = waitFor<Thrown>(sockets[0]!, 'sb:thrown');
    sockets[next!.team]!.emit('sb:throw', { index: next!.index, shot });
    expect(await again).toMatchObject({ index: next!.index, team: next!.team, byOtto: false });
  });

  it('a knockout cup goes on with the same bracket, points and match', async () => {
    Object.assign(CUP_TIMING, { draw: 20, drawEach: 1, look: 40, guess: 60, settle: 5, drawn: 20, won: 20, through: 20 });
    type Info = ReturnType<typeof roomInfo>;
    const accounts = [await guest(), await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/knockout')));
    const { roomCode } = await before[0]!.emitWithAck('ko:create', {});
    for (const socket of before) { const state = waitFor(socket, 'ko:state'); socket.emit('ko:join', { roomCode }); await state; }
    const second = waitFor<Info>(before[0]!, 'ko:room', ({ phase, cup }) => phase === 'pick' && cup.round === 2);
    before.forEach((socket, i) => socket.on('ko:room', ({ phase, cup }: Info) => {
      const side = cup.match === null ? -1 : [cup.bracket[cup.match * 2], cup.bracket[cup.match * 2 + 1]].indexOf(accounts[i]!.id);
      if (phase === 'pick' && cup.round === 1 && side >= 0) socket.emit('ko:pick', { match: cup.match, round: 1, symbol: side === 0 ? 'rock' : 'scissors' });
    }));
    before[0]!.emit('ko:start', { settings: { wins: 2 } });
    const { cup } = await second;
    await restart(before, roomCode);

    const { sockets, states } = await comeBack(accounts, '/knockout', 'ko:join', 'ko:state', roomCode);
    expect(states[0]).toMatchObject({ settings: { wins: 2 }, cup: { bracket: cup.bracket, match: cup.match, score: [1, 0] } });
    // Side 0 wins the same match with one more round
    const through = waitFor<Info>(sockets[0]!, 'ko:room', info => info.phase === 'shown' && info.cup.shown?.through === 'win');
    sockets.forEach((socket, i) => socket.on('ko:room', ({ phase, cup: now }: Info) => {
      const side = [cup.bracket[cup.match! * 2], cup.bracket[cup.match! * 2 + 1]].indexOf(accounts[i]!.id);
      if (phase === 'pick' && now.match === cup.match && side >= 0) socket.emit('ko:pick', { match: now.match, round: now.round, symbol: side === 0 ? 'rock' : 'scissors' });
    }));
    expect((await through).cup.score).toEqual([2, 0]);
  }, 30_000);

  it('Last Card goes on with the same cards and the same turn', async () => {
    Object.assign(CARD_TIMING, { deal: 20, dealEach: 1 });
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/last-card')));
    const { roomCode } = await before[0]!.emitWithAck('lc:create', {});
    for (const socket of before) { const state = waitFor(socket, 'lc:state'); socket.emit('lc:join', { roomCode }); await state; }
    const playing = before.map(socket => waitFor(socket, 'lc:room', info => info.phase === 'play'));
    before[0]!.emit('lc:start', { settings: { target: 200, stacking: true } });
    const told = await Promise.all(playing);
    const stopped = waitFor(before[1]!, 'lc:room', info => !!info.paused);
    await restart(before, roomCode);
    // The device can tell that this is an update and not a pause
    expect((await stopped).paused).toMatchObject({ byRestart: true });

    const { sockets, states } = await comeBack(accounts, '/last-card', 'lc:join', 'lc:state', roomCode);
    expect(states.map(s => s.mine)).toEqual(told.map(t => t.mine));
    const { game } = told[0];
    expect(states[0].paused).toMatchObject({ byRestart: true });
    expect(states[0]).toMatchObject({ settings: { target: 200, stacking: true }, phase: 'play', game: { seats: game.seats, bowl: game.bowl, cards: game.cards, turn: game.turn } });
    // The turn goes on with the time that was left
    await waitFor(sockets[0]!, 'lc:room', info => info.paused === null);
    const turn = accounts.findIndex(a => a.id === game.turn);
    const moved = waitFor(sockets[0]!, 'lc:room', info => info.game.cards[game.turn] !== game.cards[game.turn] || info.mine.drawn !== null);
    sockets[turn]!.emit('lc:draw');
    await moved;
  });

  it('52 goes on with the same hands, and with what each player had chosen', async () => {
    Object.assign(FIFTY_TWO_TIMING, { deal: 20, dealEach: 1, chosen: 20 });
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/fifty-two')));
    const { roomCode } = await before[0]!.emitWithAck('ft:create', {});
    for (const socket of before) { const state = waitFor(socket, 'ft:state'); socket.emit('ft:join', { roomCode }); await state; }
    const swapping = before.map(socket => waitFor(socket, 'ft:room', info => info.phase === 'swap'));
    before[0]!.emit('ft:start', {});
    const told = await Promise.all(swapping);
    const chosen = waitFor(before[0]!, 'ft:room', info => info.game.ready.length === 1);
    const away = told[0].mine.hand.slice(0, 2);
    before[0]!.emit('ft:swap', { cards: away });
    await chosen;
    await restart(before, roomCode);

    const { sockets, states } = await comeBack(accounts, '/fifty-two', 'ft:join', 'ft:state', roomCode);
    expect(states[0].mine).toEqual({ hand: told[0].mine.hand, swap: away });
    expect(states[1].mine).toEqual(told[1].mine);
    expect(states[1]).toMatchObject({ phase: 'swap', game: { ready: [accounts[0]!.id], pack: told[0].game.pack } });
    await waitFor(sockets[0]!, 'ft:room', info => info.paused === null);
    const changed = waitFor(sockets[0]!, 'ft:room', info => info.phase === 'call');
    sockets[1]!.emit('ft:swap', { cards: [] });
    const { mine, game } = await changed;
    expect(game.swapped).toEqual({ [accounts[0]!.id]: 2, [accounts[1]!.id]: 0 });
    expect(mine.hand.slice(0, 3)).toEqual(told[0].mine.hand.slice(2));
  });

  it("Texas hold'em goes on with the same cards, bets and turn", async () => {
    Object.assign(HOLDEM_TIMING, { deal: 20, dealEach: 1 });
    const accounts = [await guest(), await guest()];
    const before = await Promise.all(accounts.map(a => open(a, '/holdem')));
    const { roomCode } = await before[0]!.emitWithAck('he:create', {});
    for (const socket of before) { const state = waitFor(socket, 'he:state'); socket.emit('he:join', { roomCode }); await state; }
    const betting = before.map(socket => waitFor(socket, 'he:room', info => info.phase === 'bet'));
    before[0]!.emit('he:start', { settings: { game: 'table', hands: 20 } });
    const told = await Promise.all(betting);
    const first = accounts.findIndex(a => a.id === told[0].game.turn);
    const raised = before.map(socket => waitFor(socket, 'he:room', info => info.game.turn !== null && info.game.turn !== accounts[first]!.id));
    before[first]!.emit('he:raise', { to: 80 });
    const bets = await Promise.all(raised);
    await restart(before, roomCode);

    const { sockets, states } = await comeBack(accounts, '/holdem', 'he:join', 'he:state', roomCode);
    expect(states.map(s => s.mine)).toEqual(bets.map(b => b.mine));
    const { chips, bets: paid, turn, button } = bets[0].game;
    expect(states[0]).toMatchObject({ phase: 'bet', settings: { game: 'table', hands: 20 }, game: { chips, bets: paid, turn, button } });
    await waitFor(sockets[0]!, 'he:room', info => info.paused === null);
    const flop = waitFor(sockets[0]!, 'he:room', info => info.game.shared.length === 3);
    sockets[1 - first]!.emit('he:call');
    expect((await flop).game.pots).toEqual([{ amount: 160, for: expect.any(Array) }]);
  });

  it('rock-paper-scissors starts the interrupted round again, and the wins are kept', async () => {
    const accounts = [await guest(), await guest()];
    const { game } = await ok('/games', { method: 'POST', token: accounts[0]!.token, body: { mode: 'classic', winsRequired: 2 } });
    const roomCode = game.room_code as string;
    const before = await Promise.all(accounts.map(a => open(a)));
    for (const socket of before) { const state = waitFor(socket, 'room:state'); socket.emit('room:join', { roomCode }); await state; }
    before[0]!.on('ready:check', () => before.forEach(s => s.emit('ready:submit', { roomCode })));
    const second = waitFor(before[0]!, 'round:start', ({ roundNumber }) => roundNumber === 2, 20_000);
    before.forEach((socket, i) => socket.once('round:start', () => socket.emit('pick:submit', { roomCode, symbol: i === 0 ? 'rock' : 'scissors' })));
    before[0]!.emit('game:start', { roomCode, mode: 'classic', winsRequired: 2, speed: 'fast', roundGap: 2, firstRoundSeconds: 5, laterRoundSeconds: 5 });
    await second;
    await restart(before, roomCode);

    // The guest comes back first: the round waits for the host, who still is the host
    const first = await comeBack([accounts[1]!], '', 'room:join', 'room:state', roomCode);
    await expectNoEvent(first.sockets[0]!, 'round:start', 300);
    const again = waitFor(first.sockets[0]!, 'round:start');
    const players = waitFor(first.sockets[0]!, 'room:players');
    const last = await comeBack([accounts[0]!], '', 'room:join', 'room:state', roomCode);
    expect((await again).roundNumber).toBe(2);
    expect((await players).players.find((p: { isHost: boolean }) => p.isHost).userId).toBe(accounts[0]!.id);
    expect(last.states[0].wins).toContainEqual({ username: accounts[0]!.name, wins: 1 });
    const over = waitFor(first.sockets[0]!, 'game:over');
    [last.sockets[0]!, first.sockets[0]!].forEach((s, i) => s.emit('pick:submit', { roomCode, symbol: i === 0 ? 'rock' : 'scissors' }));
    expect((await over).winner).toBe(accounts[0]!.name);
    // The result is saved after the players have been told. Without this the accounts would be deleted at the same moment.
    await vi.waitFor(async () => {
      const { rows } = await pool.query('SELECT status, winner_user_id FROM games WHERE room_code = $1', [roomCode]);
      expect(rows).toEqual([{ status: 'finished', winner_user_id: accounts[0]!.id }]);
    }, 5_000);
  });
});
