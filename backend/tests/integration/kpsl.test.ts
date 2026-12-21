import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import { closeAllSockets, connectAs, expectNoEvent, sleep, startServer, waitFor } from './helpers';
import { countedUsage, gameQueriesMock, lobbyGames, poolMock } from './mocks';

// Tietokanta korvataan: pelilogiikka ajetaan oikeasti socket-yhteyksien yli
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

// Uusi huone "tietokantaan" ja pelaajat sisään; ensimmäinen pelaaja on huoneen luoja (host)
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

// Host aloittaa, kaikki kuittaavat valmiiksi, ja odotetaan ensimmäisen kierroksen alkua
async function startGame(roomCode: string, sockets: Socket[], settings: Record<string, unknown> = FAST) {
  const ready = waitFor(sockets[0]!, 'ready:check');
  sockets[0]!.emit('game:start', { roomCode, ...settings });
  expect((await ready).reason).toBe('game-start');
  const round = waitFor(sockets[0]!, 'round:start');
  for (const s of sockets) s.emit('ready:submit', { roomCode });
  return round;
}

describe('KPSL: huoneeseen liittyminen', () => {
  it('tuntematon huone hylätään', async () => {
    const s = await connectAs(url, 1, 'Ville');
    const rejected = waitFor(s, 'room:joinRejected');
    s.emit('room:join', { roomCode: 'ZZZZ' });
    expect((await rejected).message).toBe('Huonetta ei löytynyt');
  });

  it('kelvoton huonekoodi ohitetaan hiljaa', async () => {
    const s = await connectAs(url, 1, 'Ville');
    const silent = expectNoEvent(s, 'room:joinRejected', 400);
    s.emit('room:join', { roomCode: '<script>' });
    await silent;
  });

  it('pelaajalista päivittyy ja luoja on host', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const s2 = await connectAs(url, 2, 'Matti');
    const players = waitFor(sockets[0]!, 'room:players', d => d.players.length === 2);
    s2.emit('room:join', { roomCode });
    const { players: list } = await players;
    expect(list.map((p: any) => [p.username, p.isHost])).toEqual([['Ville', true], ['Matti', false]]);
  });

  it('täyteen huoneeseen (4) ei pääse', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    for (let i = 0; i < 3; i++) {
      const added = waitFor(sockets[0]!, 'room:players', d => d.players.length === i + 2);
      sockets[0]!.emit('room:addBot', { roomCode });
      await added;
    }
    const s5 = await connectAs(url, 5, 'Myöhäinen');
    const rejected = waitFor(s5, 'room:joinRejected');
    s5.emit('room:join', { roomCode });
    expect((await rejected).message).toBe('Huone on täynnä');
  });

  it('vain host voi aloittaa, ja pelaajia tarvitaan vähintään kaksi', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const notHost = waitFor(sockets[1]!, 'error:message');
    sockets[1]!.emit('game:start', { roomCode, ...FAST });
    expect((await notHost).message).toBe('Vain host voi aloittaa pelin');

    const solo = await setupRoom([{ id: 3, name: 'Yksin' }]);
    const tooFew = waitFor(solo.sockets[0]!, 'error:message');
    solo.sockets[0]!.emit('game:start', { roomCode: solo.roomCode, ...FAST });
    expect((await tooFew).message).toBe('Tarvitaan vähintään 2 pelaajaa');
  });

  it('käynnissä olevaan peliin ei pääse uutena pelaajana', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    await startGame(roomCode, sockets);
    const late = await connectAs(url, 3, 'Myöhäinen');
    const rejected = waitFor(late, 'room:joinRejected');
    late.emit('room:join', { roomCode });
    expect((await rejected).message).toBe('Peli on jo käynnissä — odota että se päättyy');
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
    await startGame(roomCode, sockets);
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

describe('KPSL: kierrokset ja voittaja', () => {
  it('kivi voittaa sakset, peli päättyy ja tulos tallennetaan', async () => {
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

    // Kun kaikki ovat valinneet, ajastin lyhenee kolmeen sekuntiin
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

  it('Lisko–Spock: lisko voittaa Spockin', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    const round = await startGame(roomCode, sockets, { ...FAST, mode: 'extended' });
    expect(round.mode).toBe('extended');
    const reveal = waitFor(a, 'round:reveal');
    a.emit('pick:submit', { roomCode, symbol: 'spock' });
    b.emit('pick:submit', { roomCode, symbol: 'lizard' });
    expect((await reveal).winners).toEqual(['Matti']);
  });

  it('klassisessa pelissä Spock ei kelpaa valinnaksi', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    await startGame(roomCode, sockets);
    const ignored = expectNoEvent(sockets[1]!, 'pick:count', 500);
    sockets[0]!.emit('pick:submit', { roomCode, symbol: 'spock' });
    await ignored;
  });

  it('tasapeli uusii kierroksen', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);
    const retry = waitFor(a, 'round:retry');
    const restart = waitFor(a, 'round:start', d => d.roundNumber === 1);
    a.emit('pick:submit', { roomCode, symbol: 'paper' });
    b.emit('pick:submit', { roomCode, symbol: 'paper' });
    expect((await retry).reason).toBe('draw');
    await restart;
  });

  it('valitsematta jättänyt menettää sydämen ja kahden pelaajan kierros uusitaan', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);
    const missed = waitFor(a, 'round:missed');
    const retry = waitFor(a, 'round:retry');
    const restart = waitFor(a, 'round:start');
    a.emit('pick:submit', { roomCode, symbol: 'rock' });
    expect(await missed).toEqual({ names: ['Matti'], retry: true });
    expect((await retry).reason).toBe('missed-pick');
    const { hearts } = await restart;
    expect(hearts).toEqual([{ username: 'Ville', hearts: 3 }, { username: 'Matti', hearts: 2 }]);
  });

  it('jos kumpikaan ei valitse ja sydämet loppuvat, peli päättyy ilman voittajaa', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);
    // 3 sydäntä kummallakin: kolme uusittua kierrosta, neljännen jälkeen peli päättyy (4 × 5 s)
    const over = await waitFor(a, 'game:over', () => true, 35_000);
    expect(over).toMatchObject({ winner: null, reason: 'inactive' });
    expect(gameQueriesMock.finalizeGame).toHaveBeenCalledWith(expect.any(Number), 'classic', expect.any(Array), expect.any(Object), null);

    // Sivun päivitys loppuikkunassa: tila kertoo pelin päättyneen ilman voittajaa
    const state = waitFor(a, 'room:state');
    a.emit('room:join', { roomCode });
    expect(await state).toMatchObject({ gameOver: true, gameOverWinner: null, gameOverReason: 'inactive' });
  }, 45_000);

  it('botti pelaa itsestään', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // botti valitsee nopeasti kiven
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const [a] = sockets as [Socket];
    const added = waitFor(a, 'room:players', d => d.players.length === 2);
    a.emit('room:addBot', { roomCode });
    const bot = (await added).players[1];
    expect(bot).toMatchObject({ isBot: true, username: 'Robo-Kalle' });
    expect(bot.userId).toBeLessThan(0);

    await startGame(roomCode, sockets);
    const over = waitFor(a, 'game:over');
    a.emit('pick:submit', { roomCode, symbol: 'paper' });
    expect((await over).winner).toBe('Ville');
  });
});

