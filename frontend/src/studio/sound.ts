import { getAudioSettings, studioOutputs } from '../constants/audioEngine';

// The sound of the trivia studio. The music, the audience and the effects are made with the Web Audio API while the show
// runs, so that they can follow it: the music changes with the mood, and the studio moves to its beat.

type Mood = 'show' | 'think' | 'hurry';

interface Rig { a: AudioContext; music: GainNode; fx: DynamicsCompressorNode; voice: GainNode; ear: AnalyserNode }
let rig: Rig | null = null;

const random = (min: number, max: number) => min + Math.random() * (max - min);
const pitch = (note: number) => 440 * 2 ** ((note - 69) / 12);

// The nodes belong to one audio context. After a phone has been in the background the context may be a new one.
function getRig(): Rig | null {
  const out = studioOutputs();
  if (!out) return null;
  const { a } = out;
  if (rig?.a === a) return rig;
  const music = a.createGain();
  music.gain.value = 2;
  music.connect(out.music);
  const fx = a.createDynamicsCompressor();
  fx.connect(out.sfx);
  // The voice has a little echo of the studio, and a meter that moves the mouth of the host
  const voice = a.createGain();
  voice.connect(out.voice);
  const ear = a.createAnalyser();
  ear.fftSize = 512;
  voice.connect(ear);
  const length = Math.round(a.sampleRate * 0.7);
  const echo = a.createBuffer(2, length, a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = echo.getChannelData(c);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
  }
  const room = a.createConvolver();
  room.buffer = echo;
  const wet = a.createGain();
  wet.gain.value = 0.1;
  voice.connect(room).connect(wet).connect(out.voice);
  hiss = null;
  rig = { a, music, fx, voice, ear };
  return rig;
}

