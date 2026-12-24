import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TenTable from '../../src/components/trivia/TenTable';
import type { TriviaPlayer, TriviaView } from '../../src/components/trivia/types';

vi.mock('../../src/context/AuthContext', () => ({ useAuth: () => ({ token: 'token' }) }));

type Table = NonNullable<TriviaView['table']>;
const [ME, AINO] = [1, 2];
const player = (userId: number, username: string): TriviaPlayer => ({ userId, username, connected: true, score: 0, streak: 0, boost: 0, secrets: 0, answered: false });
const players = [player(ME, 'Ville'), player(AINO, 'Aino')];
const NAMES = ['Udon', 'Ramen', 'Kimchi', 'Pho', 'Sushi', 'Tempura', 'Bibimbap', 'Onigiri', 'Pad thai', 'Laksa'];
const clock = (inMs: number, timeMs = 20_000) => ({ opensAt: performance.now() + inMs, endsAt: performance.now() + inMs + timeMs, timeMs });

function tableOf(change: Partial<Table> = {}): Table {
  return {
    index: 0, total: 3, topic: 'food', text: 'Which of these foods are Japanese?', options: NAMES, right: 5, opened: [], first: true, turn: 1, turnId: ME, worth: 20, move: null, over: null,
    seats: [{ userId: ME, points: 0, state: 'in' }, { userId: AINO, points: 0, state: 'in' }],
    timeMs: 20_000, remainingMs: 20_000, clock: clock(0), startedAt: performance.now(), ...change,
  };
}

const onOpen = vi.fn();
const onStop = vi.fn();
const show = (table: Table, paused = false, people = players) => <TenTable table={table} players={people} myId={ME} paused={paused} onOpen={onOpen} onStop={onStop} />;
const bowl = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const free = () => screen.getAllByRole('button').filter(b => b.className.includes('ten-bowl') && !(b as HTMLButtonElement).disabled);
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); onOpen.mockClear(); onStop.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('the table of Ten Bowls', () => {
  it('the bowls can be opened only after the host has read the question', () => {
    render(show(tableOf({ clock: clock(3_000) })));
    expect(screen.getByText('5 of these are right')).toBeInTheDocument();
    expect(free()).toHaveLength(0);
    pass(3_050);
    expect(free()).toHaveLength(10);
    // Nothing to save yet
    expect(screen.queryByRole('button', { name: /^Stop/ })).not.toBeInTheDocument();
  });

  it('one bowl is opened in a turn, by a tap or by a number', async () => {
    const first = render(show(tableOf()));
    pass(50);
    fireEvent.click(bowl('Ramen'));
    fireEvent.click(bowl('Pho'));
    expect(onOpen.mock.calls).toEqual([[1]]);
    expect(free()).toHaveLength(0);
    // The server did not take it, and sent its own state
    first.rerender(show(tableOf()));
    pass(50);
    expect(free()).toHaveLength(10);
    await userEvent.setup({ advanceTimers: ms => vi.advanceTimersByTime(ms) }).keyboard('0');
    expect(onOpen).toHaveBeenLastCalledWith(9);
  });

  it('the points can be saved, and an opened bowl cannot be opened again', () => {
    render(show(tableOf({ opened: [{ option: 0, right: true, userId: ME }], seats: [{ userId: ME, points: 20, state: 'in' }, { userId: AINO, points: 0, state: 'out' }] })));
    pass(50);
    expect(bowl('Udon')).toBeDisabled();
    expect(bowl('Udon')).toHaveAccessibleName(/right/);
    fireEvent.click(screen.getByRole('button', { name: 'Stop and keep 20' }));
    expect(onStop).toHaveBeenCalledOnce();
    expect(free()).toHaveLength(0);
  });

  it('others only watch, and nobody chooses in a pause', () => {
    const { rerender } = render(show(tableOf({ turnId: AINO })));
    pass(50);
    expect(free()).toHaveLength(0);
    expect(screen.getByText('Aino’s turn')).toBeInTheDocument();
    rerender(show(tableOf(), true));
    pass(50);
    expect(free()).toHaveLength(0);
  });

  it('an opened bowl tells only after a moment whether it was right', () => {
    render(show(tableOf({
      turnId: null, opened: [{ option: 2, right: false, userId: AINO }], move: { kind: 'wrong', userId: AINO, option: 2, points: -50 },
      seats: [{ userId: ME, points: 0, state: 'in' }, { userId: AINO, points: 0, state: 'out' }],
    })));
    expect(screen.getByText('Aino opens…')).toBeInTheDocument();
    expect(bowl('Kimchi')).toHaveAccessibleName('Kimchi');
    pass(950);
    expect(screen.getByText('Wrong!')).toBeInTheDocument();
    expect(screen.getByText('Aino loses 50')).toBeInTheDocument();
    expect(bowl('Kimchi')).toHaveAccessibleName(/wrong/);
  });

  it('the points above change only when the bowl is up', () => {
    const seats = (mine: number, state: 'in' | 'out'): Table['seats'] => [{ userId: ME, points: mine, state }, { userId: AINO, points: 20, state: 'in' }];
    const { rerender } = render(show(tableOf({ seats: seats(50, 'in') })));
    const mine = () => screen.getAllByRole('listitem')[0]!.textContent;
    rerender(show(tableOf({ turnId: null, opened: [{ option: 2, right: false, userId: ME }], move: { kind: 'wrong', userId: ME, option: 2, points: -50 }, seats: seats(0, 'out') })));
    expect(mine()).toContain('50You plays');
    pass(950);
    expect(mine()).toContain('You is out');
  });

  it('at the end every answer is seen, and why', () => {
    const over = { id: 'ten-food-japan', solution: [0, 1, 4, 5, 7], fact: 'Pho is from Vietnam.', sources: [], alone: false, last: false, explainMs: 0, nextInMs: 5_000, elapsedMs: 0 };
    render(show(tableOf({ turnId: null, opened: [{ option: 0, right: true, userId: ME }], over })));
    pass(350);
    expect(bowl('Ramen')).toHaveAccessibleName(/right/);
    expect(bowl('Pho')).toHaveAccessibleName(/wrong/);
    expect(screen.getByText('Pho is from Vietnam.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Something wrong?' })).toBeInTheDocument();
  });

  it('shows who has what at this table, but not to a player alone', () => {
    const seats: Table['seats'] = [{ userId: ME, points: 50, state: 'safe' }, { userId: AINO, points: 0, state: 'out' }];
    const { unmount } = render(show(tableOf({ turnId: null, seats })));
    expect(within(screen.getByRole('list', { name: 'Points at this table' })).getAllByRole('listitem').map(li => li.textContent)).toEqual([expect.stringContaining('50You has stopped'), expect.stringContaining('Aino is out')]);
    unmount();
    render(show(tableOf({ seats: [{ userId: ME, points: 0, state: 'in' }] }), false, [players[0]!]));
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
