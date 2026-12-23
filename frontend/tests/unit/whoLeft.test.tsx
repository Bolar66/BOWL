import { act, render, renderHook, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FlagGameOverView from '../../src/components/flags/FlagGameOverView';
import type { FlagOver, FlagPlayer } from '../../src/components/flags/types';
import GameOverModal from '../../src/components/GameOverModal';
import TriviaOverView from '../../src/components/trivia/TriviaOverView';
import type { TriviaOver, TriviaPlayer } from '../../src/components/trivia/types';
import { useKpslRoom } from '../../src/hooks/useKpslRoom';
import type { KpslSocket } from '../../src/hooks/useSocket';
import { FakeSocket } from './fakeSocket';

const row = (name: string) => screen.getByText(name).closest('li')!;

describe('the result shows who has left the room', () => {
  const modal = (left: boolean) => {
    const actions = { onReplay: vi.fn(), onBackToLobby: vi.fn(), onExit: vi.fn(), onSecret: vi.fn() };
    render(
      <GameOverModal
        open winner="Aino" subtitle={null} myUserId={1} myUsername="Ville" matchWins={{}} hostName="Ville" isHost alone={left} secretActive={false}
        standings={[{ player: { userId: 1, username: 'Ville' }, wins: 1, left: false }, { player: { userId: 2, username: 'Aino' }, wins: 3, left }]}
        {...actions}
      />
    );
    return actions;
  };

  it('rock-paper-scissors: the host who is alone goes back to the room to invite others', () => {
    const { onReplay, onBackToLobby } = modal(true);
    expect(within(row('Aino')).getByText('Left the room')).toBeInTheDocument();
    expect(within(row('You')).queryByText('Left the room')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Play again' })).toBeNull();
    act(() => screen.getByRole('button', { name: 'Back to the room' }).click());
    expect(onBackToLobby).toHaveBeenCalledOnce();
    expect(onReplay).not.toHaveBeenCalled();
  });

  it('rock-paper-scissors: with company the host can play again at once', () => {
    const { onReplay } = modal(false);
    expect(screen.queryByText('Left the room')).toBeNull();
    act(() => screen.getByRole('button', { name: 'Play again' }).click());
    expect(onReplay).toHaveBeenCalledOnce();
  });

  it('rock-paper-scissors: the picture of a player who left is remembered', () => {
    const socket = new FakeSocket();
    const user = { id: 1, username: 'Ville' };
    const { result } = renderHook(() => useKpslRoom({ socket: socket as unknown as KpslSocket, roomCode: 'ABCD', user, onAuthRejected: vi.fn() }));
    const player = (userId: number, username: string) => ({ userId, username, isHost: userId === 1, isConnected: true, isBot: false, avatarColor: 'pink' });
    socket.receive('room:players', { players: [player(1, 'Ville'), player(2, 'Aino')] });
    socket.receive('room:players', { players: [player(1, 'Ville')] });
    expect(result.current.players).toHaveLength(1);
    expect(result.current.seenPlayers.Aino).toMatchObject({ userId: 2, avatarColor: 'pink' });
  });

  const people = [{ userId: 1, username: 'Ville', connected: false }, { userId: 2, username: 'Aino', connected: false }, { userId: 3, username: 'Matti', connected: true }];
  const standings = people.map(({ userId, username }, i) => ({ userId, username, score: 30 - i, correct: 3 - i, half: 0, placement: i + 1 }));
  const common = { myUserId: 1, isHost: true, hostName: 'Ville', onReplay: vi.fn(), onSettings: vi.fn(), onExit: vi.fn() };
  const expectAinoLeft = () => {
    expect(within(row('Aino')).getByText('Left the room')).toBeInTheDocument();
    // The own row is never marked, although the connection may be coming back
    for (const name of ['You', 'Matti']) expect(within(row(name)).queryByText('Left the room')).toBeNull();
  };

  it('flag quiz', () => {
    const over = { standings, summary: [], count: 10, practice: false, levelLabel: 'Tourist', newRecord: false, previousBest: null, fact: null } as unknown as FlagOver;
    render(<FlagGameOverView {...common} over={over} players={people as FlagPlayer[]} onPractice={vi.fn()} />);
    expectAinoLeft();
  });

  it('trivia show', () => {
    const over = { standings, summary: [], count: 10, newRecord: false, previousBest: null } as unknown as TriviaOver;
    render(<TriviaOverView {...common} over={over} players={people as unknown as TriviaPlayer[]} />);
    expectAinoLeft();
  });
});
