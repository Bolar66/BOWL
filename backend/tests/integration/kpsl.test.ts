import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { closeAllSockets, connectAs, expectNoEvent, sleep, startServer, waitFor } from './helpers';
import { countedUsage, gameQueriesMock, lobbyGames, poolMock } from './mocks';
import { GO_ON } from '../../src/games/goOn';
import { GRACE } from '../../src/games/kpsl/rounds';

// The database is replaced: the game logic really runs over socket connections
vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));

let url: string;
let close: () => Promise<void>;
let nextCode = 0;
let nextGameId = 100;

beforeAll(async () => {
  ({ url, close } = await startServer());
});
afterEach(() => {
  closeAllSockets();
  vi.restoreAllMocks();
});
afterAll(async () => close());

// A new room "in the database" and the players in it; the first player is the creator of the room (host)
async function setupRoom(players: { id: number; name: string }[]) {
  const roomCode = `K${String(nextCode++).padStart(3, '0')}`;
  lobbyGames.set(roomCode, { id: nextGameId++, status: 'lobby', hostUserId: players[0]!.id });
  const sockets: Socket[] = [];
  for (const p of players) {
    const s = await connectAs(url, p.id, p.name);
    const state = waitFor(s, 'room:state');
    s.emit('room:join', { roomCode });
    await state;
    sockets.push(s);
  }
  return { roomCode, sockets };
}

const FAST = { mode: 'classic', winsRequired: 1, speed: 'fast', roundGap: 2, firstRoundSeconds: 5, laterRoundSeconds: 3 };

// The host starts, everyone confirms being ready, and the start of the first round is awaited
async function startGame(roomCode: string, sockets: Socket[], settings: Record<string, unknown> = FAST) {
  const round = waitFor(sockets[0]!, 'round:start');
  await getEveryoneReady(roomCode, sockets, settings);
  return round;
}
// Alone with bots there is nobody to wait for: Start is enough
async function startAlone(roomCode: string, me: Socket) {
  const round = waitFor(me, 'round:start');
  me.emit('game:start', { roomCode, ...FAST });
  return round;
}
// Only until everyone is ready: the first round starts 0.8 seconds later
async function getEveryoneReady(roomCode: string, sockets: Socket[], settings: Record<string, unknown> = FAST) {
  const ready = waitFor(sockets[0]!, 'ready:check');
  sockets[0]!.emit('game:start', { roomCode, ...settings });
  expect((await ready).reason).toBe('game-start');
  const allReady = waitFor(sockets[0]!, 'ready:allReady');
  for (const s of sockets) s.emit('ready:submit', { roomCode });
  await allReady;
}

