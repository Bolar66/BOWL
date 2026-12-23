import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIT_MS } from '../../src/constants/reveal';
import { setMusic } from '../../src/constants/music';
import { crowdFx, sfx } from '../../src/constants/sound';
import { FINAL_REVEAL_MS, useKpslRoom } from '../../src/hooks/useKpslRoom';
import type { KpslSocket } from '../../src/hooks/useSocket';
import { FakeSocket } from './fakeSocket';

vi.mock('../../src/constants/sound', () => {
  const effects = () => new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) => (target[name] ??= vi.fn()),
  });
  return { sfx: effects(), crowdFx: effects() };
});
vi.mock('../../src/constants/music', () => ({ setMusic: vi.fn(), setMusicHazy: vi.fn() }));
vi.mock('../../src/constants/audioEngine', () => ({ duckMusic: vi.fn(), setMusicMuffled: vi.fn() }));

const player = (userId: number, username: string, isHost = false) =>
  ({ userId, username, isHost, isConnected: true, isBot: false });
const start = { roundNumber: 1, duration: 10, mode: 'classic', dnf: [], hearts: [] };
const reveal = (winners: string[], isDraw = false) => ({
  roundNumber: 1, winners, isDraw, wins: [], hearts: [],
  results: [{ username: 'Ville', symbol: 'rock', dnf: false }, { username: 'Aino', symbol: 'scissors', dnf: false }],
});

