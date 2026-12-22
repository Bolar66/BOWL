import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LINE_MS } from '../../../shared/speech';
import { LINES } from '../../src/studio/lines';
import { aside, createTalk } from '../../src/studio/talk';

// The length of a recording, or null when the player has put the voice off
const sound = vi.hoisted(() => ({ speak: vi.fn<(file: string) => Promise<number | null>>(), stopSpeaking: vi.fn() }));
vi.mock('../../src/studio/sound', () => sound);

const cue = { talking: false };
let bubble: HTMLElement;
let talk: ReturnType<typeof createTalk>;
const done: string[] = [];
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  sound.speak.mockClear().mockResolvedValue(1_000);
  bubble = document.createElement('div');
  cue.talking = false;
  done.length = 0;
  talk = createTalk(cue, bubble, () => {});
});
afterEach(() => { vi.useRealTimers(); });

describe('the host talks', () => {
  it('the text is in the bubble as long as the line is heard, and the next line waits for it', async () => {
    talk.begin(async s => { await s.say('opener'); done.push('first'); await s.say('open-luck', 'My own words'); done.push('second'); }, 0);
    await pass(500);
    expect([bubble.textContent, cue.talking, talk.isSpeaking()]).toEqual([LINES.opener, true, true]);
    await pass(700);
    expect(done).toEqual(['first']);
    expect(bubble.textContent).toBe('My own words');
    await pass(3_000);
    expect(done).toEqual(['first', 'second']);
    expect([bubble.classList.contains('on'), cue.talking, talk.isSpeaking()]).toEqual([false, false, false]);
    expect(sound.speak.mock.calls.map(([file]) => file)).toEqual(['opener', 'open-luck']);
  });

  it('without the voice a line lasts about as long as for the others', async () => {
    sound.speak.mockResolvedValue(null);
    talk.begin(async s => { await s.say('opener'); done.push('first'); }, 0);
    await pass(LINE_MS.opener - 50);
    expect(done).toEqual([]);
    await pass(900);
    expect(done).toEqual(['first']);
  });

  it('a new scene cuts the old one, but the host finishes the sentence', async () => {
    talk.begin(async s => { aside(s.say('opener')); await s.wait(400); done.push('old scene'); }, 0);
    await pass(300);
    talk.begin(async s => { done.push('new scene'); await s.say('open-luck'); done.push('its line'); }, 0);
    await pass(600);
    expect(done).toEqual(['new scene']);
    expect(bubble.textContent).toBe(LINES.opener);
    await pass(600);
    expect(bubble.textContent).toBe(LINES['open-luck']);
    await pass(2_000);
    expect(done).toEqual(['new scene', 'its line']);
  });

  it('a remark is made only when the host is silent', async () => {
    talk.begin(async s => {
      aside(s.say('opener'));
      await s.remark('locked-1');
      await s.wait(3_000);
      await s.remark('locked-2');
    }, 0);
    await pass(6_000);
    expect(sound.speak.mock.calls.map(([file]) => file)).toEqual(['opener', 'locked-2']);
  });

  it('a pause stops the sentence, and what was left of it does not disturb the next one', async () => {
    talk.begin(async s => { await s.say('opener'); }, 0);
    await pass(400);
    talk.hush();
    expect([bubble.classList.contains('on'), cue.talking, talk.isSpeaking()]).toEqual([false, false, false]);
    talk.begin(async s => { await s.say('open-luck'); }, 0);
    await pass(700);
    expect([bubble.textContent, cue.talking]).toEqual([LINES['open-luck'], true]);
  });
});

describe('a device that is behind the others', () => {
  it('waits less until it has caught up', async () => {
    let at = 0;
    const start = performance.now();
    talk.begin(async s => { for (let i = 0; i < 5; i++) await s.wait(1_000); at = performance.now() - start; }, 1_000);
    await pass(6_000);
    expect(at).toBe(4_000);
  });

  it('leaves a line unsaid if it is too much behind, but shows its text', async () => {
    talk.begin(async s => { await s.say('welcome'); done.push('welcome'); }, 5_000);
    await pass(500);
    expect(bubble.textContent).toBe(LINES.welcome);
    await pass(LINE_MS.welcome - 1_000);
    expect(done).toEqual(['welcome']);
    expect(sound.speak).not.toHaveBeenCalled();
  });
});

describe('a scene', () => {
  it('nothing goes on after the studio is closed', async () => {
    talk.begin(async s => { await s.wait(100); done.push('late'); }, 0);
    talk.stop();
    await pass(1_000);
    expect(done).toEqual([]);
  });

  it('an error in a scene is in the console, but cutting a scene is not an error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    talk.begin(async s => { await s.wait(100); }, 0);
    talk.begin(async s => { await s.wait(100); throw new Error('made up'); }, 0);
    await pass(500);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});