describe('KPSL: joining a room', () => {
  it('an unknown room is rejected', async () => {
    const s = await connectAs(url, 1, 'Ville');
    const rejected = waitFor(s, 'room:joinRejected');
    s.emit('room:join', { roomCode: 'ZZZZ' });
    expect((await rejected).message).toMatch(/^Room not found in Rock Paper Scissors\. Check the code/);
  });

  it('a second tab does not take the place of the first one, and closing it does not take the player out', async () => {
    const { roomCode, sockets: [host, friend] } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const tab = await connectAs(url, 1, 'Ville');
    const state = waitFor(tab, 'room:state');
    tab.emit('room:join', { roomCode });
    await state;
    for (const from of [host!, tab]) {
      const settings = waitFor(friend!, 'settings:update');
      from.emit('settings:update', { roomCode, settings: { winsRequired: from === tab ? 5 : 2 } });
      expect((await settings).winsRequired).toBe(from === tab ? 5 : 2);
    }
    const quiet = expectNoEvent(friend!, 'room:players', 300);
    tab.disconnect();
    await quiet;
    const ready = waitFor(friend!, 'ready:check');
    host!.emit('game:start', { roomCode, ...FAST });
    expect((await ready).total).toBe(2);
  });

  it('leaving in one tab takes the player out, and the other tab is told', async () => {
    const { roomCode, sockets: [host, friend] } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const tab = await connectAs(url, 2, 'Matti');
    const state = waitFor(tab, 'room:state');
    tab.emit('room:join', { roomCode });
    await state;
    const [told, players] = [waitFor(friend!, 'room:joinRejected'), waitFor(host!, 'room:players', d => d.players.length === 1)];
    tab.emit('room:leave', { roomCode });
    expect((await told).message).toMatch(/^You left this room in another tab/);
    await players;
    const quiet = expectNoEvent(friend!, 'chat:message', 300);
    host!.emit('chat:send', { roomCode, text: 'Hello?' });
    await quiet;
  });

  it('the player list updates and the creator is the host', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const s2 = await connectAs(url, 2, 'Matti');
    const players = waitFor(sockets[0]!, 'room:players', d => d.players.length === 2);
    s2.emit('room:join', { roomCode });
    const { players: list } = await players;
    expect(list.map((p: any) => [p.username, p.isHost])).toEqual([['Ville', true], ['Matti', false]]);
  });

  it('a full room (4) cannot be joined', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    for (let i = 0; i < 3; i++) {
      const added = waitFor(sockets[0]!, 'room:players', d => d.players.length === i + 2);
      sockets[0]!.emit('room:addBot', { roomCode });
      await added;
    }
    const s5 = await connectAs(url, 5, 'Myöhäinen');
    const rejected = waitFor(s5, 'room:joinRejected');
    s5.emit('room:join', { roomCode });
    expect((await rejected).message).toBe('The room is full');
  });

  it('only the host can start, and at least two players are needed', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const notHost = waitFor(sockets[1]!, 'error:message');
    sockets[1]!.emit('game:start', { roomCode, ...FAST });
    expect((await notHost).message).toBe('Only the host can start the game');

    const solo = await setupRoom([{ id: 3, name: 'Yksin' }]);
    const tooFew = waitFor(solo.sockets[0]!, 'error:message');
    solo.sockets[0]!.emit('game:start', { roomCode: solo.roomCode, ...FAST });
    expect((await tooFew).message).toBe('At least 2 players are needed');
  });

  it('a new player cannot join a game in progress', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    await startGame(roomCode, sockets);
    const late = await connectAs(url, 3, 'Myöhäinen');
    const rejected = waitFor(late, 'room:joinRejected');
    late.emit('room:join', { roomCode });
    expect((await rejected).message).toBe('The game is already running. Wait until it ends.');
  });
});

describe('KPSL: anonymous usage totals', () => {
  beforeEach(() => { poolMock.query.mockClear(); });

  it('counts a game between friends as started and finished', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    await startGame(roomCode, sockets);
    expect(countedUsage()).toEqual(['kpsl_started_friends']);
    const over = waitFor(sockets[0]!, 'game:over');
    sockets[0]!.emit('pick:submit', { roomCode, symbol: 'rock' });
    sockets[1]!.emit('pick:submit', { roomCode, symbol: 'scissors' });
    await over;
    expect(countedUsage()).toEqual(['kpsl_started_friends', 'kpsl_finished_friends']);
  });

  it('counts a game against a bot separately, and an abandoned game only as started', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const added = waitFor(sockets[0]!, 'room:players', d => d.players.length === 2);
    sockets[0]!.emit('room:addBot', { roomCode });
    await added;
    await startAlone(roomCode, sockets[0]!);
    sockets[0]!.emit('room:leave', { roomCode });
    await sleep(100);
    expect(countedUsage()).toEqual(['kpsl_started_bots']);
  });

  it('counts a forfeited game only as started', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    await startGame(roomCode, sockets);
    const over = waitFor(sockets[0]!, 'game:over');
    sockets[1]!.emit('room:leave', { roomCode });
    expect((await over).reason).toBe('forfeit');
    expect(countedUsage()).toEqual(['kpsl_started_friends']);
  });
});

