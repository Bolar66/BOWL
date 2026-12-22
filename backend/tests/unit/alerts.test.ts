import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTrouble, countTrouble } from '../../src/monitoring/alerts';
import { logger, watchErrors } from '../../src/utils/logger';
import { pool } from '../../src/db/pool';

const mailer = vi.hoisted(() => ({ sendMail: vi.fn(async (_to: string, _subject: string, _text: string) => {}), mailAvailable: vi.fn(() => true) }));
vi.mock('../../src/utils/mailer', () => mailer);

// The database remembers which subjects have had a message
const told = new Set<string>();
vi.mock('../../src/db/pool', () => ({
  pool: {
    query: vi.fn(async (sql: string, params: unknown[]) => {
      if (sql.startsWith('DELETE')) { told.clear(); return { rows: [] }; }
      const subject = params[0] as string;
      if (told.has(subject)) return { rows: [] };
      told.add(subject);
      return { rows: [{ id: 1 }] };
    }),
  },
}));

const times = (n: number, kind: Parameters<typeof countTrouble>[0]) => { for (let i = 0; i < n; i++) countTrouble(kind); };
const settled = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  clearTrouble();
  told.clear();
  mailer.sendMail.mockClear();
  mailer.mailAvailable.mockReturnValue(true);
  vi.stubEnv('ALERT_EMAIL', 'maintainer@example.com');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('alerts', () => {
  it('normal play causes none', async () => {
    times(29, 'login_failed');
    times(2, 'login_locked');
    times(1_000, 'email_verified');
    await settled();
    expect(mailer.sendMail).not.toHaveBeenCalled();
  });

  it('one message is sent when a limit is reached, with the numbers of the subject', async () => {
    times(2, 'login_locked');
    times(4, 'server_error');
    times(500, 'login_failed');
    await settled();
    expect(mailer.sendMail).toHaveBeenCalledTimes(1);
    const [to, subject, text] = mailer.sendMail.mock.calls[0]!;
    expect([to, subject]).toEqual(['maintainer@example.com', 'BOWL: unusual activity']);
    expect(text).toContain('- 30 failed logins');
    expect(text).toContain('- 2 accounts locked');
    expect(text).not.toContain('server');
  });

  it('the count starts again after 15 minutes', async () => {
    times(20, 'login_failed');
    vi.advanceTimersByTime(15 * 60 * 1000);
    times(20, 'login_failed');
    await settled();
    expect(mailer.sendMail).not.toHaveBeenCalled();
  });

  it('a long attack does not become a flood, and does not hide errors in the app', async () => {
    for (let i = 0; i < 10; i++) {
      times(100, 'login_failed');
      times(100, 'rate_limited');
      await settled();
      vi.advanceTimersByTime(15 * 60 * 1000);
    }
    expect(mailer.sendMail).toHaveBeenCalledTimes(1);
    times(5, 'browser_error');
    await settled();
    expect(mailer.sendMail.mock.calls.map(([, subject]) => subject)).toEqual(['BOWL: unusual activity', 'BOWL: errors in the app']);
  });

  it('a message that could not be sent is tried again the next time', async () => {
    mailer.sendMail.mockRejectedValueOnce(new Error('no connection'));
    times(30, 'login_failed');
    await settled();
    vi.advanceTimersByTime(15 * 60 * 1000);
    times(30, 'login_failed');
    await settled();
    expect(mailer.sendMail).toHaveBeenCalledTimes(2);
  });

  it('without e-mail the alert is only in the log, and no time is used up', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    mailer.mailAvailable.mockReturnValue(false);
    vi.mocked(pool.query).mockClear();
    times(30, 'login_failed');
    await settled();
    expect(warn).toHaveBeenCalledWith(expect.objectContaining({ alert: 'security' }), 'alert');
    expect(pool.query).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('every error in the log is counted, warnings are not', () => {
    const listener = vi.fn();
    watchErrors(listener);
    logger.level = 'error';
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    logger.child({}).error('broken');
    logger.warn('only a warning');
    write.mockRestore();
    logger.level = 'silent';
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