describe('KPSL: tauko, paluu ja chat', () => {
  it('tauko pysäyttää kierroksen ja se alkaa alusta, kun kaikki ovat valmiita', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const [a, b] = sockets as [Socket, Socket];
    await startGame(roomCode, sockets);

    const pausedBy = waitFor(b, 'game:pausedBy');
    const check = waitFor(b, 'ready:check');
    a.emit('game:pauseToggle', { roomCode });
    expect((await pausedBy).username).toBe('Ville');
    expect((await check).reason).toBe('manual-pause');

    // Tauolla valintoja ei oteta vastaan, eikä kierros pääty
    await expectNoEvent(a, 'round:reveal', 300);

    const allReady = waitFor(a, 'ready:allReady');
    const resumed = waitFor(a, 'round:start');
    a.emit('ready:submit', { roomCode });
    b.emit('ready:submit', { roomCode });
    await allReady;
    expect((await resumed).roundNumber).toBe(1);
  });

  it('sivun päivitys kesken kierroksen palauttaa tilan ja oman valinnan', async () => {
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

  it('chat-viesti näkyy kaikille, ohjausmerkit siivotaan', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }, { id: 2, name: 'Matti' }]);
    const msg = waitFor(sockets[1]!, 'chat:message');
    sockets[0]!.emit('chat:send', { roomCode, text: '  moi\u202E   kaikki ' });
    expect(await msg).toMatchObject({ userId: 1, username: 'Ville', text: 'moi kaikki', emote: false });
  });

  it('huoneen ulkopuolinen ei voi lähettää chattiin', async () => {
    const { roomCode, sockets } = await setupRoom([{ id: 1, name: 'Ville' }]);
    const outsider = await connectAs(url, 9, 'Ulkopuolinen');
    const silent = expectNoEvent(sockets[0]!, 'chat:message', 400);
    outsider.emit('chat:send', { roomCode, text: 'hei' });
    await silent;
  });
});
