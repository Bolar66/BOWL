import { LINE_MS, type Line } from '../../../shared/speech';
import type { Cue } from './cue';
import { LINES } from './lines';
import { speak, stopSpeaking } from './sound';

// How the host talks, and how a scene goes on in time. A new scene cuts the one before it. Only the speech is never cut: the
// host finishes the sentence, and the lines of the new scene wait for it.

const CUT = new Error('The next scene started');
const sleep = (ms: number) => new Promise<void>(done => { setTimeout(done, Math.max(0, ms)); });
// How long a line stays when it is not heard: about as long as for those who hear it, so that everyone goes on together
const silentMs = (text: string, voiceMs: number) => Math.max(voiceMs, Math.min(900 + text.length * 42, voiceMs + 600));
// The breath between two sentences
const BREATH = 180;
// A device that is this much behind the others leaves a line unsaid
const TOO_LATE = 1_500;

export interface Scene {
  wait: (ms: number) => Promise<void>;
  // Until a time on the clock of the page
  until: (time: number) => Promise<void>;
  // The host speaks, and the text is in the bubble. Ready when the line is over.
  say: (line: Line, text?: string) => Promise<void>;
  // Said only if the host is not in the middle of another sentence
  remark: (line: Line, text?: string) => Promise<void>;
  // Only heard, because the text is already on the big screen
  read: (file: string, ms: number) => Promise<void>;
  // The same, but only if the host is silent
  mention: (file: string, ms: number) => Promise<void>;
}

// Something on the side of a scene
export const aside = (promise: Promise<unknown>) => { promise.catch(() => {}); };

export function createTalk(cue: Pick<Cue, 'talking'>, bubble: HTMLElement, freshBubble: () => void) {
  let run = 0;
  let words = 0;
  // The sentence that is being said right now
  let sentence: Promise<void> | null = null;
  let hiding: ReturnType<typeof setTimeout> | undefined;
  function showBubble(text: string) {
    clearTimeout(hiding);
    if (!bubble.classList.contains('on')) freshBubble();
    bubble.textContent = text;
    bubble.classList.add('on');
  }
  // In the middle of a sentence: only when the game is paused or the studio is closed
  function hush() {
    words += 1;
    sentence = null;
    cue.talking = false;
    bubble.classList.remove('on');
    stopSpeaking();
  }

  async function pronounce(file: string, text: string, ms: number) {
    const mine = ++words;
    if (text) showBubble(text);
    const heard = await speak(file);
    if (mine !== words) return;
    cue.talking = !!text || heard !== null;
    await sleep(heard ?? silentMs(text, ms));
    if (mine !== words) return;
    cue.talking = false;
    hiding = setTimeout(() => bubble.classList.remove('on'), heard === null ? 0 : 350);
    await sleep(BREATH);
    if (mine === words) sentence = null;
  }

  // behind = how much later the scene starts. It is taken back little by little by waiting less.
  function newScene(id: number, behind = 0): Scene {
    const alive = () => { if (id !== run) throw CUT; };
    const wait = async (ms: number) => {
      const less = Math.min(behind, ms * 0.7);
      behind -= less;
      await sleep(ms - less);
      alive();
    };
    async function talk(file: string, text: string, ms: number) {
      alive();
      // Another line may have started while this one waited
      while (sentence) { await sentence; alive(); }
      if (behind > TOO_LATE) {
        const shown = text ? Math.max(1_200, ms - behind) : 0;
        behind = Math.max(0, behind - (ms - shown));
        if (text) { showBubble(text); await sleep(shown); bubble.classList.remove('on'); }
        alive();
        return;
      }
      sentence = pronounce(file, text, ms);
      await sentence;
      alive();
    }
    return {
      wait,
      until: async time => { await sleep(time - performance.now()); alive(); },
      say: (line, text = LINES[line]) => talk(line, text, LINE_MS[line]),
      remark: async (line, text = LINES[line]) => { if (!sentence) await talk(line, text, LINE_MS[line]); },
      read: (file, ms) => talk(file, '', ms),
      mention: async (file, ms) => { if (!sentence) await talk(file, '', ms); },
    };
  }

  // Starts a scene and cuts the one before it
  let scene = newScene(0);
  // late = how much later than on the other devices it starts
  function begin(play: (s: Scene) => Promise<void>, late: number) {
    const id = ++run;
    scene = newScene(id, late);
    play(scene).catch((err: unknown) => { if (err !== CUT) console.error('The show stopped:', err); });
  }

  return {
    begin,
    hush,
    // The scene that is going on
    scene: () => scene,
    isSpeaking: () => sentence !== null,
    // Nothing goes on any more
    stop() {
      run += 1;
      hush();
    },
  };
}