interface ToneOptions { type?: OscillatorType; volume?: number; slide?: number }
function tone(r: Rig, out: AudioNode, note: number, at: number, length: number, { type = 'triangle', volume = 0.2, slide = 0 }: ToneOptions = {}) {
  const osc = r.a.createOscillator();
  const gain = r.a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(pitch(note), at);
  if (slide) osc.frequency.exponentialRampToValueAtTime(pitch(note + slide), at + length);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0008, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

let hiss: AudioBuffer | null = null;
function noise(r: Rig, out: AudioNode, at: number, length: number, frequency: number, q: number, volume: number, type: BiquadFilterType = 'bandpass') {
  if (!hiss) {
    hiss = r.a.createBuffer(1, r.a.sampleRate * 2, r.a.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const source = r.a.createBufferSource();
  const filter = r.a.createBiquadFilter();
  const gain = r.a.createGain();
  source.buffer = hiss;
  source.loop = true;
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0006, at + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(at, Math.random());
  source.stop(at + length + 0.02);
}

// ---------- Music ----------
// Each mood is a loop of bars with 16 steps
const MOODS: Record<Mood, { bpm: number; play: (r: Rig, step: number, at: number, bar: number) => void }> = {
  // The theme of the show
  show: { bpm: 118, play(r, step, at, bar) {
    const root = [45, 45, 50, 52][bar % 4]!;
    const bass = ({ 0: 0, 3: 0, 6: 7, 8: 10, 10: 12, 13: 7 } as Record<number, number>)[step];
    if (bass !== undefined) tone(r, r.music, root + bass - 12, at, 0.22, { type: 'sawtooth', volume: 0.16 });
    if (step % 4 === 0) noise(r, r.music, at, 0.1, 90, 1, 0.9);
    if (step === 4 || step === 12) noise(r, r.music, at, 0.13, 1900, 0.8, 0.3);
    if (step % 2 === 0) noise(r, r.music, at, 0.04, 8500, 1, 0.1);
    if (step === 2 || step === 5 || step === 11) for (const n of [12, 16, 19, 22]) tone(r, r.music, root + n, at, 0.12, { type: 'square', volume: 0.028 });
    if (bar % 2 && step === 14) tone(r, r.music, root + 31, at, 0.3, { volume: 0.1 });
  } },
  // The players are thinking
  think: { bpm: 104, play(r, step, at, bar) {
    const root = [45, 45, 43, 41][bar % 4]!;
    if (step % 4 === 0) noise(r, r.music, at, 0.045, step % 8 ? 2100 : 2900, 9, 0.8);
    if (step % 8 === 0) tone(r, r.music, root - 12, at, 0.5, { volume: 0.3 });
    tone(r, r.music, root + 24 + [0, 3, 7, 12, 10, 7, 3, 7][step % 8]!, at, 0.14, { volume: 0.05 });
  } },
  // The time is running out
  hurry: { bpm: 140, play(r, step, at, bar) {
    if (step % 2 === 0) noise(r, r.music, at, 0.04, step % 4 ? 2100 : 2900, 9, 0.9);
    if (step % 4 === 0) tone(r, r.music, 33 + (bar % 2), at, 0.2, { type: 'sawtooth', volume: 0.16 });
    tone(r, r.music, 57 + [0, 3, 7, 8][step % 4]! + (bar % 2), at, 0.1, { volume: 0.07 });
  } },
};

let mood: Mood | null = null;
let since = 0;
let step = 0;
let next = 0;
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  const r = getRig();
  if (!mood || !r || r.a.state !== 'running') { next = 0; return; }
  const { bpm, play } = MOODS[mood];
  const stepLength = 60 / bpm / 4;
  const now = r.a.currentTime;
  if (next < now) next = now + 0.05;
  while (next < now + 0.15) {
    play(r, step % 16, next, Math.floor(step / 16));
    step += 1;
    next += stepLength;
  }
}

export function setMood(wanted: Mood | null) {
  if (wanted === mood) return;
  mood = wanted;
  step = 0;
  next = 0;
  since = performance.now();
  clearInterval(timer);
  if (wanted) timer = setInterval(tick, 40);
}

// Where in a beat the music is (0–1), so that the whole studio moves to it; null without music
export const beatAt = (now: number) => (mood ? (((now - since) / 60_000) * MOODS[mood].bpm) % 1 : null);

function duck(down: boolean) {
  const r = getRig();
  if (r) r.music.gain.setTargetAtTime(down ? 0.65 : 2, r.a.currentTime, 0.09);
}

// ---------- Effects and the audience ----------
// An effect is skipped when the sound is off or the browser has not let it start yet
const effect = <A extends unknown[]>(play: (r: Rig, at: number, ...args: A) => void) => (...args: A) => {
  const { muted, sfx } = getAudioSettings();
  if (muted || sfx === 0) return;
  const r = getRig();
  if (r && r.a.state === 'running') play(r, r.a.currentTime + 0.02, ...args);
};

export const studioFx = {
  lock: effect((r, at) => { tone(r, r.fx, 76, at, 0.09, { type: 'square', volume: 0.1 }); tone(r, r.fx, 83, at + 0.07, 0.16, { type: 'square', volume: 0.1 }); }),
  // Another player has answered
  other: effect((r, at) => tone(r, r.fx, 88, at, 0.1, { volume: 0.09 })),
  pop: effect((r, at) => tone(r, r.fx, 60, at, 0.14, { type: 'sine', volume: 0.4, slide: 14 })),
  tick: effect((r, at, n: number) => tone(r, r.fx, 76 + n * 2, at, 0.07, { volume: 0.16 })),
  land: effect((r, at) => { tone(r, r.fx, 40, at, 0.2, { type: 'sine', volume: 0.7, slide: -9 }); noise(r, r.fx, at, 0.12, 420, 0.8, 0.5); }),
  whoosh: effect((r, at) => { for (let i = 0; i < 9; i++) noise(r, r.fx, at + i * 0.035, 0.09, 500 + i * 330, 1.6, 0.06 + i * 0.022); }),
  grab: effect((r, at) => { tone(r, r.fx, 60, at, 0.1, { type: 'square', volume: 0.1, slide: 12 }); noise(r, r.fx, at, 0.12, 3000, 1, 0.3); }),
  fling: effect((r, at) => { for (let i = 0; i < 6; i++) noise(r, r.fx, at + i * 0.045, 0.09, 700 + i * 260, 2, 0.05 + i * 0.02); }),
  splat: effect((r, at) => { noise(r, r.fx, at, 0.16, 900, 0.7, 0.55); noise(r, r.fx, at + 0.05, 0.22, 420, 1, 0.4); tone(r, r.fx, 45, at, 0.18, { type: 'sine', volume: 0.45, slide: -12 }); }),
  // A drum roll of the given length in milliseconds
  roll: effect((r, at, ms: number) => { const length = ms / 1000; for (let x = 0; x < length; x += 0.045) noise(r, r.fx, at + x, 0.06, 210, 1.2, 0.25 + (0.5 * x) / length); }),
  hit: effect((r, at) => { noise(r, r.fx, at, 0.9, 5200, 0.4, 0.35, 'highpass'); tone(r, r.fx, 33, at, 0.5, { type: 'sine', volume: 0.7, slide: -6 }); }),
  right: effect((r, at) => [60, 64, 67, 72, 76].forEach((n, i) => {
    tone(r, r.fx, n, at + i * 0.075, 0.34, { type: 'square', volume: 0.09 });
    tone(r, r.fx, n + 12, at + i * 0.075, 0.34, { volume: 0.1 });
  })),
  wrong: effect((r, at) => [58, 57, 56, 53].forEach((n, i) => tone(r, r.fx, n, at + i * 0.2, i === 3 ? 0.7 : 0.19, { type: 'sawtooth', volume: 0.1, slide: i === 3 ? -2 : 0 }))),
  streak: effect((r, at) => [72, 76, 79, 84, 88, 91].forEach((n, i) => tone(r, r.fx, n, at + i * 0.05, 0.3, { volume: 0.14 }))),
  clap: effect((r, at, size: number) => {
    const length = 2.7;
    for (let i = 0; i < 110 * length * size; i++) {
      const x = Math.random() ** 1.5 * length;
      noise(r, r.fx, at + x, 0.03, random(900, 2600), 1.4, random(0.05, 0.22) * (1 - x / length) * size);
    }
    if (size > 0.7) for (let i = 0; i < 4; i++) tone(r, r.fx, random(74, 82), at + random(0.1, 0.9), 0.35, { type: 'sine', volume: 0.03, slide: random(4, 9) });
  }),
  // "Aah" of the audience: many voices through the resonances of a vowel, falling when they are disappointed
  aah: effect((r, at) => {
    const gain = r.a.createGain();
    const vowel = [420, 800].map(frequency => {
      const filter = r.a.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = frequency;
      filter.Q.value = 5;
      filter.connect(gain);
      return filter;
    });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.55, at + 0.25);
    gain.gain.linearRampToValueAtTime(0, at + 1.3);
    gain.connect(r.fx);
    for (let i = 0; i < 14; i++) {
      const osc = r.a.createOscillator();
      osc.type = 'sawtooth';
      const height = pitch(random(48, 62));
      osc.frequency.setValueAtTime(height, at);
      osc.frequency.linearRampToValueAtTime(height * 0.8, at + 1.2);
      const quiet = r.a.createGain();
      quiet.gain.value = 0.05;
      osc.connect(quiet);
      vowel.forEach(filter => quiet.connect(filter));
      osc.start(at + random(0, 0.1));
      osc.stop(at + 1.4);
    }
  }),
};

// ---------- The voice of the host ----------
// The lines are recorded beforehand, so that the host sounds the same on every device. A line that cannot be loaded is
// only read from the bubble.
const clips = new Map<string, Promise<ArrayBuffer | null>>();
// On a slow connection the show goes on without the voice
const LATE_MS = 800;
const AT_ONCE = 4;

const voiceIsOn = () => { const { muted, voice } = getAudioSettings(); return !muted && voice > 0; };

function loadLine(file: string): Promise<ArrayBuffer | null> {
  let clip = clips.get(file);
  if (!clip) {
    clip = fetch(`/voice/${file}.mp3`)
      // An address that does not exist may give the page of the app instead of an error
      .then(res => (res.ok && res.headers.get('content-type')?.startsWith('audio') ? res.arrayBuffer() : null))
      .catch(() => { clips.delete(file); return null; });
    clips.set(file, clip);
  }
  return clip;
}

// Loads a few lines at a time, so that they do not slow the game itself down. Somebody who has turned the host off does not
// download the lines; if the voice is turned on later, they are loaded when they are said.
export async function loadLines(files: readonly string[]) {
  if (!voiceIsOn()) return;
  const left = [...files];
  const loadNext = async () => { for (let file = left.shift(); file; file = left.shift()) await loadLine(file); };
  await Promise.all(Array.from({ length: AT_ONCE }, loadNext));
}

let speaking: AudioBufferSourceNode | null = null;
let turn = 0;

export function stopSpeaking() {
  turn += 1;
  try { speaking?.stop(); } catch { /* it is already over */ }
  speaking = null;
  duck(false);
}

// Says a line and tells how long it lasts in milliseconds, or null when it is not heard
export async function speak(file: string): Promise<number | null> {
  stopSpeaking();
  const mine = turn;
  if (!voiceIsOn()) return null;
  const data = await Promise.race([loadLine(file), new Promise<null>(done => { setTimeout(() => done(null), LATE_MS); })]);
  const r = getRig();
  if (!data || !r || r.a.state !== 'running' || mine !== turn) return null;
  // Decoded only now, because a decoded line takes ten times as much memory
  const buffer = await r.a.decodeAudioData(data.slice(0)).catch(() => null);
  if (!buffer || mine !== turn) return null;
  const source = r.a.createBufferSource();
  source.buffer = buffer;
  source.connect(r.voice);
  source.onended = () => {
    if (speaking !== source) return;
    speaking = null;
    duck(false);
  };
  source.start();
  speaking = source;
  duck(true);
  return buffer.duration * 1000;
}

// How loud the host is right now, for the mouth; null when no recorded line is playing
let wave: Uint8Array<ArrayBuffer> | null = null;
export function voiceLevel(): number | null {
  if (!speaking || !rig) return null;
  wave ??= new Uint8Array(rig.ear.fftSize);
  rig.ear.getByteTimeDomainData(wave);
  let sum = 0;
  for (const v of wave) sum += ((v - 128) / 128) ** 2;
  return Math.sqrt(sum / wave.length);
}