describe('useKpslRoom', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

  function setup() {
    const socket = new FakeSocket();
    const user = { id: 1, username: 'Ville' };
    const { result, unmount } = renderHook(() =>
      useKpslRoom({ socket: socket as unknown as KpslSocket, roomCode: 'ABCD', user }));
    socket.receive('room:players', { players: [player(1, 'Ville', true), player(2, 'Aino')] });
    return { socket, result, unmount };
  }

  it('joins the room at once and again when the connection comes back', () => {
    const { socket, result } = setup();
    expect(socket.sent).toEqual([{ event: 'room:join', payload: { roomCode: 'ABCD' } }]);
    socket.receive('connect');
    expect(socket.sent).toHaveLength(2);
    expect(result.current).toMatchObject({ isHost: true, amInRoom: true, hostName: 'Ville', inGame: false });
  });

  it('a pick is sent only once per round', () => {
    const { socket, result } = setup();
    socket.receive('round:start', start);
    act(() => result.current.pick('rock'));
    act(() => result.current.pick('paper'));
    expect(socket.sent.filter(m => m.event === 'pick:submit')).toEqual([
      { event: 'pick:submit', payload: { roomCode: 'ABCD', symbol: 'rock' } },
    ]);
    expect(result.current).toMatchObject({ hasPicked: true, pickedSymbol: 'rock' });
    socket.receive('round:start', { ...start, roundNumber: 2 });
    expect(result.current).toMatchObject({ hasPicked: false, pickedSymbol: null, roundNumber: 2 });
  });

  it('the counter follows the end time and stops during a pause', () => {
    const { socket, result } = setup();
    socket.receive('round:start', start);
    act(() => { vi.advanceTimersByTime(3100); });
    expect(result.current.countdown).toBe(7);
    socket.receive('game:pause', { paused: true, waitingFor: ['Aino'] });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current.countdown).toBe(7);
  });

  it('a player who comes back learns from the state whether the game waits for somebody', () => {
    const { socket, result } = setup();
    const state = {
      mode: 'classic', winsRequired: 3, roundNumber: 2, roundActive: true, duration: 10, remainingMs: 8000, remainingSeconds: 8, myPick: null, pickCount: null,
      reveal: null, wins: [], hearts: [], dnf: [], decider: [], ready: null, waitingFor: [], gameOverWinner: null, gameOver: false, gameOverReason: null, settings: null, matchWins: [], chat: [],
    };
    socket.receive('game:pause', { paused: true, waitingFor: ['Aino'] });
    // Aino came back while the own connection was broken
    socket.receive('room:state', state);
    expect(result.current).toMatchObject({ paused: false, waitingFor: [], countdown: 8 });
    socket.receive('room:state', { ...state, waitingFor: ['Aino'] });
    expect(result.current).toMatchObject({ paused: true, waitingFor: ['Aino'] });
  });

  it('a message that was held up on the way does not give more time, and it is shown without its sounds', () => {
    const { socket, result } = setup();
    // The clock of the server is 50 seconds ahead of this device
    const serverNow = () => performance.now() + 50_000;
    socket.onAsk = (_event, answer) => answer(null, serverNow());
    socket.receive('connect');
    act(() => { vi.advanceTimersByTime(10); });
    socket.receive('round:start', { ...start, at: serverNow() });
    expect(result.current.countdown).toBe(10);
    expect(sfx.roundStart).toHaveBeenCalledTimes(1);
    socket.receive('round:start', { ...start, roundNumber: 2, at: serverNow() - 4000 });
    expect(result.current).toMatchObject({ roundNumber: 2, countdown: 6 });
    socket.receive('round:reveal', { ...reveal(['Ville']), at: serverNow() - 4000 });
    act(() => { vi.advanceTimersByTime(HIT_MS); });
    expect(result.current).toMatchObject({ winners: ['Ville'], streaks: { Ville: 1 } });
    expect(sfx.roundStart).toHaveBeenCalledTimes(1);
    expect(sfx.win).not.toHaveBeenCalled();
  });

  it('a late tick of the counter does not bring the time back after the round has ended', () => {
    const { socket, result } = setup();
    socket.receive('round:start', { ...start, duration: 1 });
    // The result and the last tick arrive before React has had time to render in between
    act(() => {
      socket.receive('round:reveal', reveal(['Ville']));
      vi.advanceTimersByTime(100);
    });
    expect(result.current.countdown).toBeNull();
  });

  it('a winning streak grows with wins, survives a draw and breaks at a loss', () => {
    const { socket, result } = setup();
    const play = (winners: string[], isDraw = false) => {
      socket.receive('round:reveal', reveal(winners, isDraw));
      act(() => { vi.advanceTimersByTime(HIT_MS); });
    };
    play(['Ville']);
    play(['Ville']);
    expect(crowdFx.roundWin).toHaveBeenLastCalledWith(2);
    play([], true);
    expect(result.current.streaks).toEqual({ Ville: 2 });
    play(['Aino']);
    expect(result.current.streaks).toEqual({ Aino: 1 });
    expect(sfx.lose).toHaveBeenCalledOnce();
  });

  it('nothing gives the result away before the winning hand hits the table', () => {
    const { socket, result } = setup();
    socket.receive('round:reveal', reveal(['Ville']));
    act(() => { vi.advanceTimersByTime(HIT_MS - 50); });
    expect(sfx.win).not.toHaveBeenCalled();
    expect(result.current.streaks).toEqual({});
    act(() => { vi.advanceTimersByTime(50); });
    expect(sfx.win).toHaveBeenCalledOnce();
    expect(result.current.streaks).toEqual({ Ville: 1 });
  });

  it('shows the equal hands of a draw for a moment', () => {
    const { socket, result } = setup();
    const results = [{ username: 'Ville', symbol: 'rock', dnf: false }, { username: 'Aino', symbol: 'rock', dnf: false }];
    socket.receive('round:retry', { reason: 'draw', results });
    expect(result.current).toMatchObject({ drawNotice: true, drawHands: results });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current).toMatchObject({ drawNotice: false, drawHands: null });
  });

  it('knows who plays the coming deciding round and the current one', () => {
    const { socket, result } = setup();
    const both = ['Ville', 'Aino'];
    socket.receive('round:reveal', { ...reveal(both), decider: both });
    expect(result.current).toMatchObject({ decider: [], nextDecider: both });
    socket.receive('round:start', { ...start, roundNumber: 2, decider: both });
    expect(result.current).toMatchObject({ decider: both, nextDecider: [] });
    socket.receive('round:start', { ...start, roundNumber: 1, decider: [] });
    expect(result.current.decider).toEqual([]);
  });

  it('tells who did not pick in time', () => {
    const { socket, result } = setup();
    socket.receive('round:missed', { names: ['Ville'], retry: true });
    expect(result.current.retryMessage).toBe('You ran out of time: one heart lost, the round is played again');
    socket.receive('round:missed', { names: ['Aino', 'Ville'], retry: false });
    expect(result.current.retryMessage).toBe('You and Aino ran out of time: one heart lost, a hand was drawn');
  });

  it('who ran out of time is still told when the result comes at the same moment', () => {
    const { socket, result } = setup();
    const text = 'You ran out of time: one heart lost, a hand was drawn';
    socket.receive('round:start', start);
    socket.receive('round:missed', { names: ['Ville'], retry: false });
    socket.receive('round:reveal', reveal(['Aino']));
    expect(result.current.retryMessage).toBe(text);
    act(() => { vi.advanceTimersByTime(4000); });
    expect(result.current.retryMessage).toBe('');
    // A draw is told on the table as well
    socket.receive('round:start', { ...start, roundNumber: 2 });
    socket.receive('round:missed', { names: ['Ville'], retry: false });
    socket.receive('round:retry', { reason: 'draw' });
    expect(result.current).toMatchObject({ retryMessage: text, drawNotice: true });
    // The next result does not leave a text about the round before
    socket.receive('round:start', { ...start, roundNumber: 2 });
    socket.receive('round:reveal', reveal(['Aino']));
    expect(result.current.retryMessage).toBe('');
  });

  it('the game ends, and a rematch uses the same settings', () => {
    const { socket, result } = setup();
    socket.receive('round:start', start);
    expect(setMusic).toHaveBeenLastCalledWith('game');
    socket.receive('game:over', { winner: 'Ville', finalWins: [{ username: 'Ville', wins: 3 }], matchWins: [{ userId: 1, wins: 1 }] });
    expect(result.current).toMatchObject({ gameOver: true, gameOverWinner: 'Ville', standings: [{ username: 'Ville', wins: 3 }], matchWins: { 1: 1 } });
    expect(setMusic).toHaveBeenLastCalledWith('menu');
    act(() => result.current.replay());
    expect(socket.sent.at(-1)).toEqual({ event: 'game:replay', payload: { roomCode: 'ABCD', autoStart: true, mode: 'classic', winsRequired: 3 } });
    socket.receive('game:reset', { mode: 'classic', winsRequired: 3 });
    expect(result.current.inGame).toBe(false);
  });

  it('shows the deciding round before the result of the game', () => {
    const { socket, result } = setup();
    const over = { winner: 'Ville', finalWins: [], matchWins: [] };
    socket.receive('round:reveal', reveal(['Ville']));
    socket.receive('game:over', over);
    expect(result.current.gameOver).toBe(false);
    act(() => { vi.advanceTimersByTime(FINAL_REVEAL_MS); });
    expect(result.current.gameOver).toBe(true);
    // When the others leave, there is nothing to wait for
    socket.receive('ready:check', { reason: 'game-start', readyNames: [], total: 2, mode: 'classic', winsRequired: 3 });
    socket.receive('game:over', { ...over, reason: 'forfeit' });
    expect(result.current.gameOver).toBe(true);
  });

  it('a draw is announced in the middle of the table, and the message stays while the others pick', () => {
    const { socket, result } = setup();
    socket.receive('round:retry', { reason: 'draw' });
    socket.receive('round:start', start);
    socket.receive('pick:count', { picked: 1, total: 2, pickedNames: ['Aino'] });
    expect(result.current).toMatchObject({ drawNotice: true, retryMessage: 'A draw. Try again!' });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current.drawNotice).toBe(false);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(result.current.retryMessage).toBe('');
  });

  it('removes all listeners when the page is left', () => {
    const { socket, unmount } = setup();
    unmount();
    expect(socket.listenerCount()).toBe(0);
  });
});
