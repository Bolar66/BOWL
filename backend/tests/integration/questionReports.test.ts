import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { QUESTIONS } from '../../src/games/trivia/questions';
import { sendReports, sendWaitingReports } from '../../src/games/trivia/reports';
import { TEN_QUESTIONS } from '../../src/games/trivia/ten/questions';
import { startServer, tokenFor } from './helpers';
import { defaultQuery, poolMock } from './mocks';

// "Something wrong?" beside a question of the trivia show

vi.mock('../../src/db/gameQueries', async () => (await import('./mocks')).gameQueriesMock);
vi.mock('../../src/db/pool', async () => ({ pool: (await import('./mocks')).poolMock }));
const mailer = vi.hoisted(() => ({ sendMail: vi.fn(async (_to: string, _subject: string, _text: string) => {}), mailAvailable: () => true, checkMail: async () => {} }));
vi.mock('../../src/utils/mailer', () => mailer);

const [first, second] = QUESTIONS.food;
let url: string;
let close: () => Promise<void>;
// The reports in "the database"
const saved = new Map<string, string>();

beforeAll(async () => { ({ url, close } = await startServer()); process.env.FEEDBACK_EMAIL = 'maintainer@example.com'; });
afterAll(async () => { await close(); delete process.env.FEEDBACK_EMAIL; });
beforeEach(() => {
  saved.clear();
  mailer.sendMail.mockClear();
  poolMock.query.mockReset().mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (/^UPDATE feedback/.test(sql)) {
      const key = `${params[0]} ${params[1]}`;
      if (!saved.has(key)) return { rows: [], rowCount: 0 };
      saved.set(key, params[2] as string);
      return { rows: [], rowCount: 1 };
    }
    if (/INSERT INTO feedback/.test(sql)) { saved.set(`${params[0]} ${params[2]}`, params[1] as string); return { rows: [], rowCount: 1 }; }
    return defaultQuery(sql, params);
  });
});

const report = (body: unknown, token: string | null = tokenFor(7, 'Ville')) => fetch(`${url}/api/feedback/question`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body),
});

it('a question is reported once for each player, and the reason replaces the first report', async () => {
  expect((await report({ question: first!.id })).status).toBe(200);
  expect([...saved.values()]).toEqual([`Something is wrong: “${first!.text}” (${first!.id})`]);
  expect((await report({ question: first!.id, reason: 'answer' })).status).toBe(200);
  expect([...saved]).toEqual([[`7 ${first!.id}`, `Wrong answer: “${first!.text}” (${first!.id})`]]);
  sendReports(7);
});

it('the reports of one player come in one e-mail', async () => {
  await report({ question: first!.id, reason: 'typo' });
  await report({ question: second!.id });
  expect(mailer.sendMail).not.toHaveBeenCalled();
  sendReports(7);
  sendReports(7);
  expect(mailer.sendMail).toHaveBeenCalledOnce();
  const [to, subject, text] = mailer.sendMail.mock.calls[0]!;
  expect([to, subject]).toEqual(['maintainer@example.com', 'BOWL feedback: 2 questions reported (Ville)']);
  expect(text).toContain(first!.sources[0]);
  expect(text).toContain(second!.text);
});

it('a server that stops sends the reports that still wait, and one e-mail that fails does not stop the others', async () => {
  await report({ question: first!.id, reason: 'typo' });
  await report({ question: second!.id }, tokenFor(8, 'Matti'));
  mailer.sendMail.mockRejectedValueOnce(new Error('the e-mail service does not answer'));
  await sendWaitingReports();
  expect(mailer.sendMail.mock.calls.map(([, subject]) => subject)).toEqual(['BOWL feedback: a question reported (Ville)', 'BOWL feedback: a question reported (Matti)']);
  // Nothing is sent twice
  await sendWaitingReports();
  expect(mailer.sendMail).toHaveBeenCalledTimes(2);
});

it('a question of Ten Bowls can be reported, too', async () => {
  const { id, text } = TEN_QUESTIONS[0]!;
  expect((await report({ question: id, reason: 'answer' })).status).toBe(200);
  expect([...saved.values()]).toEqual([`Wrong answer: “${text}” (${id})`]);
});

it('only a real question can be reported, with a known reason, and only by a player', async () => {
  for (const body of [{}, { question: 'food/not-here' }, { question: 5 }, { question: first!.id, reason: 'constructor' }, { question: first!.id, reason: 5 }]) {
    expect((await report(body)).status, JSON.stringify(body)).toBe(400);
  }
  expect((await report({ question: first!.id }, null)).status).toBe(401);
  expect(saved.size).toBe(0);
});
