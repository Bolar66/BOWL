import { describe, expect, it, vi } from 'vitest';
import { formatUsageReport, parseDays, type UsageRow } from '../../src/usage/report';
import { logger } from '../../src/utils/logger';
import { countUsage } from '../../src/usage/counters';
import { pool } from '../../src/db/pool';

vi.mock('../../src/db/pool', () => ({ pool: { query: vi.fn(async () => ({ rows: [], rowCount: 1 })) } }));

const rows: UsageRow[] = [
  { day: '2026-12-20', metric: 'kpsl_started_friends', count: 3 },
  { day: '2026-12-20', metric: 'kpsl_finished_friends', count: 2 },
  { day: '2026-12-21', metric: 'kpsl_started_friends', count: 1 },
  { day: '2026-12-21', metric: 'kpsl_finished_friends', count: 1 },
  { day: '2026-12-21', metric: 'flags_started_solo', count: 4 },
  { day: '2026-12-21', metric: 'account_guest', count: 5 },
];

// Collapses the column padding, so the test does not depend on it
const lines = (report: string) => report.split('\n').map(l => l.trim().replace(/\s+/g, ' '));

describe('usage report', () => {
  it('sums the days and shows how many games were played to the end', () => {
    const report = lines(formatUsageReport(rows, 30));
    expect(report).toContain('with friends 4 3 75 %');
    expect(report).toContain('solo 4 0 0 %');
    expect(report).toContain('against bots 0 0 -');
    expect(report).toContain('New accounts: 5 guests, 0 registered');
  });

  it('lists started games per day in order, without accounts', () => {
    const report = lines(formatUsageReport([...rows].reverse(), 30));
    expect(report.slice(report.indexOf('Games started per day') + 1)).toEqual(['2026-12-20 3 ###', '2026-12-21 5 #####']);
  });

  it('works before anything has been counted', () => {
    expect(formatUsageReport([], 7)).not.toContain('Games started per day');
  });

  it.each([['7', 7], [undefined, 30], ['0', 30], ['1.5', 30], ['1; DROP TABLE users', 30], ['99999', 30]])('days %s -> %i', (arg, days) => {
    expect(parseDays(arg)).toBe(days);
  });
});

describe('countUsage', () => {
  it('only logs a database error, so a failed count cannot break a game', async () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
    vi.mocked(pool.query).mockImplementationOnce(async () => { throw new Error('connection lost'); });
    expect(() => countUsage('kpsl_started_bots')).not.toThrow();
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce());
  });
});
