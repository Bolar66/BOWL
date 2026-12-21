import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import type { Question } from '../../src/games/flags/quiz';
import { countryByCode } from '../../src/games/flags/quiz';
import { closeAllSockets, connectAs, sleep, startServer, waitFor } from './helpers';
import { countedUsage, generatedQuestions, poolMock } from './mocks';

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));
// Arvonta toimii oikeasti; testi vain näkee, mitkä kysymykset arvottiin
vi.mock('../../src/games/flags/quiz', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/games/flags/quiz')>();
  const { generatedQuestions } = await import('./mocks');
  return {
    ...actual,
    generateQuestions: (...args: Parameters<typeof actual.generateQuestions>) => {
      const qs = actual.generateQuestions(...args);
      generatedQuestions.push(qs);
      return qs;
    },
  };
});

let url: string;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ url, close } = await startServer());
});
afterEach(() => closeAllSockets());
afterAll(async () => close());

const NS = '/flags';

function correctValue(q: Question): unknown {
  if (q.kind === 'choice' || q.kind === 'flagChoice') return q.options!.indexOf(q.code);
  if (q.kind === 'trueFalse') return q.claim === q.code;
  return countryByCode(q.code).fi;
}
function wrongValue(q: Question): unknown {
  if (q.kind === 'choice' || q.kind === 'flagChoice') return q.options!.findIndex(c => c !== q.code);
  if (q.kind === 'trueFalse') return q.claim !== q.code;
  return 'Ei mikään maa';
}

async function createRoom(host: Socket, options: Record<string, unknown>): Promise<string> {
  const { roomCode } = await host.emitWithAck('fq:create', options);
  const state = waitFor(host, 'fq:state');
  host.emit('fq:join', { roomCode });
  await state;
  return roomCode;
}

async function join(socket: Socket, roomCode: string) {
  const state = waitFor(socket, 'fq:state');
  socket.emit('fq:join', { roomCode });
  return state;
}

describe('Lippuvisa: huoneet', () => {
  it('yksinpeliin ei pääse toinen pelaaja', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { solo: true, level: 'tourist' });
    const other = await connectAs(url, 2, 'Matti', NS);
    const rejected = waitFor(other, 'fq:joinRejected');
    other.emit('fq:join', { roomCode });
    expect((await rejected).message).toBe('Tämä on toisen pelaajan yksinpeli');
  });

  it('tuntematon huone hylätään', async () => {
    const s = await connectAs(url, 1, 'Ville', NS);
    const rejected = waitFor(s, 'fq:joinRejected');
    s.emit('fq:join', { roomCode: 'QQQQ' });
    expect((await rejected).message).toMatch(/^Huonetta ei löytynyt/);
  });

  it('vain host voi muuttaa asetuksia, ja kelvottomat arvot hylätään', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { level: 'backpacker' });
    const guest = await connectAs(url, 2, 'Matti', NS);
    await join(guest, roomCode);

    const updated = waitFor(guest, 'fq:room', d => d.settings.count === 15);
    host.emit('fq:settings', { settings: { count: 15, hints: 99, choiceSeconds: 5 } });
    const { settings } = await updated;
    expect(settings).toMatchObject({ level: 'backpacker', count: 15, hints: 3, choiceSeconds: 5 });

    guest.emit('fq:settings', { settings: { count: 20 } });
    await sleep(300);
    const state = await join(guest, roomCode);
    expect(state.settings.count).toBe(15);
  });
});