describe('KPSL: rounds and the winner', () => {
  it('rock beats scissors, the game ends and the result is saved', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    const round = await startGame(roomCode, sockets);
    expect(round).toMatchObject({ roundNumber: 1, duration: 5, mode: 'classic' });
    expect(gameQueriesMock.markGameStarted).toHaveBeenCalledWith(expect.any(Number), [1, 2], 'classic', FAST.winsRequired);

    const speedup = waitFor(a, 'round:speedup');
    const reveal = waitFor(a, 'round:reveal');
    const over = waitFor(a, 'game:over');
    a.emit('pick:submit', { roomCode, symbol: 'rock' });
    b.emit('pick:submit', { roomCode, symbol: 'scissors' });

    // When everyone has picked, the timer drops to three seconds
    expect((await speedup).remainingSeconds).toBeLessThanOrEqual(3);
    const result = await reveal;
    expect(result.winners).toEqual(['Ville']);
    expect(result.isDraw).toBe(false);
    expect(result.results).toEqual([
      { username: 'Ville', symbol: 'rock', dnf: false },
      { username: 'Matti', symbol: 'scissors', dnf: false },
    ]);
    const final = await over;
    expect(final.winner).toBe('Ville');
    expect(final.matchWins).toEqual([{ userId: 1, wins: 1 }]);

    await sleep(50);
    expect(gameQueriesMock.saveRound).toHaveBeenCalled();
    expect(gameQueriesMock.finalizeGame).toHaveBeenCalled();
  });

  it('Lizard–Spock: lizard beats Spock', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    const round = await startGame(roomCode, sockets, { ...FAST, mode: 'extended' });
    expect(round.mode).toBe('extended');
    const reveal = waitFor(a, 'round:reveal');
    a.emit('pick:submit', { roomCode, symbol: 'spock' });
    b.emit('pick:submit', { roomCode, symbol: 'lizard' });
    expect((await reveal).winners).toEqual(['Matti']);
  });

  it('Spock is not a valid pick in a classic game', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    await startGame(roomCode, sockets);
    const ignored = expectNoEvent(sockets[1]!, 'pick:count', 500);
    sockets[0]!.emit('pick:submit', { roomCode, symbol: 'spock' });
    await ignored;
  });

  it('a draw replays the round', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);
    const retry = waitFor(a, 'round:retry');
    const restart = waitFor(a, 'round:start', d => d.roundNumber === 1);
    a.emit('pick:submit', { roomCode, symbol: 'paper' });
    b.emit('pick:submit', { roomCode, symbol: 'paper' });
    const { reason, results } = await retry;
    expect(reason).toBe('draw');
    // The equal hands are sent too, so the table can show why the round was a draw
    expect(results).toEqual([
      { username: 'Ville', symbol: 'paper', dnf: false },
      { username: 'Matti', symbol: 'paper', dnf: false },
    ]);
    await restart;
  });

  // Aino (3) and Ville (1) reach the target of one win in the same round, and Matti (2) loses it
  async function sharedWin() {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }, { id: 3, name: 'Aino' }]);
    const [ville, matti, aino] = sockets as [Socket, Socket, Socket];
    await startGame(roomCode, sockets);
    const reveal = waitFor(ville, 'round:reveal');
    const noEnd = expectNoEvent(ville, 'game:over', 3500);
    const decider = waitFor(ville, 'round:start');
    ville.emit('pick:submit', { roomCode, symbol: 'rock' });
    matti.emit('pick:submit', { roomCode, symbol: 'scissors' });
    aino.emit('pick:submit', { roomCode, symbol: 'rock' });
    expect(await reveal).toMatchObject({ winners: ['Ville', 'Aino'], decider: ['Ville', 'Aino'] });
    await noEnd;
    expect(await decider).toMatchObject({ roundNumber: 2, decider: ['Ville', 'Aino'], dnf: ['Matti'] });
    return { roomCode, ville, matti, aino };
  }

  it('players who reach the target together play a deciding round for the win', async () => {
    const { roomCode, ville, matti, aino } = await sharedWin();
    // A draw is replayed by the same two players
    const retry = waitFor(ville, 'round:retry');
    const again = waitFor(ville, 'round:start');
    ville.emit('pick:submit', { roomCode, symbol: 'rock' });
    aino.emit('pick:submit', { roomCode, symbol: 'rock' });
    expect(await retry).toMatchObject({ reason: 'draw' });
    expect(await again).toMatchObject({ roundNumber: 2, decider: ['Ville', 'Aino'], dnf: ['Matti'] });

    const count = waitFor(ville, 'pick:count');
    const over = waitFor(ville, 'game:over');
    // Matti only watches: the hand is not accepted
    matti.emit('pick:submit', { roomCode, symbol: 'paper' });
    ville.emit('pick:submit', { roomCode, symbol: 'rock' });
    expect(await count).toMatchObject({ picked: 1, total: 2, pickedNames: ['Ville'] });
    aino.emit('pick:submit', { roomCode, symbol: 'paper' });
    expect(await over).toMatchObject({
      winner: 'Aino',
      finalWins: [{ username: 'Ville', wins: 1 }, { username: 'Matti', wins: 0 }, { username: 'Aino', wins: 2 }],
      matchWins: [{ userId: 3, wins: 1 }],
    });
    await sleep(50);
    expect(gameQueriesMock.finalizeGame).toHaveBeenLastCalledWith(expect.any(Number), 'classic', expect.any(Array), expect.any(Object), 3);
  });

  it('a player who leaves a deciding round gives the win to the other', async () => {
    const { roomCode, ville, matti } = await sharedWin();
    const over = waitFor(matti, 'game:over');
    ville.emit('room:leave', { roomCode });
    expect(await over).toMatchObject({ winner: 'Aino' });
    // The game ends only once
    await expectNoEvent(matti, 'game:over', 300);
  });

  it('a player who does not pick loses a heart, and a two-player round is replayed', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);
    const missed = waitFor(a, 'round:missed');
    const retry = waitFor(a, 'round:retry');
    const restart = waitFor(a, 'round:start');
    a.emit('pick:submit', { roomCode, symbol: 'rock' });
    expect(await missed).toMatchObject({ names: ['Matti'], retry: true });
    expect((await retry).reason).toBe('missed-pick');
    const { hearts } = await restart;
    expect(hearts).toEqual([{ username: 'Ville', hearts: 3 }, { username: 'Matti', hearts: 2 }]);
  });

  it('if neither player picks and the hearts run out, the game ends without a winner', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);
    // 3 hearts each: three replayed rounds, and the game ends after the fourth (4 × 5 s)
    const over = await waitFor(a, 'game:over', () => true, 35_000);
    expect(over).toMatchObject({ winner: null, reason: 'inactive' });
    expect(gameQueriesMock.finalizeGame).toHaveBeenCalledWith(expect.any(Number), 'classic', expect.any(Array), expect.any(Object), null);

    // A page reload in the end dialog: the state tells that the game ended without a winner
    const state = waitFor(a, 'room:state');
    a.emit('room:join', { roomCode });
    expect(await state).toMatchObject({ gameOver: true, gameOverWinner: null, gameOverReason: 'inactive' });
  }, 45_000);

  it('a bot plays by itself', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // the bot quickly picks rock
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const [a] = sockets as [Socket];
    const added = waitFor(a, 'room:players', d => d.players.length === 2);
    a.emit('room:addBot', { roomCode });
    const bot = (await added).players[1];
    expect(bot).toMatchObject({ isBot: true, username: 'Robo-Ron' });
    expect(bot.userId).toBeLessThan(0);

    await startAlone(roomCode, a);
    const over = waitFor(a, 'game:over');
    a.emit('pick:submit', { roomCode, symbol: 'paper' });
    expect((await over).winner).toBe('Ville');
  });

  it('a bot takes another name when a person with the same name joins', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const [a] = sockets as [Socket];
    const added = waitFor(a, 'room:players', d => d.players.length === 2);
    a.emit('room:addBot', { roomCode });
    expect((await added).players[1]?.username).toBe('Robo-Ron');

    const all = waitFor(a, 'room:players', d => d.players.length === 3);
    const b = await connectAs(url, 2, 'Robo-Ron');
    b.emit('room:join', { roomCode });
    expect((await all).players.map((p: { username: string; isBot: boolean }) => [p.username, p.isBot])).toEqual([['Ville', false], ['Bit-Betty', true], ['Robo-Ron', false]]);
    b.disconnect();
  });
});

