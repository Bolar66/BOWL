import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowAccountMail, clearMailLimits, MAIL_PAUSE_MS, MAILS_PER_DAY, MAILS_PER_DAY_IN_ALL } from '../../src/auth/mailLimit';
import { securityEvent } from '../../src/security/events';

vi.mock('../../src/security/events', () => ({ securityEvent: vi.fn() }));

const nextMinute = () => vi.advanceTimersByTime(MAIL_PAUSE_MS);
const useUpTheDay = (userId: number) => { for (let i = 0; i < MAILS_PER_DAY; i++) { expect(allowAccountMail('reset', userId)).toBe(true); nextMinute(); } };

beforeEach(() => { vi.useFakeTimers(); clearMailLimits(); vi.mocked(securityEvent).mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('messages to an account', () => {
  it('one a minute, whatever comes at the same time', () => {
    expect(Array.from({ length: 8 }, () => allowAccountMail('reset', 1)).filter(Boolean)).toHaveLength(1);
    // Another kind of message and another account have their own limits
    expect(allowAccountMail('verify', 1)).toBe(true);
    expect(allowAccountMail('reset', 2)).toBe(true);
    nextMinute();
    expect(allowAccountMail('reset', 1)).toBe(true);
  });

  it('only a few a day, and the limit is in the security log', () => {
    useUpTheDay(1);
    expect(allowAccountMail('reset', 1)).toBe(false);
    expect(allowAccountMail('reset', 1)).toBe(false);
    expect(securityEvent).toHaveBeenCalledTimes(1);
    expect(securityEvent).toHaveBeenCalledWith('rate_limited', { userId: 1, details: { limit: 'account-mail' } });
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(allowAccountMail('reset', 1)).toBe(true);
  });

  it('all accounts together leave messages for the alerts', () => {
    for (let userId = 1; userId <= MAILS_PER_DAY_IN_ALL; userId++) expect(allowAccountMail('verify', userId)).toBe(true);
    expect(allowAccountMail('verify', 9_999)).toBe(false);
    expect(securityEvent).toHaveBeenCalledWith('rate_limited', { userId: 9_999, details: { limit: 'all-mail' } });
  });
});
