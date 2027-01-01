import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import GameTable, { type TablePlayer } from '../../src/components/GameTable';
import type { Bust } from '../../src/puppet/busts';

// The puppets need WebGL, which jsdom does not have: only what they were asked to do is here
const made = vi.hoisted(() => ({ shown: [] as unknown[][], lost: () => {}, fails: false, disposed: 0 }));
vi.mock('../../src/puppet/busts', () => ({
  createBusts: (drawn: () => void, lost: () => void) => {
    if (made.fails) throw new Error('no graphics card');
    made.lost = lost;
    return { show: (busts: unknown[]) => { made.shown.push(busts); drawn(); }, dispose: () => { made.disposed++; } };
  },
}));
class Observer {
  constructor(private tell: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
  observe() { this.tell([{ contentRect: { width: 358, height: 560 } }]); }
  disconnect() {}
}
beforeEach(() => {
  Object.assign(made, { shown: [], fails: false, disposed: 0 });
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('WebGL2RenderingContext', class {});
});
afterEach(() => { vi.unstubAllGlobals(); });

const player = (userId: number, more: Partial<TablePlayer> = {}): TablePlayer => ({
  userId, username: `Player ${userId}`, hearts: 3, wins: 0, isMe: userId === 1, isBot: userId < 0, isConnected: true, hasPicked: false, isDnf: false,
  outOfDecider: false, isWinner: false, revealedSymbol: null, streak: 0, matchWins: 0, leaf: false, bubble: null, ...more,
});
const still = { winsRequired: 3, countdown: 9, endsAt: null, totalMs: 15_000, paused: false, isRevealPhase: false, landed: false, isDraw: false, drawNotice: false };
async function open(players: TablePlayer[], more: Partial<typeof still> = {}) {
  const page = (p: TablePlayer[], m: Partial<typeof still>) => <GameTable players={p} {...still} {...m} />;
  const view = render(page(players, more));
  await act(async () => { await vi.dynamicImportSettled(); });
  return { ...view, update: (p: TablePlayer[], m: Partial<typeof still> = {}) => view.rerender(page(p, m)) };
}
const doings = () => (made.shown.at(-1) as Bust[]).map(({ doing }) => doing);

it('the puppets follow the round, and do not tell the winner before the cards meet', async () => {
  const { container, update } = await open([player(1), player(2, { hasPicked: true })]);
  expect(container.querySelectorAll('canvas.seat-puppet:not([hidden])')).toHaveLength(2);
  expect(doings()).toEqual(['thinking', 'picked']);
  const end = [player(1, { isWinner: true, revealedSymbol: 'rock' }), player(2, { revealedSymbol: 'scissors' })];
  update(end, { countdown: null, isRevealPhase: true } as never);
  expect(doings()).toEqual(['showing', 'showing']);
  update(end, { countdown: null, isRevealPhase: true, landed: true } as never);
  expect(doings()).toEqual(['won', 'lost']);
  update([player(1, { isDnf: true }), player(2, { isConnected: false })]);
  expect(doings()).toEqual(['out', 'away']);
});

it('the players have their ordinary pictures when there are no puppets', async () => {
  made.fails = true;
  const { container } = await open([player(1), player(2)]);
  expect(container.querySelectorAll('canvas')).toHaveLength(0);
  expect(container.querySelectorAll('.seat-disc')).toHaveLength(0);
  expect(container.querySelectorAll('.seat .avatar-img')).toHaveLength(2);
});

it('goes back to the pictures when the graphics are lost, and puts the puppets away at the end', async () => {
  const { container, unmount } = await open([player(1), player(2)]);
  act(() => made.lost());
  expect(container.querySelectorAll('canvas')).toHaveLength(0);
  expect(container.querySelectorAll('.seat .avatar-img')).toHaveLength(2);
  unmount();
  expect(made.disposed).toBe(1);
});
