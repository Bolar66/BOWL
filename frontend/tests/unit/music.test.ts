import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const engine = vi.hoisted(() => {
  const start = vi.fn();
  const param = { setValueAtTime: () => {}, setTargetAtTime: () => {}, value: 0 };
  const node = () => ({ connect: (to: unknown) => to, gain: param, playbackRate: param, start, stop: () => {} });
  const context = {
    currentTime: 0, sampleRate: 10, createBufferSource: node, createGain: node,
    decodeAudioData: async () => ({ sampleRate: 10, getChannelData: () => new Float32Array([0, 1, 0]) }),
  };
  return { start, context, touch: () => {}, changed: () => {}, settings: { muted: false, music: 0.6, sfx: 0.9 } };
});
vi.mock('../../src/constants/audioEngine', () => ({
  getAudioContext: () => engine.context, musicOutput: () => ({}), sfxOutput: () => ({}), getAudioSettings: () => engine.settings, updateAudioSettings: () => {},
  subscribeAudioSettings: (listener: () => void) => { engine.changed = listener; },
  setMusicMuffled: () => {}, onAudioRecreated: () => {}, unlockAudioOnFirstGesture: (unlock: () => void) => { engine.touch = unlock; },
}));

let online: boolean;
const asked = () => vi.mocked(fetch).mock.calls.map(([address]) => String(address).replace(/^\/|\.mp3$/g, ''));
const breath = () => new Promise(done => { setTimeout(done, 0); });
beforeEach(() => {
  vi.resetModules();
  engine.start.mockClear();
  engine.settings = { muted: false, music: 0.6, sfx: 0.9 };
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

it('the menus load only their own track, and a room the sounds of its game', async () => {
  online = true;
  const { prepareSounds, setMusic } = await import('../../src/constants/music');
  setMusic('menu');
  engine.touch();
  await breath();
  expect(asked()).toEqual(['music/menu-lofi-again-96']);
  prepareSounds({ music: true });
  await breath();
  expect(asked().sort()).toEqual(['music/game-kuia-112', 'music/menu-lofi-again-96', 'sfx/applause-big', 'sfx/cheer-1', 'sfx/cheer-2', 'sfx/cheer-3']);
});

it('sounds that are turned off are not downloaded before they are turned on', async () => {
  online = true;
  engine.settings = { muted: false, music: 0, sfx: 0 };
  const { prepareSounds, setMusic } = await import('../../src/constants/music');
  setMusic('menu');
  engine.touch();
  prepareSounds({ music: true });
  await breath();
  expect(fetch).not.toHaveBeenCalled();
  engine.settings = { muted: false, music: 0.6, sfx: 0 };
  engine.changed();
  await vi.waitFor(() => expect(engine.start).toHaveBeenCalledOnce());
  expect(asked().sort()).toEqual(['music/game-kuia-112', 'music/menu-lofi-again-96']);
});
