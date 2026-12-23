import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TriviaStage from '../../src/components/trivia/TriviaStage';

// The studio itself needs WebGL, which jsdom does not have: only its canvas is here
vi.mock('../../src/studio/stage', () => ({
  createStage: (container: HTMLElement) => {
    const canvas = document.createElement('canvas');
    container.prepend(canvas);
    return { setCatch: () => {}, listener: () => {}, setActive: () => {}, setDesk: () => {}, dispose: () => canvas.remove() };
  },
}));

const hidden = vi.spyOn(document, 'hidden', 'get');
beforeEach(() => { vi.useFakeTimers(); hidden.mockReturnValue(false); });
afterEach(() => { vi.useRealTimers(); });

async function open() {
  const onFail = vi.fn();
  const view = render(
    <TriviaStage myId={1} active subscribe={() => () => {}} desk={{ open: false, covered: 0, left: 0 }} catchRef={{ current: null }} onFail={onFail} />
  );
  await act(async () => { await vi.dynamicImportSettled(); });
  const canvas = view.container.querySelector('canvas')!;
  return { onFail, tell: (event: string) => canvas.dispatchEvent(new Event(event)) };
}

it('shows the game without the studio when the graphics do not come back', async () => {
  const { onFail, tell } = await open();
  tell('webglcontextlost');
  vi.advanceTimersByTime(3_900);
  expect(onFail).not.toHaveBeenCalled();
  vi.advanceTimersByTime(200);
  expect(onFail).toHaveBeenCalledOnce();
});

it('goes on with the studio when the graphics come back', async () => {
  const { onFail, tell } = await open();
  tell('webglcontextlost');
  vi.advanceTimersByTime(1_000);
  tell('webglcontextrestored');
  vi.advanceTimersByTime(60_000);
  expect(onFail).not.toHaveBeenCalled();
});

it('waits for the player when the graphics are lost in the background', async () => {
  const { onFail, tell } = await open();
  hidden.mockReturnValue(true);
  tell('webglcontextlost');
  vi.advanceTimersByTime(60_000);
  expect(onFail).not.toHaveBeenCalled();
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(4_100);
  expect(onFail).toHaveBeenCalledOnce();
});
