import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TriviaGuide from '../../src/components/trivia/TriviaGuide';
import { hasSeenTriviaGuide, markTriviaGuideSeen } from '../../src/constants/triviaGuide';

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));

describe('the guide of the trivia show', () => {
  beforeEach(() => localStorage.clear());

  it('goes through the pages to the end and back', async () => {
    const onClose = vi.fn();
    render(<TriviaGuide open solo={false} ten={false} onClose={onClose} />);
    for (const title of ['Welcome to Brain Bowl', 'Every topic has a pot', 'Win the pot or lose it', 'Six kinds of questions']) {
      expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
      next();
    }
    expect(await screen.findByRole('heading', { name: 'Make the pots bigger' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('heading', { name: 'Six kinds of questions' })).toBeInTheDocument();
    next();
    fireEvent.click(await screen.findByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not tell a player alone about stealing or chips', async () => {
    render(<TriviaGuide open solo ten={false} onClose={() => {}} />);
    next();
    next();
    expect(await screen.findByText(/the bowl eats it/)).toBeInTheDocument();
    next();
    next();
    expect(await screen.findByRole('heading', { name: 'Build a streak' })).toBeInTheDocument();
    expect(screen.queryByText(/chips|steal/)).not.toBeInTheDocument();
  });

  it('Ten Bowls has a guide of its own', async () => {
    const { unmount } = render(<TriviaGuide open solo={false} ten onClose={() => {}} />);
    expect(await screen.findByText(/Take turns to open/)).toBeInTheDocument();
    next();
    expect(await screen.findByRole('button', { name: 'Got it' })).toBeInTheDocument();
    unmount();
    render(<TriviaGuide open solo ten onClose={() => {}} />);
    expect(await screen.findByRole('heading', { name: 'Ten bowls, ten answers' })).toBeInTheDocument();
    expect(screen.queryByText(/Take turns/)).not.toBeInTheDocument();
  });

  it('opens by itself only once on a device', () => {
    expect(hasSeenTriviaGuide()).toBe(false);
    markTriviaGuideSeen();
    expect(hasSeenTriviaGuide()).toBe(true);
  });
});
