import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TableView from '../../src/components/shuffleboard/TableView';
import type { TableEvent, TableEventListener, TableRoomView } from '../../src/components/shuffleboard/types';
import type { Hud } from '../../src/table/hud';

// The table itself needs WebGL, which jsdom does not have: only what it was asked to do is here
const stage = vi.hoisted(() => ({ hud: null as unknown, calls: [] as string[] }));
vi.mock('../../src/table/stage', () => ({
  createStage: ({ area }: { area: HTMLElement }, hud: unknown) => {
    stage.hud = hud;
    area.prepend(document.createElement('canvas'));
    const names = ['begin', 'clear', 'meet', 'thrown', 'over', 'aimed', 'setSpin', 'letGo', 'dispose'];
    const calls = Object.fromEntries(names.map(name => [name, () => { stage.calls.push(name); }]));
    return { ...calls, setActive: (active: boolean) => { stage.calls.push(active ? 'runs' : 'rests'); } };
  },
}));

const player = (userId: number, username: string, connected = true) => ({ userId, username, connected });
const view = (change: object = {}): TableRoomView => ({
  room: { roomCode: 'ABCD', hostId: 1, solo: false, phase: 'playing', settings: { target: 15, level: 'fair' }, teams: [1, 2], players: [player(1, 'Ville'), player(2, 'Aino')], paused: null, ...change },
  table: { index: 0, round: 0, first: 1, team: 1, stones: [], score: [0, 0] } as never,
  turn: { index: 0, timeMs: 30_000, endsAt: performance.now() + 4_000 },
  over: null,
});
const actions = { thrown: vi.fn(), shown: vi.fn(), aimed: vi.fn(), finished: vi.fn(), failed: vi.fn(), pause: vi.fn() };
let tell: TableEventListener = () => {};
const subscribe = (listener: TableEventListener) => { tell = listener; return () => {}; };

async function open(now: TableRoomView, myId = 2) {
  const page = (v: TableRoomView) => <TableView view={v} myId={myId} playing={v.room.phase !== 'lobby'} connected subscribe={subscribe} actions={actions} tools={null} bubbles={{}} over={null} />;
  const drawn = render(page(now));
  await act(async () => { await vi.dynamicImportSettled(); });
  return { container: drawn.container, update: (v: TableRoomView) => drawn.rerender(page(v)) };
}
beforeEach(() => { vi.useFakeTimers(); stage.calls = []; vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); });

it('shows the own card first, and who has left', async () => {
  const { container } = await open(view({ players: [player(1, 'Ville', false), player(2, 'Aino')] }));
  const names = [...container.querySelectorAll('.score-name')].map(n => n.textContent);
  expect(names).toEqual(['You', 'Ville']);
  expect(container.querySelectorAll('.score-card.away')).toHaveLength(1);
});

it('tells the table what happens, and rests during a pause', async () => {
  const now = view();
  const { update } = await open(now);
  expect(stage.calls).toContain('runs');
  for (const type of ['started', 'thrown', 'aim', 'over', 'sync', 'lobby'] as const) tell({ type } as TableEvent, now);
  expect(stage.calls.slice(-7)).toEqual(['begin', 'thrown', 'aimed', 'over', 'begin', 'clear', 'meet']);
  update(view({ paused: { byName: 'Ville', ready: [], total: 2, goOnInMs: null } }));
  expect(stage.calls.at(-1)).toBe('rests');
});

it('lets the weight go when the time of the own turn is up', async () => {
  await open(view());
  act(() => { (stage.hud as Hud).set({ turn: 1, throwing: true }); });
  act(() => { vi.advanceTimersByTime(3_900); });
  expect(stage.calls).not.toContain('letGo');
  act(() => { vi.advanceTimersByTime(200); });
  expect(stage.calls).toContain('letGo');
});

it('has a slider for the spin only during the own turn', async () => {
  await open(view());
  const slider = screen.getByRole('slider');
  expect(slider).toHaveProperty('disabled', true);
  act(() => { (stage.hud as Hud).set({ throwing: true, spin: -2 }); });
  expect(slider).toHaveProperty('disabled', false);
  expect(slider.getAttribute('aria-valuetext')).toBe('Some spin, bends left');
  fireEvent.change(slider, { target: { value: '1' } });
  expect(stage.calls.at(-1)).toBe('setSpin');
});

it('tells when the graphics do not come back', async () => {
  const { container } = await open(view());
  container.querySelector('canvas')!.dispatchEvent(new Event('webglcontextlost'));
  vi.advanceTimersByTime(4_100);
  expect(actions.failed).toHaveBeenCalledOnce();
});