describe('KPSL: pause, coming back and chat', () => {
  it('a pause stops the round, and it starts over when everyone is ready', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);

    const pausedBy = waitFor(b, 'game:pausedBy');
    const check = waitFor(b, 'ready:check');
    a.emit('game:pauseToggle', { roomCode });
    expect((await pausedBy).username).toBe('Ville');
    expect((await check).reason).toBe('manual-pause');

    // During a pause no picks are accepted and the round does not end
    await expectNoEvent(a, 'round:reveal', 300);

    const allReady = waitFor(a, 'ready:allReady');
    const resumed = waitFor(a, 'round:start');
    a.emit('ready:submit', { roomCode });
    b.emit('ready:submit', { roomCode });
    await allReady;
    expect((await resumed).roundNumber).toBe(1);
  });

  it('a player who leaves just before the first round ends the game for good', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    await getEveryoneReady(roomCode, sockets);
    const over = waitFor(a, 'game:over');
    b.emit('room:leave', { roomCode });
    expect(await over).toMatchObject({ winner: 'Ville', reason: 'forfeit' });
    await expectNoEvent(a, 'round:start', 1_200);
  });

  it('the others go on without a player who does not answer, and the player can come back', async () => {
    const { afterMs } = GO_ON;
    GO_ON.afterMs = 700;
    try {
      const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
      const [a, b] = sockets as [Socket, Socket];
      await startGame(roomCode, sockets);
      const check = waitFor(a, 'ready:check');
      a.emit('game:pauseToggle', { roomCode });
      expect((await check).goOnInMs).toBeNull();
      const status = waitFor(a, 'ready:status');
      a.emit('ready:submit', { roomCode });
      expect((await status).goOnInMs).toBeGreaterThan(600);
      // Too early
      a.emit('ready:goOn', { roomCode });
      await expectNoEvent(a, 'ready:allReady', 500);
      await sleep(300);
      const round = waitFor(b, 'round:start');
      a.emit('ready:goOn', { roomCode });
      await round;

      // The next pause waits only for the one who is here
      const goesOn = waitFor(a, 'ready:allReady');
      a.emit('game:pauseToggle', { roomCode });
      a.emit('ready:submit', { roomCode });
      await goesOn;
      await waitFor(a, 'round:start');
      // A hand from the missing player: waited for again
      b.emit('pick:submit', { roomCode, symbol: 'rock' });
      await waitFor(a, 'pick:count');
      a.emit('game:pauseToggle', { roomCode });
      a.emit('ready:submit', { roomCode });
      await expectNoEvent(a, 'ready:allReady', 300);
    } finally { GO_ON.afterMs = afterMs; }
  });

  it('a rematch is saved for a player who comes back to it, but not for one who is away', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }, { id: 3, name: 'Aino' }]);
    const [a, b, c] = sockets as [Socket, Socket, Socket];
    const times = { ...GRACE };
    Object.assign(GRACE, { pauseMs: 20, returnMs: 60 });
    // The bots are quick and always pick scissors
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    try {
      await startGame(roomCode, sockets);
      const bots = waitFor(a, 'room:players', d => d.players.filter((p: { isBot: boolean }) => p.isBot).length === 2);
      b.disconnect();
      c.disconnect();
      await bots;
      const play = async () => {
        const over = waitFor(a, 'game:over');
        const pick = () => a.emit('pick:submit', { roomCode, symbol: 'rock' });
        a.on('round:start', pick);
        pick();
        await over;
        a.off('round:start', pick);
      };
      await play();
      await vi.waitFor(() => expect(gameQueriesMock.finalizeGame).toHaveBeenCalled());
      const savedFor = () => gameQueriesMock.finalizeGame.mock.lastCall as unknown as [number, string, { userId: number }[], Record<number, unknown>, number | null];
      // Everyone was in the first game, but only the hands of the one who stayed are counted
      expect(savedFor()[2].map(p => p.userId)).toEqual([1, 2, 3]);
      expect(Object.keys(savedFor()[3])).toEqual(['1']);

      gameQueriesMock.finalizeGame.mockClear();
      const round = waitFor(a, 'round:start');
      a.emit('game:replay', { roomCode, autoStart: true, mode: 'classic', winsRequired: 1 });
      await round;
      expect(gameQueriesMock.markGameStarted.mock.lastCall![1]).toEqual([1]);
      const back = await connectAs(url, 2, 'Matti');
      const state = waitFor(back, 'room:state');
      back.emit('room:join', { roomCode });
      await state;
      back.on('round:start', () => back.emit('pick:submit', { roomCode, symbol: 'scissors' }));
      back.emit('pick:submit', { roomCode, symbol: 'scissors' });
      await play();
      await vi.waitFor(() => expect(gameQueriesMock.finalizeGame).toHaveBeenCalled());
      expect(savedFor()[2].map(p => p.userId)).toEqual([1, 2]);
    } finally {
      Object.assign(GRACE, times);
    }
  });

  it('a pause just before the first round keeps the round from starting', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a] = sockets as [Socket];
    await getEveryoneReady(roomCode, sockets);
    const check = waitFor(a, 'ready:check');
    a.emit('game:pauseToggle', { roomCode });
    expect((await check).reason).toBe('manual-pause');
    await expectNoEvent(a, 'round:start', 1_200);
    const resumed = waitFor(a, 'round:start');
    for (const s of sockets) s.emit('ready:submit', { roomCode });
    expect((await resumed).roundNumber).toBe(1);
  });

  it('a pause while the round is being saved holds, and the next round starts only once', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets, { ...FAST, winsRequired: 3 });
    let saved = () => {};
    gameQueriesMock.saveRound.mockImplementationOnce(() => new Promise<void>(done => { saved = done; }));
    const reveal = waitFor(a, 'round:reveal');
    a.emit('pick:submit', { roomCode, symbol: 'rock' });
    b.emit('pick:submit', { roomCode, symbol: 'scissors' });
    await reveal;
    const check = waitFor(a, 'ready:check');
    a.emit('game:pauseToggle', { roomCode });
    await check;
    saved();
    // The next round would come after two seconds
    await expectNoEvent(a, 'round:start', 2_300);
    const resumed = waitFor(a, 'round:start');
    for (const s of sockets) s.emit('ready:submit', { roomCode });
    expect((await resumed).roundNumber).toBe(2);
    await expectNoEvent(a, 'round:start', 2_300);
  });

  it('the next round waits for a player whose connection dropped between the rounds', async () => {
    const { pauseMs } = GRACE;
    GRACE.pauseMs = 200;
    try {
      const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
      const [a, b] = sockets as [Socket, Socket];
      await startGame(roomCode, sockets, { ...FAST, winsRequired: 3 });
      const reveal = waitFor(a, 'round:reveal');
      a.emit('pick:submit', { roomCode, symbol: 'rock' });
      b.emit('pick:submit', { roomCode, symbol: 'scissors' });
      await reveal;
      const paused = waitFor(a, 'game:pause');
      b.disconnect();
      expect(await paused).toMatchObject({ paused: true, waitingFor: ['Matti'] });
      await expectNoEvent(a, 'round:start', 2_300);
      // A player who comes to the room now has not heard that the game waits
      const waiting = waitFor(a, 'room:state');
      a.emit('room:join', { roomCode });
      expect((await waiting).waitingFor).toEqual(['Matti']);
      const resumed = waitFor(a, 'round:start');
      const back = await connectAs(url, 2, 'Matti');
      const state = waitFor(back, 'room:state');
      back.emit('room:join', { roomCode });
      expect((await state).waitingFor).toEqual([]);
      expect((await resumed).roundNumber).toBe(2);
    } finally { GRACE.pauseMs = pauseMs; }
  });

  it('a round that ends while nobody is connected does not stop the game', async () => {
    // Everybody loads the page again just when the round ends
    const roundWithNobodyHere = async (settings: Record<string, unknown>, ids: [number, number]) => {
      const players = [{ id: ids[0], name: 'Ville' }, { id: ids[1], name: 'Matti' }];
      const { roomCode, sockets } = await setupRoom(players);
      const [a, b] = sockets as [Socket, Socket];
      await startGame(roomCode, sockets, { ...FAST, ...settings });
      const speedup = waitFor(a, 'round:speedup');
      a.emit('pick:submit', { roomCode, symbol: 'rock' });
      b.emit('pick:submit', { roomCode, symbol: 'scissors' });
      await speedup;
      a.disconnect();
      b.disconnect();
      await vi.waitFor(() => expect(gameQueriesMock.saveRound).toHaveBeenCalledTimes(3), 5_000);
      const back = await Promise.all(players.map(p => connectAs(url, p.id, p.name)));
      const state = waitFor(back[0]!, 'room:state');
      const next = settings.winsRequired === 3 && settings.speed === 'fast' ? waitFor(back[0]!, 'round:start') : null;
      for (const s of back) s.emit('room:join', { roomCode });
      return { state: await state, next: await next };
    };
    gameQueriesMock.saveRound.mockClear();
    const [fast, relaxed, last] = await Promise.all([
      roundWithNobodyHere({ winsRequired: 3, speed: 'fast' }, [1, 2]),
      roundWithNobodyHere({ winsRequired: 3, speed: 'relaxed' }, [3, 4]),
      roundWithNobodyHere({ winsRequired: 1 }, [5, 6]),
    ]);
    expect(fast.next).toMatchObject({ roundNumber: 2 });
    expect(relaxed.state).toMatchObject({ roundActive: false, ready: { reason: 'round-gap', readyNames: [] } });
    expect(last.state).toMatchObject({ gameOver: true, gameOverWinner: 'Ville' });
  });

  it('a new game can be started only after the end of the present one', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    poolMock.query.mockClear();
    await startGame(roomCode, sockets);
    const noReset = expectNoEvent(b, 'game:reset', 300);
    a.emit('game:replay', { roomCode, autoStart: false });
    await noReset;
    const over = waitFor(a, 'game:over');
    a.emit('pick:submit', { roomCode, symbol: 'rock' });
    b.emit('pick:submit', { roomCode, symbol: 'scissors' });
    await over;
    // Two taps on "Play again" start one game, and it is counted as well
    const check = waitFor(b, 'ready:check');
    for (let i = 0; i < 2; i++) a.emit('game:replay', { roomCode, autoStart: true, mode: 'classic', winsRequired: 1 });
    expect((await check).reason).toBe('game-start');
    await expectNoEvent(b, 'ready:check', 200);
    expect(countedUsage()).toEqual(['kpsl_started_friends', 'kpsl_finished_friends', 'kpsl_started_friends']);
  });

  it('a second tap that is saved late does not take the result of the game that is on', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    const play = async () => {
      const over = waitFor(a, 'game:over');
      a.emit('pick:submit', { roomCode, symbol: 'rock' });
      b.emit('pick:submit', { roomCode, symbol: 'scissors' });
      await over;
    };
    await startGame(roomCode, sockets);
    await play();
    let saveLate = () => {};
    gameQueriesMock.createGameRow
      .mockImplementationOnce(async () => ({ id: 901, roomCode: 'K901' }))
      .mockImplementationOnce(() => new Promise(done => { saveLate = () => done({ id: 902, roomCode: 'K902' }); }));
    const reset = waitFor(a, 'game:reset');
    for (let i = 0; i < 2; i++) a.emit('game:replay', { roomCode, autoStart: false, mode: 'classic', winsRequired: 1 });
    await reset;
    await startGame(roomCode, sockets);
    saveLate();
    await play();
    expect(gameQueriesMock.finalizeGame.mock.lastCall?.[0]).toBe(901);
  });

  it('a page reload during a round restores the state and the own pick', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets, { ...FAST, firstRoundSeconds: 10 });
    const counted = waitFor(a, 'pick:count');
    a.emit('pick:submit', { roomCode, symbol: 'scissors' });
    await counted;
    a.disconnect();

    const again = await connectAs(url, 1, 'Ville');
    const state = waitFor(again, 'room:state');
    again.emit('room:join', { roomCode });
    expect(await state).toMatchObject({ roundActive: true, roundNumber: 1, myPick: 'scissors', mode: 'classic' });
  });

  it('a chat message reaches everyone, with control characters removed', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const msg = waitFor(sockets[1]!, 'chat:message');
    sockets[0]!.emit('chat:send', { roomCode, text: '  moi\u202E   kaikki ' });
    expect(await msg).toMatchObject({ userId: 1, username: 'Ville', text: 'moi kaikki', emote: false });
  });

  it('someone outside the room cannot send to the chat', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const outsider = await connectAs(url, 9, 'Ulkopuolinen');
    const silent = expectNoEvent(sockets[0]!, 'chat:message', 400);
    outsider.emit('chat:send', { roomCode, text: 'hei' });
    await silent;
  });
});
