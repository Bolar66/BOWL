import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError } from '../../src/api/request';
import { forgetTold, reportError, reportFault, watchFaults } from '../../src/monitoring/faults';

const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 204 }));
const sent = () => post.mock.calls.map(([, init]) => JSON.parse(init.body as string) as Record<string, string>);

beforeEach(() => { forgetTold(); post.mockClear(); vi.stubGlobal('fetch', post); window.history.replaceState(null, '', '/room/ABCD'); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('telling about faults', () => {
  it('sends the error, its place, the page and the release, and nothing about the player', () => {
    reportError(new TypeError('x is not a function'));
    expect(post).toHaveBeenCalledWith('/api/faults', expect.objectContaining({ method: 'POST', keepalive: true }));
    expect(Object.keys(sent()[0]!).sort()).toEqual(['kind', 'message', 'page', 'stack', 'version']);
    expect(sent()[0]).toMatchObject({ kind: 'error', message: 'TypeError: x is not a function', page: '/room/ABCD', version: 'test' });
    expect(sent()[0]!.stack).toContain('faults.test.ts');
  });

  it('tells about the same fault once, and about five faults at most', () => {
    for (let i = 0; i < 3; i++) reportError(new Error('again'));
    expect(post).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 20; i++) reportError(new Error(`fault ${i}`));
    expect(post).toHaveBeenCalledTimes(5);
  });

  it('is silent about an expired login, a lost connection and browser extensions', () => {
    reportError(new AuthError('Your login has expired. Please log in again.'));
    reportError(new TypeError('Failed to fetch'));
    reportError(new TypeError('Load failed'));
    const foreign = new Error('not ours');
    foreign.stack = 'Error: not ours\n at x (chrome-extension://abc/content.js:1:1)';
    reportError(foreign);
    expect(post).not.toHaveBeenCalled();
  });

  it('listens to errors that nobody caught', () => {
    watchFaults();
    window.dispatchEvent(new ErrorEvent('error', { error: new Error('uncaught') }));
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'only a text' }));
    expect(sent().map(r => r.message)).toEqual(['uncaught', 'only a text']);
  });

  it('a failed report is not a new fault', async () => {
    post.mockRejectedValueOnce(new TypeError('no connection'));
    expect(() => reportFault('behind')).not.toThrow();
    await Promise.resolve();
    expect(post).toHaveBeenCalledTimes(1);
  });
});
