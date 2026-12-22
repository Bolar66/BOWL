import { describe, expect, it, vi } from 'vitest';
import { cleanFault } from '../../src/monitoring/clientFaults';
import { formatFaults } from '../../src/usage/report';
import type { FaultReport } from '../../../shared/faults';

vi.mock('../../src/db/pool', () => ({ pool: { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) } }));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const report = (change: Partial<FaultReport>): FaultReport => ({ kind: 'error', message: 'x is not a function', stack: '', page: '/', version: 'abc1234', ...change });
const clean = (change: Partial<FaultReport>) => cleanFault(report(change), IPHONE);

describe('cleaning a fault report', () => {
  it.each([
    [`Unexpected token 'V', "Ville Kantonen" is not valid JSON`, 'Unexpected token <value>, <value> is not valid JSON'],
    ['Failed to load https://example.com/players/42?name=Ville', 'Failed to load <address>'],
    ['No player ville@example.com', 'No player <address>'],
    ['Room 123456 is gone', 'Room <number> is gone'],
    ['Broken quote "Ville', 'Broken quote <value>'],
    ['  two\nlines\u0000 ', 'two lines'],
    ['', 'No message'],
  ])('%s', (message, expected) => {
    expect(clean({ message }).message).toBe(expected);
  });

  it('keeps only the files and the positions of the stack', () => {
    const stack = `TypeError: Ville
      at secretName (https://bowl.example/assets/TriviaRoom-B-dMHqBw.js:12:3456)
      at https://bowl.example/assets/index-D8MEWAJ9.js?t=17:1:20
      global code@https://bowl.example/players/42`;
    expect(clean({ stack }).places).toBe('TriviaRoom-B-dMHqBw.js:12:3456 index-D8MEWAJ9.js:1:20');
  });

  it.each([
    ['/room/ABCD', '/room/*'], ['/players/42', '/players/*'], ['/verify-email?token=abcdef', '/verify-email'], ['/flag-quiz/A2B3#x', '/flag-quiz/*'], ['/', '/'],
  ])('page %s → %s', (page, expected) => {
    expect(clean({ page }).page).toBe(expected);
  });

  it('tells only the rough kind of the device', () => {
    expect(clean({}).device).toBe('iOS Safari');
    expect(cleanFault(report({}), 'curl/8').device).toBe('other other');
  });

  it('does not take the texts of the other kinds from the browser', () => {
    expect(clean({ kind: 'behind', message: 'Ville', stack: 'a.js:1:2' })).toMatchObject({ message: 'The show was over 2 seconds behind the others', places: '' });
  });

  it('does not take a version that is something else', () => {
    expect(clean({ version: 'Ville K' }).version).toBe('unknown');
  });
});

describe('a report made to keep the server busy', () => {
  const fill = (text: string, length: number) => text.repeat(length).slice(0, length);

  it.each([['a', 'a.js?'], ['"', ':'], ['a@', 'a.js:1:'], ['a://', '.'], ['1', '(@ '], [' ', 'a:1:1 ']])('%j and %j', (message, stack) => {
    const start = performance.now();
    clean({ message: fill(message, 2_000), stack: fill(stack, 10_000), page: fill('/a', 500) });
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe('the faults in the report', () => {
  it('shows how often and where', () => {
    const rows = [{ kind: 'error', message: 'x is not a function', places: 'a.js:1:2', page: '/room/*', device: 'iOS Safari', version: 'abc1234', count: 3, last_seen: '2026-12-22' }];
    expect(formatFaults(rows)).toContain('3x  x is not a function');
    expect(formatFaults(rows)).toContain('/room/*, iOS Safari, release abc1234, last 2026-12-22, a.js:1:2');
    expect(formatFaults([])).toBe('Faults in browsers: none');
  });
});
