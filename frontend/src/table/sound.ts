import { getAudioContext, sfxOutput } from '../constants/audioEngine';
import { crowdFx, tone } from '../constants/sound';

// The sounds of the shuffleboard table. They are made here, except for the cheers, which are recordings.

const output = () => {
  const out = sfxOutput();
  const a = getAudioContext();
  return out && a ? { a, out } : null;
};

let noise: AudioBuffer | null = null;
function noiseIn(a: AudioContext) {
  if (noise?.sampleRate === a.sampleRate) return noise;
  noise = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

// Something hard: a short, dry knock
function click(frequency = 2400, volume = 0.2, length = 0.03, delay = 0) {
  const to = output();
  if (!to) return;
  const { a, out } = to;
  const t = a.currentTime + delay;
  const source = a.createBufferSource();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  source.buffer = noiseIn(a);
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = 3.5;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  source.connect(filter).connect(gain).connect(out);
  source.start(t, Math.random() * 0.8, length + 0.02);
}

// A crowd: many voices through the resonances of a vowel. They fall when it went wrong and rise when it is exciting.
function voices(bend: number, volume: number, length: number, vowel: readonly [number, number]) {
  const to = output();
  if (!to) return;
  const { a, out } = to;
  const t = a.currentTime + 0.01;
  const gain = a.createGain();
  const filters = vowel.map(frequency => {
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = frequency;
    f.Q.value = 5;
    f.connect(gain);
    return f;
  });
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + length * 0.2);
  gain.gain.linearRampToValueAtTime(0, t + length);
  gain.connect(out);
  for (let i = 0; i < 12; i++) {
    const voice = a.createOscillator();
    const quiet = a.createGain();
    const height = 440 * 2 ** ((48 + Math.random() * 15 - 69) / 12);
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(height, t);
    voice.frequency.linearRampToValueAtTime(height * bend, t + length * 0.92);
    quiet.gain.value = 0.05;
    voice.connect(quiet);
    for (const f of filters) quiet.connect(f);
    voice.start(t + Math.random() * 0.1);
    voice.stop(t + length + 0.1);
  }
}

// The hiss of a weight that slides. It goes on all the time and follows the speed.
let hiss: { a: AudioContext; filter: BiquadFilterNode; gain: GainNode } | null = null;
function hissIn(a: AudioContext, out: AudioNode) {
  // The sound of the app may have been made again meanwhile (audioEngine.ts)
  if (hiss?.a === a) return hiss;
  const source = a.createBufferSource();
  const filter = a.createBiquadFilter();
  const gain = a.createGain();
  source.buffer = noiseIn(a);
  source.loop = true;
  filter.type = 'bandpass';
  filter.Q.value = 0.8;
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(out);
  source.start();
  hiss = { a, filter, gain };
  return hiss;
}

const chord = (notes: readonly number[], gap: number, volume: number) =>
  notes.forEach((f, i) => tone(f, f, 0.45, { type: 'triangle', volume, delay: i * gap }));

export const sound = {
  slide(speed: number) {
    if (speed <= 0) {
      hiss?.gain.gain.setTargetAtTime(0, hiss.a.currentTime, 0.05);
      return;
    }
    const to = output();
    if (!to) return;
    const { filter, gain } = hissIn(to.a, to.out);
    filter.frequency.setTargetAtTime(260 + speed * 66, to.a.currentTime, 0.05);
    gain.gain.setTargetAtTime(Math.min(0.09, speed * 0.01), to.a.currentTime, 0.05);
  },
  push(force: number) {
    const to = output();
    if (!to) return;
    const { a, out } = to;
    const t = a.currentTime;
    const source = a.createBufferSource();
    const filter = a.createBiquadFilter();
    const gain = a.createGain();
    source.buffer = noiseIn(a);
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(900 + force * 1500, t + 0.14);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.4);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.05 + force * 0.13, t + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    source.connect(filter).connect(gain).connect(out);
    source.start(t);
    source.stop(t + 0.45);
  },
  // Steel against steel, or against the table
  metal(force: number) {
    const k = Math.min(1, force);
    const ring = 2350 + Math.random() * 200;
    tone(ring, ring, 0.16, { volume: 0.03 + k * 0.08 });
    tone(3720, 3720, 0.09, { volume: 0.02 + k * 0.05 });
    tone(320, 200, 0.06, { volume: 0.05 + k * 0.16 });
    click(3600, 0.06 + k * 0.26, 0.02);
  },
  thud() { tone(170, 62, 0.2, { volume: 0.3 }); click(700, 0.25, 0.06); },
  take: () => click(1300, 0.09),
  // Every step of the power has a higher tick
  pull: (k: number) => click(900 + k * 1900, 0.07, 0.02),
  spin: () => click(2000, 0.08),
  // Fingers that drum on a weight: one tap after another
  tap: (finger: number, delay: number) => click(1500 - finger * 90, 0.07, 0.025, delay),
  // Every line that a weight passes
  line: (zone: number) => { const f = [523, 659, 784, 1047][zone]!; tone(f, f, 0.24, { type: 'triangle', volume: 0.1 }); },
  // The points of a weight, each one higher than the one before
  points(nth: number) { const up = 2 ** ((nth * 2) / 12); chord([523 * up, 659 * up], 0.05, 0.12); },
  counted: () => click(2600, 0.16),
  plop(nth: number) { tone(300 * 2 ** (nth / 9), 620 * 2 ** (nth / 9), 0.09, { volume: 0.14 }); click(1200, 0.08, 0.03); },
  heart(volume: number) { tone(74, 42, 0.13, { volume: 0.34 * volume }); tone(66, 38, 0.13, { volume: 0.22 * volume, delay: 0.17 }); },
  hurry(seconds: number) { const f = seconds <= 3 ? 1040 : 780; tone(f, f, 0.07, { type: 'square', volume: 0.05 }); },
  aww: (volume = 0.5) => voices(0.78, volume, 1.3, [420, 800]),
  ooh: (volume = 0.4) => voices(1.22, volume, 1.1, [330, 760]),
  cheer: (volume: number) => crowdFx.cheer(volume),
  win() { chord([523, 659, 784, 1047], 0.08, 0.12); crowdFx.gameWin(); },
  lose() { chord([392, 330, 262], 0.13, 0.12); crowdFx.cheer(0.25); },
};
