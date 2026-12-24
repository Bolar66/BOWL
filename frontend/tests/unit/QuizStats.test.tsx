import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import FlagStatsPanel from '../../src/components/FlagStatsPanel';
import TriviaStatsPanel from '../../src/components/TriviaStatsPanel';

const row = { game: 'pots' as const, games: 2, wins: 0, correct: 14, questions: 20, answered: 20, answerMs: 100_000, best: 1190 };
const rowsOf = () => screen.getAllByRole('listitem').map(li => li.textContent);
const summary = () => ['Games', 'Wins', 'Right', 'Answer time'].map(label => within(screen.getByText(label).parentElement!).getByText(/^[\d–]/, { selector: '.stat-num' }).textContent);

describe('the statistics of the quizzes', () => {
  it('Brain Bowl: games with friends and solo games by length', () => {
    render(<TriviaStatsPanel own range="all" onRangeChange={vi.fn()} stats={[
      { ...row, soloCount: 10 },
      { game: 'pots', soloCount: null, games: 1, wins: 1, correct: 9, questions: 12, answered: 10, answerMs: 80_000, best: 1480 },
    ]} />);
    expect(summary()).toEqual(['3', '1', '72%', '6.0 s']);
    expect(rowsOf()).toEqual([
      'With friends1 game, 1 win, 75% right1,480',
      'Solo, 10 questions2 games, 70% right1,190',
      'Solo, 15 questionsNot played–',
      'Solo, 20 questionsNot played–',
    ]);
  });

  it('Brain Bowl: Ten Bowls has a row of its own, and its bowls count as answers', () => {
    render(<TriviaStatsPanel own range="all" onRangeChange={vi.fn()} stats={[
      { ...row, soloCount: 10 },
      { game: 'ten', soloCount: null, games: 1, wins: 0, correct: 6, questions: 8, answered: 8, answerMs: 40_000, best: 200 },
      { game: 'ten', soloCount: 3, games: 1, wins: 0, correct: 3, questions: 4, answered: 4, answerMs: 20_000, best: 90 },
    ]} />);
    expect(rowsOf()[1]).toContain('Solo, 10 questions');
    expect(rowsOf().at(-1)).toBe('Ten Bowls2 games, 75% right200');
  });

  it('the flag quiz: levels with solo records', () => {
    render(<FlagStatsPanel own={false} range="all" onRangeChange={vi.fn()} stats={[
      { level: 'tourist', games: 2, multiGames: 1, wins: 1, correct: 15, half: 0, questions: 20, avgAnswerMs: 3_200, bestSolo: null },
      { level: 'lottery', games: 1, multiGames: 0, wins: 0, correct: 5, half: 0, questions: 10, avgAnswerMs: 5_200, bestSolo: 1200 },
    ]} />);
    expect(summary()).toEqual(['3', '1', '67%', '3.7 s']);
    expect(rowsOf()).toHaveLength(4);
    expect(rowsOf()[0]).toContain('2 games, 75% right–');
    expect(rowsOf()[3]).toContain('1 game, 50% right1,200');
  });

  it('nothing played yet', () => {
    const { rerender } = render(<TriviaStatsPanel own range="all" onRangeChange={vi.fn()} stats={[]} />);
    expect(summary()).toEqual(['0', '0', '0%', '–']);
    expect(screen.getByText('Play your first Brain Bowl to see your stats here.')).toBeTruthy();
    rerender(<TriviaStatsPanel own range="last5" onRangeChange={vi.fn()} stats={[]} />);
    expect(screen.getByText('No Brain Bowl games in this period.')).toBeTruthy();
  });
});