describe('Lippuvisa: pelin kulku', () => {
  it('harjoitus: oikeat vastaukset pisteytetään, eikä tulosta tallenneta', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    await createRoom(host, { level: 'tourist', practice: ['fi', 'se', 'xx'] });
    const before = generatedQuestions.length;
    poolMock.query.mockClear();

    const starting = waitFor(host, 'fq:starting');
    host.emit('fq:start', {});
    await starting;
    const questions = generatedQuestions[before]!;
    expect(questions.map(q => q.code).sort()).toEqual(['fi', 'se']); // tuntematon koodi suodatettiin pois

    let total = 0;
    for (let i = 0; i < questions.length; i++) {
      const q = await waitFor(host, 'fq:question', d => d.index === i);
      expect(q.total).toBe(2);
      // Kuvan osoite ei paljasta maata
      if (q.image) expect(q.image).not.toContain(questions[i]!.code);
      const reveal = waitFor(host, 'fq:reveal', d => d.index === i);
      host.emit('fq:answer', { index: i, value: correctValue(questions[i]!) });
      const r = await reveal;
      expect(r.code).toBe(questions[i]!.code);
      const mine = r.results.find((x: any) => x.userId === 1);
      expect(mine.correctness).toBe('full');
      expect(mine.points).toBeGreaterThanOrEqual(100);
      total += mine.points;
    }
    const over = await waitFor(host, 'fq:over');
    expect(over.practice).toBe(true);
    expect(over.standings[0]).toMatchObject({ userId: 1, score: total, correct: 2 });
    await sleep(50);
    expect(poolMock.query.mock.calls.some(([sql]) => /INSERT INTO flag_games/.test(sql))).toBe(false);
    // Anonymous totals still show that a practice round was played
    expect(countedUsage()).toEqual(['flags_started_practice', 'flags_finished_practice']);
  });

  it('moninpeli: vastaukset, 50/50-vinkki, tauko ja jatko', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    const roomCode = await createRoom(host, { level: 'tourist' });
    const guest = await connectAs(url, 2, 'Matti', NS);
    await join(guest, roomCode);
    const before = generatedQuestions.length;

    // Ei-host ei voi aloittaa
    guest.emit('fq:start', {});
    await sleep(200);
    expect(generatedQuestions.length).toBe(before);

    host.emit('fq:start', { settings: { hints: 3, count: 10 } });
    const q0 = await waitFor(guest, 'fq:question', d => d.index === 0);
    const questions = generatedQuestions[before]!;
    expect(questions).toHaveLength(10);
    const first = questions[0]!;
    expect(q0.kind).toBe('choice'); // Turistitasolla pelkkää monivalintaa

    // 50/50 poistaa kaksi väärää vaihtoehtoa vain pyytäjältä
    const hint = waitFor(host, 'fq:hint');
    host.emit('fq:hint', { index: 0, type: 'fifty' });
    const { removed, hintsLeft } = await hint;
    expect(hintsLeft).toBe(2);
    expect(removed).toHaveLength(2);
    expect(removed).not.toContain(first.options!.indexOf(first.code));

    // Toisen pelaajan vastauksen hetki näkyy muille, oikeellisuus vasta paljastuksessa
    const answered = waitFor(guest, 'fq:answered', d => d.userId === 1);
    host.emit('fq:answer', { index: 0, value: correctValue(first) });
    const mark = await answered;
    expect(mark.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(mark).not.toHaveProperty('correctness');

    const reveal = waitFor(host, 'fq:reveal', d => d.index === 0);
    guest.emit('fq:answer', { index: 0, value: wrongValue(first) });
    const r = await reveal;
    const byUser = Object.fromEntries(r.results.map((x: any) => [x.userId, x]));
    expect(byUser[1].correctness).toBe('full');
    expect(byUser[2]).toMatchObject({ correctness: 'wrong', points: 0 });
    expect(r.correctOption).toBe(first.options!.indexOf(first.code));

    // Tauko seuraavan kysymyksen aikana; jatkuu kun molemmat ovat valmiita
    await waitFor(host, 'fq:question', d => d.index === 1);
    const paused = waitFor(guest, 'fq:room', d => d.paused !== null);
    guest.emit('fq:pause', {});
    expect((await paused).paused).toMatchObject({ byName: 'Matti', ready: [], total: 2 });

    // Tauolla vastausta ei hyväksytä
    host.emit('fq:answer', { index: 1, value: correctValue(questions[1]!) });
    await sleep(200);

    const resumed = waitFor(host, 'fq:resumed');
    host.emit('fq:ready', {});
    guest.emit('fq:ready', {});
    const { question } = await resumed;
    expect(question.index).toBe(1);
    expect(question.remainingMs).toBeGreaterThan(question.timeMs - 3_000);

    const state = await join(host, roomCode);
    expect(state.myAnswered).toBe(false);
  });

  it('lippukuvat haetaan tunnisteella, tuntematon tunniste antaa 404', async () => {
    const host = await connectAs(url, 1, 'Ville', NS);
    await createRoom(host, { level: 'tourist', practice: ['fi'] });
    host.emit('fq:start', {});
    const q = await waitFor(host, 'fq:question');
    const image = q.image ?? q.options[0].image;
    const ok = await fetch(`${url}${image}`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('image/svg+xml');
    expect((await fetch(`${url}/api/flags/img/abcdef`)).status).toBe(404);
  });
});
