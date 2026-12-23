import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../../src/context/AuthContext';
import { currentToken } from '../../src/context/authStorage';

const api = vi.hoisted(() => ({ refreshToken: vi.fn(), endLogin: vi.fn(async () => {}) }));
vi.mock('../../src/api/auth', () => api);

const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, '');
const now = () => Math.floor(Date.now() / 1000);
// sid = the number of the login; a renewed token has the same one
const token = (sid: number, iat = now()) => `${encode({ alg: 'HS256' })}.${encode({ sid, iat })}.signature`;
const ville = { id: 1, username: 'Ville' }, aino = { id: 2, username: 'Aino' };
const inBrowser = () => ({ token: localStorage.getItem('token'), user: JSON.parse(localStorage.getItem('user') ?? 'null') });
const loginInAnotherTab = (login: { token: string; user: object }) => {
  localStorage.setItem('token', login.token);
  localStorage.setItem('user', JSON.stringify(login.user));
};
const openTab = () => renderHook(() => useAuth(), { wrapper: AuthProvider }).result;

describe('logins in several tabs and on several devices', () => {
  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); api.refreshToken.mockReset(); });

  it('logging out is remembered by the browser', () => {
    const tab = openTab();
    act(() => tab.current.setAuth(token(5), ville));
    expect(inBrowser().user).toEqual(ville);
    act(() => tab.current.signOut());
    expect(inBrowser()).toEqual({ token: null, user: null });
    expect(currentToken()).toBeNull();
  });

  it('also when another tab has renewed the same login', () => {
    const tab = openTab();
    act(() => tab.current.setAuth(token(5, now() - 100), ville));
    loginInAnotherTab({ token: token(5), user: ville });
    act(() => tab.current.signOut());
    expect(inBrowser().token).toBeNull();
  });

  it('a login that ends in this tab does not take away a newer one', () => {
    const tab = openTab();
    act(() => tab.current.setAuth(token(5), ville));
    // The password was changed in another tab
    const newer = { token: token(6), user: ville };
    loginInAnotherTab(newer);
    act(() => tab.current.logout());
    expect(tab.current.token).toBeNull();
    expect(inBrowser()).toEqual(newer);
  });

  it('a tab keeps its user when somebody else logs in in another tab', () => {
    loginInAnotherTab({ token: token(5), user: ville });
    const tab = openTab();
    loginInAnotherTab({ token: token(6), user: aino });
    expect(tab.current.user).toEqual(ville);
    expect(currentToken()).toBe(token(5));
  });

  it('renewing brings the name that was changed on another device', async () => {
    const renewed = token(5);
    api.refreshToken.mockResolvedValue({ token: renewed, username: 'Ville2' });
    loginInAnotherTab({ token: token(5, now() - 2 * 24 * 60 * 60), user: ville });
    let tab!: ReturnType<typeof openTab>;
    await act(async () => { tab = openTab(); });
    expect(tab.current).toMatchObject({ token: renewed, user: { id: 1, username: 'Ville2' } });
    expect(inBrowser()).toEqual({ token: renewed, user: { id: 1, username: 'Ville2' } });
  });

  it('renewing does not put this user in the place of a newer login', async () => {
    let answer!: (value: object) => void;
    api.refreshToken.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    loginInAnotherTab({ token: token(5, now() - 2 * 24 * 60 * 60), user: ville });
    const tab = openTab();
    const newer = { token: token(6), user: aino };
    loginInAnotherTab(newer);
    await act(async () => { answer({ token: token(5), username: 'Ville' }); });
    expect(tab.current.user).toEqual(ville);
    expect(currentToken()).toBe(token(5));
    expect(inBrowser()).toEqual(newer);
  });
});
