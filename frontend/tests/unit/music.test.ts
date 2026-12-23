import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => {
  const start = vi.fn();
  const param = { setValueAtTime: () => {}, setTargetAtTime: () => {}, value: 0 };
  const node = () => ({ connect: (to: unknown) => to, gain: param, playbackRate: param, start, stop: () => {} });
  const context = {
    currentTime: 0, sampleRate: 10, createBufferSource: node, createGain: node,
    decodeAudioData: async () => ({ sampleRate: 10, getChannelData: () => new Float32Array([0, 1, 0]) }),
  };
  return { start, context, touch: () => {} };
});
vi.mock('../../src/constants/audioEngine', () => ({
  getAudioContext: () => engine.context, musicOutput: () => ({}), sfxOutput: () => ({}), getAudioSettings: () => ({}), updateAudioSettings: () => {},
  setMusicMuffled: () => {}, onAudioRecreated: () => {}, unlockAudioOnFirstGesture: (unlock: () => void) => { engine.touch = unlock; },
}));

let online: boolean;
beforeEach(() => {
  online = false;
  vi.stubGlobal('fetch', vi.fn(async () => { if (!online) throw new TypeError('Failed to fetch'); return { arrayBuffer: async () => new ArrayBuffer(8) }; }));
});
afterEach(() => { vi.unstubAllGlobals(); });

it('loads the music again on the next page, if it could not be loaded before', async () => {
  const { setMusic } = await import('../../src/constants/music');
  setMusic('menu');
  engine.touch();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  await new Promise(done => { setTimeout(done, 0); });
  expect(engine.start).not.toHaveBeenCalled();

  online = true;
  setMusic('game');
  await vi.waitFor(() => expect(engine.start).toHaveBeenCalledOnce());
  // The same track is not started twice
  setMusic('game');
  await new Promise(done => { setTimeout(done, 0); });
  expect(engine.start).toHaveBeenCalledOnce();
});
