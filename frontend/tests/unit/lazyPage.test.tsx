import { Suspense } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PageLoading from '../../src/offline/PageLoading';
import { lazyPage, type LazyPage } from '../../src/offline/lazyPage';

const Next = () => <h1>The next page</h1>;

function open(Page: LazyPage) {
  history.replaceState(null, '', '/');
  render(
    <BrowserRouter useTransitions={false}>
      <Suspense fallback={<PageLoading />}>
        <Routes><Route path="/" element={<Link to="/next">Go</Link>} /><Route path="/next" element={<Page />} /></Routes>
      </Suspense>
    </BrowserRouter>,
  );
}
const tap = () => act(async () => { fireEvent.click(screen.getByText('Go')); });

describe('lazyPage', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('answers a tap at once, although the page is still on its way', async () => {
    let arrive!: (page: { default: typeof Next }) => void;
    open(lazyPage(() => new Promise(resolve => { arrive = resolve; })));
    await tap();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByText('Go')).not.toBeVisible();
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await act(async () => { arrive({ default: Next }); await vi.advanceTimersByTimeAsync(1_000); });
    expect(screen.getByText('The next page')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a prepared page without the loading view, and loads it once', async () => {
    const load = vi.fn(() => Promise.resolve({ default: Next }));
    const Page = lazyPage(load);
    open(Page);
    await act(async () => { Page.prepare(); await vi.advanceTimersByTimeAsync(1); });
    Page.prepare();
    fireEvent.click(screen.getByText('Go'));
    expect(screen.getByText('The next page')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('tries again when the page could not be prepared', async () => {
    const load = vi.fn(() => Promise.resolve({ default: Next })).mockRejectedValueOnce(new Error('no connection'));
    const Page = lazyPage(load);
    open(Page);
    await act(async () => { Page.prepare(); await vi.advanceTimersByTimeAsync(1); });
    await tap();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(screen.getByText('The next page')).toBeInTheDocument();
  });
});
