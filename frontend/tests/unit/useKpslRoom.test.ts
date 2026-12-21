import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setMusic } from '../../src/constants/music';
import { crowdFx, sfx } from '../../src/constants/sound';
import { useKpslRoom } from '../../src/hooks/useKpslRoom';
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
  ({ socketId: `s${userId}`, userId, username, isHost, isConnected: true, isBot: false });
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
    const onAuthRejected = vi.fn();
    const user = { id: 1, username: 'Ville' };
    const { result, unmount } = renderHook(() =>
      useKpslRoom({ socket: socket as unknown as KpslSocket, roomCode: 'ABCD', user, onAuthRejected }));
    socket.receive('room:players', { players: [player(1, 'Ville', true), player(2, 'Aino')] });
    return { socket, result, unmount, onAuthRejected };
  }

  it('liittyy huoneeseen heti ja uudelleen yhteyden palatessa', () => {
    const { socket, result } = setup();
    expect(socket.sent).toEqual([{ event: 'room:join', payload: { roomCode: 'ABCD' } }]);
    socket.receive('connect');
    expect(socket.sent).toHaveLength(2);
    expect(result.current).toMatchObject({ isHost: true, amInRoom: true, hostName: 'Ville', inGame: false });
  });

  it('valinta lähetetään vain kerran kierroksessa', () => {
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

  it('laskuri kulkee loppuhetken mukaan ja pysähtyy tauolla', () => {
    const { socket, result } = setup();
    socket.receive('round:start', start);
    act(() => { vi.advanceTimersByTime(3100); });
    expect(result.current.countdown).toBe(7);
    socket.receive('game:pause', { paused: true, waitingFor: ['Aino'] });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(result.current.countdown).toBe(7);
  });

  it('voittoputki kasvaa voitoista, säilyy tasapelissä ja katkeaa häviöön', () => {
    const { socket, result } = setup();
    socket.receive('round:reveal', reveal(['Ville']));
    socket.receive('round:reveal', reveal(['Ville']));
    act(() => { vi.advanceTimersByTime(550); });
    expect(crowdFx.roundWin).toHaveBeenLastCalledWith(2);
    socket.receive('round:reveal', reveal([], true));
    expect(result.current.streaks).toEqual({ Ville: 2 });
    socket.receive('round:reveal', reveal(['Aino']));
    expect(result.current.streaks).toEqual({ Aino: 1 });
    act(() => { vi.advanceTimersByTime(550); });
    expect(sfx.lose).toHaveBeenCalledOnce();
  });

  it('kertoo, kuka ei ehtinyt valita', () => {
    const { socket, result } = setup();
    socket.receive('round:missed', { names: ['Ville'], retry: true });
    expect(result.current.retryMessage).toBe('Et ehtinyt valita — −1 ❤, kierros uusitaan');
    socket.receive('round:missed', { names: ['Aino', 'Ville'], retry: false });
    expect(result.current.retryMessage).toBe('Sinä ja Aino ei ehtinyt valita — −1 ❤, käsi arvottiin');
  });

  it('peli päättyy, ja uusinta käyttää samoja asetuksia', () => {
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

  it('kirjautuminen ulos vain virheellisestä tunnisteesta, ei verkkovirheestä', () => {
    const { socket, onAuthRejected } = setup();
    socket.receive('connect_error', new Error('websocket error'));
    expect(onAuthRejected).not.toHaveBeenCalled();
    socket.receive('connect_error', new Error('Virheellinen token'));
    expect(onAuthRejected).toHaveBeenCalledOnce();
  });

  it('poistaa kaikki kuuntelijat sivulta poistuttaessa', () => {
    const { socket, unmount } = setup();
    unmount();
    expect(socket.listenerCount()).toBe(0);
  });
});
