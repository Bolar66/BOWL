import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { DECK, faceOf, isWild, type Colour, type OwnCards, type Sign } from '../../../shared/lastCard';
import { clock, TIMING } from '../../src/games/lastCard/clock';
import { roomInfo, rooms, type Room } from '../../src/games/lastCard/rooms';
import { inTurn, playable } from '../../src/games/lastCard/table';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { countedUsage, defaultQuery, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

const NS = '/last-card';
const NAMES = ['Ville', 'Matti', 'Kaisa', 'Aino', 'Eetu', 'Liisa', 'Onni'];
const REAL_TIMING = structuredClone(TIMING);
type Info = ReturnType<typeof roomInfo> & { mine: OwnCards | null };

let url: string;
let close: () => Promise<void>;
beforeAll(async () => { ({ url, close } = await startServer()); });
beforeEach(() => {
  poolMock.query.mockReset().mockImplementation(defaultQuery);
  // Fast, but a player has as long as before to decide
  const show = Object.fromEntries(Object.keys(REAL_TIMING.show).map(kind => [kind, 0]));
  Object.assign(TIMING, structuredClone(REAL_TIMING), { deal: 10, dealEach: 0, bot: 1, botMore: 1, notice: 5, round: 15, last: 15, show });
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

const connect = (id: number) => connectAs(url, id, NAMES[id - 1]!, NS);
async function join(socket: Socket, roomCode: string) {
  const state = waitFor<Info>(socket, 'lc:state');
  socket.emit('lc:join', { roomCode });
  return state;
}

async function lobby(count: number, { bots = 0, solo = false } = {}) {
  const sockets: Record<number, Socket> = {};
  let roomCode = '';
  for (let id = 1; id <= count; id++) {
    const socket = sockets[id] = await connect(id);
    if (id === 1) ({ roomCode } = await socket.emitWithAck('lc:create', { solo }));
    await join(socket, roomCode);
  }
  const room = rooms.get(roomCode)!;
  for (let i = 0; i < bots; i++) sockets[1]!.emit('lc:addBot');
  if (!solo) await vi.waitFor(() => expect(room.bots).toHaveLength(bots));
  return { sockets, roomCode, room, host: sockets[1]! };
}
async function started(count: number, { bots = 0, solo = false, settings = {} as object } = {}) {
  const game = await lobby(count, { bots, solo });
  game.host.emit('lc:start', { settings });
  await vi.waitFor(() => expect(game.room.phase).toBe('play'));
  return game;
}

const card = (name: string) => {
  const [colour, sign] = name.includes(' ') ? name.split(' ') as [Colour, Sign] : [null, name as Sign];
  return DECK.findIndex(f => f.colour === colour && f.sign === sign);
};
// Puts these cards in the hands, player 1 in turn, and this card on the top
function arrange(room: Room, top: string, hands: Record<number, string[]>, turn = 1) {
  const table = room.table!;
  table.seats = [...table.seats].sort((a, b) => b - a).sort((a, b) => Number(a < 0) - Number(b < 0) || (a < 0 ? b - a : a - b));
  for (const [id, names] of Object.entries(hands)) table.hands[Number(id)] = names.map(card);
  const used = new Set([card(top), ...Object.values(table.hands).flat()]);
  Object.assign(table, {
    bowl: [card(top)], colour: faceOf(card(top)).colour, turn: table.seats.indexOf(turn), direction: 1, stack: 0, doubt: null, drawn: null, said: [], forgot: null,
    pile: DECK.map((_, c) => c).filter(c => !used.has(c)),
  });
  // The clock may be the one of a bot that had the turn before this
  Object.assign(room, { noticer: null, ends: { at: Date.now() + TIMING.turn, totalMs: TIMING.turn } });
  clock.schedule(room, 'act', TIMING.turn);
}
const saved = () => poolMock.query.mock.calls.filter(([sql]) => /INSERT INTO last_card_games/.test(sql)).map(([, params]) => params as unknown[]);

// Every device plays the first card that fits
function playByItself(sockets: Record<number, Socket>) {
  for (const [id, socket] of Object.entries(sockets)) {
    socket.on('lc:room', ({ phase, game, mine, paused }: Info) => {
      if (phase !== 'play' || paused || !game || !mine || game.turn !== Number(id)) return;
      const room = [...rooms.values()].find(r => r.players.has(Number(id)) && r.table)!;
      const [first] = playable(room.table!, Number(id));
      if (first !== undefined && mine.hand.length === 2) socket.emit('lc:say');
      if (first === undefined) socket.emit('lc:draw');
      else socket.emit('lc:throw', { card: first, colour: isWild(first) ? 'jade' : undefined });
    });
  }
}

describe('a game of Last Card', () => {
  it('friends play a round to the end, and the result is saved', async () => {
    // A connection may send only so many messages in a second. If one is dropped, the game plays for the player soon, also when
    // the player has just drawn a card that fits.
    Object.assign(TIMING, { turn: 400, drawn: 400 });
    const { sockets, room, host, roomCode } = await lobby(3);
    playByItself(sockets);
    const over = waitFor<Info>(host, 'lc:room', info => info.phase === 'over');
    host.emit('lc:start', { settings: { target: 0 } });
    const { game, wins } = await over;
    const { winner, hands, points } = game!.result!;
    expect(hands[winner]).toEqual([]);
    expect(game!.scores[winner]).toBe(points);
    expect(wins).toEqual({ [winner]: 1 });
    const [[code, target, stacking, rounds, players, winnerId, ids, places, left, roundsWon]] = saved() as [[string, number, boolean, number, number, number, number[], number[], number[], number[]]];
    expect([code, target, stacking, rounds, players, winnerId]).toEqual([roomCode, 0, false, 1, 3, winner]);
    expect([...ids].sort()).toEqual([1, 2, 3]);
    expect([ids[0], places[0], left[0], roundsWon[0]]).toEqual([winner, 1, 0, 1]);
    expect(left).toEqual([...left].sort((a, b) => a - b));
    expect(countedUsage()).toEqual(['lastcard_started_friends', 'lastcard_finished_friends']);
    host.emit('lc:toLobby');
    await waitFor<Info>(host, 'lc:room', info => info.phase === 'lobby' && info.game === null);
    expect(room.wins).toEqual({ [winner]: 1 });
  });

  it('a game to 500 has many rounds, and the turn to begin goes around', async () => {
    // The player does nothing, so the game plays for them too
    Object.assign(TIMING, { turn: 1 });
    const { room, host } = await lobby(1, { bots: 3 });
    const firsts: number[] = [];
    host.on('lc:room', ({ phase, game }: Info) => { if (phase === 'deal' && firsts.length < game!.round) firsts.push(room.table!.first); });
    host.emit('lc:start', { settings: { target: 500, stacking: true } });
    // Now and then somebody has 500 points already after two good rounds
    await vi.waitFor(() => expect(room.round > 2 || room.phase === 'over').toBe(true), { timeout: 12_000 });
    // Not all of it is played here
    if (room.phase !== 'over') for (const id of room.table!.seats) room.scores[id] = 490;
    await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 12_000 });
    const [params] = saved();
    expect(params!.slice(1, 5)).toEqual([500, true, room.round, 4]);
    expect(room.round).toBeGreaterThan(1);
    expect(Math.max(...Object.values(room.scores))).toBeGreaterThanOrEqual(500);
    expect(Object.values(room.won).reduce((a, b) => a + b)).toBe(room.round);
    expect(firsts).toEqual(firsts.map((_, i) => (firsts[0]! + i) % 4));
  });

  it('nobody is told the cards of the others, the pile, or whether a +4 is a bluff', async () => {
    const { sockets, room, host } = await started(3);
    arrange(room, 'tomato 5', { 1: ['+4', 'tomato 1', 'jade 2'], 2: ['violet 3', 'jade 4'], 3: ['honey 5', 'honey 6'] });
    const heard: Info[] = [];
    sockets[2]!.on('lc:room', (info: Info) => heard.push(info));
    host.emit('lc:throw', { card: card('+4'), colour: 'jade' });
    await vi.waitFor(() => expect(heard.length).toBeGreaterThan(0));
    const { game, mine } = heard[0]!;
    expect(mine).toEqual({ hand: [card('violet 3'), card('jade 4')], drawn: null, said: false });
    expect(game).toMatchObject({ cards: { 1: 2, 2: 2, 3: 2 }, turn: 2, stack: 4, doubted: 1, colour: 'jade', bowl: [card('tomato 5'), card('+4')], result: null });
    expect(typeof game!.pile).toBe('number');
    expect(JSON.stringify(heard)).not.toMatch(/honest|hands"/);
    // Coming back gives only the own cards too
    const again = await join(await connect(3), room.code);
    expect(again.mine!.hand).toEqual([card('honey 5'), card('honey 6')]);
    expect(JSON.stringify({ ...again, mine: null })).not.toMatch(/honest|hands"/);
  });

  it('only the player in turn plays, and only by the rules', async () => {
    const { sockets, room } = await started(2);
    arrange(room, 'tomato 5', { 1: ['tomato 1', 'jade 9', 'wild'], 2: ['tomato 3', 'tomato 4'] });
    sockets[2]!.emit('lc:throw', { card: card('tomato 3') });
    sockets[2]!.emit('lc:draw');
    sockets[1]!.emit('lc:throw', { card: card('jade 9') });
    sockets[1]!.emit('lc:throw', { card: card('tomato 3') });
    sockets[1]!.emit('lc:throw', { card: card('wild') });
    sockets[1]!.emit('lc:throw', { card: 108 });
    sockets[1]!.emit('lc:throw', { card: 'tomato 1' });
    sockets[1]!.emit('lc:keep');
    sockets[1]!.emit('lc:doubt');
    await sleep(60);
    expect([room.table!.hands[1]!.length, room.table!.hands[2]!.length, inTurn(room.table!)]).toEqual([3, 2, 1]);
    // Twice at the same time is once
    sockets[1]!.emit('lc:throw', { card: card('tomato 1') });
    sockets[1]!.emit('lc:throw', { card: card('tomato 1') });
    await vi.waitFor(() => expect(inTurn(room.table!)).toBe(2));
    expect(room.table!.bowl).toEqual([card('tomato 5'), card('tomato 1')]);
  });

  it('several cards at once only with the house rule, and only the ones with the same number', async () => {
    const { sockets, room } = await started(2);
    arrange(room, 'tomato 5', { 1: ['tomato 7', 'jade 7', 'jade 9', 'violet 1'], 2: ['tomato 3', 'violet 7'] });
    const [red, green, other] = room.table!.hands[1]! as [number, number, number];
    const throwThem = (more: unknown) => sockets[1]!.emit('lc:throw', { card: red, more });
    throwThem([green]);
    await sleep(40);
    expect(room.table!.hands[1]).toHaveLength(4);
    room.table!.together = true;
    for (const more of [[other], [red], [green, green], [card('violet 7')], ['x'], [900], Array(9).fill(green), green, null]) throwThem(more);
    await sleep(60);
    expect(room.table!.hands[1]).toHaveLength(4);
    throwThem([green]);
    await vi.waitFor(() => expect(inTurn(room.table!)).toBe(2));
    expect([room.table!.bowl, room.table!.colour]).toEqual([[card('tomato 5'), red, green], 'jade']);
  });

  it('after drawing a card that fits the player has time to throw it or keep it', async () => {
    const { sockets, room } = await started(2);
    arrange(room, 'tomato 5', { 1: ['jade 1', 'jade 9'], 2: ['tomato 3', 'tomato 4'] });
    room.ends!.at = Date.now() + 500;
    room.table!.pile = [card('honey 1'), card('tomato 7')];
    const drawn = waitFor<Info>(sockets[1]!, 'lc:room', info => info.mine?.drawn === card('tomato 7'));
    sockets[1]!.emit('lc:draw');
    expect((await drawn).game!.clock!.remainingMs).toBeGreaterThan(7_000);
    sockets[1]!.emit('lc:keep');
    await vi.waitFor(() => expect(inTurn(room.table!)).toBe(2));
    expect(room.table!.hands[1]).toHaveLength(3);
  });

  it('a doubt and a forgotten last card are told to everybody', async () => {
    const { sockets, room } = await started(3);
    arrange(room, 'tomato 5', { 1: ['+4', 'tomato 1'], 2: ['violet 3', 'jade 4'], 3: ['honey 5', 'honey 6'] });
    sockets[1]!.emit('lc:throw', { card: card('+4'), colour: 'jade' });
    await vi.waitFor(() => expect(room.table!.forgot).toBe(1));
    sockets[1]!.emit('lc:catch');
    const caught = waitFor<Info>(sockets[2]!, 'lc:room', info => info.game!.news.some(n => n.kind === 'caught' && n.by === 3 && n.who === 1));
    sockets[3]!.emit('lc:catch');
    expect((await caught).game).toMatchObject({ cards: { 1: 3 }, forgot: null, turn: 2, doubted: 1 });
    const doubted = waitFor<Info>(sockets[3]!, 'lc:room', info => info.game!.news.some(n => n.kind === 'doubt'));
    sockets[2]!.emit('lc:doubt');
    const { game } = await doubted;
    expect(game!.news.find(n => n.kind === 'doubt')).toMatchObject({ by: 2, of: 1, right: true });
    expect(game).toMatchObject({ cards: { 1: 7, 2: 2 }, turn: 2, stack: 0 });
  });

  it('the last card is called before the throw, and somebody who forgot can still say it', async () => {
    const { sockets, room } = await started(2);
    const hands = { 1: ['tomato 2', 'jade 1'], 2: ['violet 3', 'jade 4', 'honey 8'] };
    arrange(room, 'tomato 5', hands);
    const said = waitFor<Info>(sockets[1]!, 'lc:room', info => !!info.mine?.said);
    sockets[1]!.emit('lc:say');
    // The others hear it only when the card is thrown
    expect((await said).game!.said).toEqual([]);
    sockets[1]!.emit('lc:throw', { card: card('tomato 2') });
    await vi.waitFor(() => expect(room.table!.said).toEqual([1]));
    expect(room.table!.forgot).toBeNull();
    arrange(room, 'tomato 5', hands);
    sockets[1]!.emit('lc:throw', { card: card('tomato 2') });
    await vi.waitFor(() => expect(room.table!.forgot).toBe(1));
    sockets[1]!.emit('lc:say');
    await vi.waitFor(() => expect([room.table!.forgot, room.table!.said]).toEqual([null, [1]]));
  });
});

describe('the clock of Last Card', () => {
  it('when the time is over the game draws, and after two times it plays for the player until they are back', async () => {
    Object.assign(TIMING, { turn: 60 });
    const { sockets, room, host } = await started(1, { bots: 1 });
    arrange(room, 'tomato 5', { 1: Array(6).fill('jade 1'), [-1]: ['tomato 3', 'tomato 4'] });
    const cards = room.table!.hands[1]!.length;
    // The clock of the arranged turn is the one that is running now
    const drew = waitFor<Info>(host, 'lc:room', info => info.game!.news.some(n => n.kind === 'draw' && n.by === 1));
    expect((await drew).game!.cards[1]).toBeGreaterThan(cards - 1);
    const helped = waitFor<Info>(host, 'lc:room', info => info.game!.helped.includes(1));
    room.table!.hands[-1]!.push(...Array(20).fill(card('jade 2')));
    await helped;
    TIMING.turn = 20_000;
    const back = waitFor<Info>(host, 'lc:room', info => info.game!.helped.length === 0);
    sockets[1]!.emit('lc:back');
    await back;
    await vi.waitFor(() => expect([room.phase === 'play' ? inTurn(room.table!) : 1, room.players.get(1)!.missed]).toEqual([1, 0]));
  });

  it('a bot plays for somebody who left, and they get their own cards when they come back', async () => {
    Object.assign(TIMING, { away: 30, bot: 60 });
    const { sockets, room } = await started(3);
    arrange(room, 'tomato 5', { 1: ['tomato 1', 'jade 9', 'jade 8'], 2: ['tomato 3', 'tomato 4', 'tomato 6'], 3: ['honey 1', 'honey 2', 'honey 3'] });
    sockets[1]!.disconnect();
    // The turn that had begun ends soon, and then the others go on
    await vi.waitFor(() => expect(room.table!.hands[1]).toEqual([card('jade 9'), card('jade 8')]));
    await vi.waitFor(() => expect(inTurn(room.table!)).toBe(2));
    sockets[2]!.emit('lc:throw', { card: card('tomato 3') });
    await vi.waitFor(() => expect(inTurn(room.table!)).toBe(3));
    const state = await join(await connect(1), room.code);
    expect(state.mine!.hand).toEqual([card('jade 9'), card('jade 8')]);
    sockets[3]!.emit('lc:draw');
    if (room.table!.drawn !== null) sockets[3]!.emit('lc:keep');
    await vi.waitFor(() => expect(inTurn(room.table!) === 1 || room.table!.drawn !== null).toBe(true));
    sockets[3]!.emit('lc:keep');
    await vi.waitFor(() => expect([inTurn(room.table!), room.ends?.totalMs]).toEqual([1, 20_000]));
  });

  it('nothing goes on in an empty room, and the player gets a whole turn when coming back', async () => {
    Object.assign(TIMING, { turn: 50 });
    const { sockets, room } = await started(1, { solo: true });
    sockets[1]!.disconnect();
    await vi.waitFor(() => expect(room.held).not.toBeNull());
    const before = JSON.stringify(room.table);
    await sleep(120);
    expect(JSON.stringify(room.table)).toBe(before);
    TIMING.turn = 20_000;
    await join(await connect(1), room.code);
    await vi.waitFor(() => expect([room.held, room.phase === 'play' ? inTurn(room.table!) : 1]).toEqual([null, 1]));
  });

  it('a pause stops the clock and the moves', async () => {
    const { sockets, room, host } = await started(2);
    arrange(room, 'tomato 5', { 1: ['tomato 1', 'jade 9'], 2: ['tomato 3', 'tomato 4'] });
    const paused = waitFor<Info>(host, 'lc:room', info => info.paused !== null);
    sockets[2]!.emit('lc:pause');
    const { game } = await paused;
    sockets[1]!.emit('lc:throw', { card: card('tomato 1') });
    await sleep(60);
    expect(room.table!.hands[1]).toHaveLength(2);
    const resumed = waitFor<Info>(host, 'lc:room', info => info.paused === null);
    for (const socket of Object.values(sockets)) socket.emit('lc:ready', { ready: true });
    expect((await resumed).game!.clock!.remainingMs).toBeGreaterThan(game!.clock!.remainingMs - 40);
  });

  it('a bot notices now and then that the last card was not called, but never when it was', async () => {
    const { sockets, room } = await started(1, { bots: 3, settings: { target: 500 } });
    // Whether a bot was the first to do something after the throw, by the number of the news
    const caught = new Set<number>();
    sockets[1]!.on('lc:room', ({ game }: Info) => game?.news.forEach(n => { if (n.kind === 'caught' && n.who === 1) caught.add(n.n); }));
    const throwSecondToLast = async (say: boolean) => {
      await vi.waitFor(() => expect(room.phase).toBe('play'));
      // The game must not end in the middle of the test
      room.scores = {};
      arrange(room, 'tomato 5', { 1: ['tomato 2', 'jade 1'], [-1]: Array(9).fill('honey 1'), [-2]: Array(9).fill('honey 2'), [-3]: Array(9).fill('honey 3') });
      // A bot may win the round at once, and the first card of the next one can be the same. So this looks at the old table.
      const table = room.table!;
      if (say) sockets[1]!.emit('lc:say');
      sockets[1]!.emit('lc:throw', { card: card('tomato 2') });
      await vi.waitFor(() => expect(table.bowl).not.toEqual([card('tomato 5')]));
      await sleep(40);
    };
    for (let i = 0; i < 10; i++) await throwSecondToLast(true);
    expect(caught.size).toBe(0);
    for (let i = 0; i < 30; i++) await throwSecondToLast(false);
    // On average every other time
    expect(caught.size).toBeGreaterThan(4);
    expect(caught.size).toBeLessThan(26);
  });
});

describe('the room of Last Card', () => {
  it('needs two, the host adds bots, and a person takes the place of a bot', async () => {
    const { room, host, sockets } = await lobby(2);
    sockets[2]!.emit('lc:addBot');
    await sleep(40);
    expect(room.bots).toEqual([]);
    for (let i = 0; i < 9; i++) host.emit('lc:addBot');
    await vi.waitFor(() => expect(room.bots).toHaveLength(4));
    await join(await connect(3), room.code);
    await vi.waitFor(() => expect(room.bots).toHaveLength(3));
    host.emit('lc:removeBot', { userId: room.bots[0]!.userId });
    await vi.waitFor(() => expect(room.bots).toHaveLength(2));
  });

  it('somebody who comes to the results takes the place of a bot only in the next game', async () => {
    const { room, host } = await lobby(1, { bots: 5 });
    room.phase = 'over';
    expect((await join(await connect(2), room.code)).players).toHaveLength(7);
    await sleep(40);
    expect(room.bots).toHaveLength(5);
    host.emit('lc:start', {});
    await vi.waitFor(() => expect(room.table!.seats).toHaveLength(6));
    expect(room.bots).toHaveLength(4);
  });

  it('one player alone cannot start, and a game against bots is ready to start', async () => {
    const { room, host } = await lobby(1);
    host.emit('lc:start', {});
    await sleep(40);
    expect(room.phase).toBe('lobby');
    const solo = await lobby(1, { solo: true });
    expect(solo.room.bots).toHaveLength(3);
    const rejected = waitFor<{ message: string }>(await connect(2).then(s => { s.emit('lc:join', { roomCode: solo.roomCode }); return s; }), 'lc:joinRejected');
    expect((await rejected).message).toMatch(/solo game/);
  });

  it('a running game cannot be joined, but a player may come back to it', async () => {
    const { room } = await started(2);
    const late = await connect(5);
    const rejected = waitFor<{ message: string }>(late, 'lc:joinRejected');
    late.emit('lc:join', { roomCode: room.code });
    expect((await rejected).message).toMatch(/already running/);
    expect((await join(await connect(2), room.code)).mine!.hand).toHaveLength(room.table!.hands[2]!.length);
  });

  it('only sensible settings are taken', async () => {
    const { room, host } = await lobby(1);
    host.emit('lc:settings', { settings: { target: 500, stacking: true, untilFits: true } });
    await vi.waitFor(() => expect(room.settings).toEqual({ target: 500, stacking: true, together: false, untilFits: true }));
    host.emit('lc:settings', { settings: { target: 7, stacking: 'yes', together: 1 } });
    await sleep(40);
    expect(room.settings).toEqual({ target: 500, stacking: true, together: false, untilFits: true });
  });

  it('a game won by a bot has no winner in the database', async () => {
    const { room, host } = await lobby(1, { solo: true });
    Object.assign(TIMING, { turn: 1 });
    for (let i = 0; i < 30 && !saved().some(p => p[5] === null); i++) {
      host.emit('lc:start', {});
      await vi.waitFor(() => expect(room.phase).not.toBe('over'));
      await vi.waitFor(() => expect(room.phase).toBe('over'), { timeout: 10_000 });
    }
    const params = saved().find(p => p[5] === null)!;
    expect(params.slice(1, 7)).toEqual([0, false, 1, 4, null, [1]]);
    expect(countedUsage()).toContain('lastcard_finished_bots');
  });
});
