// The sound effects of the game are synthesised with the Web Audio API, so no separate sound files are
// needed. Browsers allow sound only after the user's first touch, so the context is created lazily.

import { getAudioContext, getAudioSettings, sfxOutput, updateAudioSettings } from './audioEngine';

// The old mute interface: mutes all sound (music + effects)
export function isMuted() {
  return getAudioSettings().muted;
}

export function setMuted(value: boolean) {
  updateAudioSettings({ muted: value });
}

// Returns the context and the effects channel, or null if effects are off
function audio(): { a: AudioContext; out: AudioNode } | null {
  const out = sfxOutput();
  const a = getAudioContext();
  return out && a ? { a, out } : null;
}

// A single tone: the frequency can glide (from → to), and the volume fades softly
export function tone(from: number, to: number, duration: number, { type = 'sine', volume = 0.15, delay = 0 }: {
  type?: OscillatorType; volume?: number; delay?: number;
} = {}) {
  const au = audio();
  if (!au) return;
  const { a, out: sfxOut } = au;
  const start = a.currentTime + delay;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(sfxOut);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

// A short burst of noise (e.g. turning a card)
function noise(duration: number, { volume = 0.12, delay = 0, filter = 1800 } = {}) {
  const au = audio();
  if (!au) return;
  const { a, out: sfxOut } = au;
  const start = a.currentTime + delay;
  const buffer = a.createBuffer(1, Math.ceil(a.sampleRate * duration), a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  src.buffer = buffer;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = filter;
  const gain = a.createGain();
  gain.gain.value = volume;
  src.connect(bp).connect(gain).connect(sfxOut);
  src.start(start);
}

// ---------- Crowd ----------
// Real recordings (CC0, BigSoundBank.com), normalised to the same loudness
const CROWD_FILES = {
  cheer1: '/sfx/cheer-1.mp3',
  cheer2: '/sfx/cheer-2.mp3',
  cheer3: '/sfx/cheer-3.mp3',
  applause: '/sfx/applause-big.mp3',
};
type CrowdSound = keyof typeof CROWD_FILES;
const crowdBuffers = new Map<CrowdSound, Promise<AudioBuffer | null>>();

function loadCrowd(name: CrowdSound): Promise<AudioBuffer | null> {
  let p = crowdBuffers.get(name);
  if (!p) {
    const a = getAudioContext();
    if (!a) return Promise.resolve(null);
    p = fetch(CROWD_FILES[name]).then(r => r.arrayBuffer()).then(d => a.decodeAudioData(d))
      // Tried again the next time that the sound is needed
      .catch(() => { crowdBuffers.delete(name); return null; });
    crowdBuffers.set(name, p);
  }
  return p;
}

// Loaded beforehand when the sound is unlocked, so that the reaction is heard at once
export function preloadCrowd() {
  (Object.keys(CROWD_FILES) as CrowdSound[]).forEach(n => void loadCrowd(n));
}

async function playCrowd(name: CrowdSound, { volume = 0.8, delay = 0, rate = 1, maxSeconds = 0 } = {}) {
  const buffer = await loadCrowd(name);
  const au = audio();
  if (!buffer || !au) return;
  const { a, out } = au;
  const src = a.createBufferSource();
  src.buffer = buffer;
  // A small variation in pitch: the same recording does not sound exactly the same every time
  src.playbackRate.value = rate;
  const gain = a.createGain();
  const start = a.currentTime + delay;
  gain.gain.setValueAtTime(volume, start);
  src.connect(gain).connect(out);
  src.start(start);
  // Shortening: the recording fades out in the given time
  if (maxSeconds > 0) {
    gain.gain.setValueAtTime(volume, start + maxSeconds - 1.2);
    gain.gain.linearRampToValueAtTime(0, start + maxSeconds);
    src.stop(start + maxSeconds + 0.05);
  }
}

const CHEERS: CrowdSound[] = ['cheer1', 'cheer2', 'cheer3'];
let lastCheer: CrowdSound | null = null;
function randomCheer(): CrowdSound {
  const options = CHEERS.filter(c => c !== lastCheer);
  lastCheer = options[Math.floor(Math.random() * options.length)]!;
  return lastCheer;
}
const vary = () => 0.94 + Math.random() * 0.12;

export const sfx = {
  // A card is slammed on the table
  pick() {
    tone(220, 90, 0.12, { type: 'triangle', volume: 0.22 });
    noise(0.06, { volume: 0.08, filter: 900 });
  },
  // Ticking in the last seconds, the last tick higher
  tick(last: boolean) {
    tone(last ? 1040 : 780, last ? 1040 : 780, 0.07, { type: 'square', volume: 0.05 });
  },
  // The winning hand is slammed on the others: heavier than locking a pick
  hit() {
    tone(170, 55, 0.2, { type: 'triangle', volume: 0.3 });
    noise(0.08, { volume: 0.14, filter: 700 });
  },
  // The cards turn
  flip() {
    noise(0.18, { volume: 0.1, filter: 2600 });
  },
  win() {
    [523, 659, 784].forEach((f, i) => tone(f, f, 0.18, { type: 'triangle', volume: 0.12, delay: i * 0.08 }));
  },
  lose() {
    tone(330, 196, 0.35, { type: 'sine', volume: 0.1 });
  },
  draw() {
    tone(440, 440, 0.12, { type: 'sine', volume: 0.08 });
    tone(440, 440, 0.12, { type: 'sine', volume: 0.08, delay: 0.14 });
  },
  // A lighter: the scrape of the wheel and the whoosh of the flame
  lighter() {
    noise(0.05, { volume: 0.2, filter: 4500 });
    noise(0.04, { volume: 0.18, filter: 3800, delay: 0.09 });
    noise(0.5, { volume: 0.12, filter: 900, delay: 0.16 });
  },
  // A long, calm breath out
  exhale() {
    noise(2.2, { volume: 0.16, filter: 600 });
    noise(1.8, { volume: 0.08, filter: 1400, delay: 0.15 });
  },
  // A new chat message: a soft "pop"
  chat() {
    tone(660, 990, 0.08, { type: 'sine', volume: 0.07 });
  },
  roundStart() {
    tone(392, 587, 0.14, { type: 'triangle', volume: 0.08 });
  },
  gameWin() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.28, { type: 'triangle', volume: 0.12, delay: i * 0.11 }));
  },
};

// Sounds of the flag quiz: faster and clearer than in rock-paper-scissors
export const flagFx = {
  // The countdown: 3, 2, 1 lower, the last one higher
  countdown(final: boolean) {
    tone(final ? 880 : 523, final ? 880 : 523, final ? 0.32 : 0.14, { type: 'square', volume: 0.07 });
    if (final) tone(1320, 1320, 0.28, { type: 'triangle', volume: 0.05, delay: 0.02 });
  },
  // A new flag appears: a rising whoosh
  whoosh() {
    noise(0.22, { volume: 0.09, filter: 3200 });
    tone(260, 820, 0.16, { type: 'sine', volume: 0.05 });
  },
  // The answer is locked: a sharp click
  lock() {
    tone(1500, 900, 0.05, { type: 'square', volume: 0.06 });
    noise(0.03, { volume: 0.08, filter: 5000 });
  },
  // Correct: a rising chord that goes up with the streak (one step per answer)
  correct(streak: number) {
    const shift = Math.pow(2, Math.min(Math.max(streak - 1, 0), 7) / 12);
    [523, 659, 784, 1047].forEach((f, i) => tone(f * shift, f * shift, 0.16, { type: 'triangle', volume: 0.11, delay: i * 0.055 }));
    if (streak >= 3) tone(2093 * shift, 2093 * shift, 0.25, { type: 'sine', volume: 0.05, delay: 0.24 });
  },
  // Almost: two equal tones
  half() {
    tone(587, 587, 0.12, { type: 'triangle', volume: 0.09 });
    tone(587, 523, 0.18, { type: 'triangle', volume: 0.08, delay: 0.13 });
  },
  // Wrong, or out of time: a low buzz
  wrong() {
    tone(190, 110, 0.32, { type: 'sawtooth', volume: 0.06 });
    tone(140, 90, 0.32, { type: 'square', volume: 0.04 });
  },
  // The last seconds: a heartbeat (two low thuds)
  heartbeat(last: boolean) {
    tone(90, 50, 0.12, { type: 'sine', volume: last ? 0.4 : 0.3 });
    tone(80, 45, 0.12, { type: 'sine', volume: last ? 0.3 : 0.22, delay: 0.16 });
    tone(last ? 1175 : 880, last ? 1175 : 880, 0.05, { type: 'square', volume: 0.035 });
  },
};

// Reactions of the crowd to the situation
export const crowdFx = {
  // Winning a round: a random reaction. The own win gets a bigger one, and a winning streak makes it grow.
  roundWin(streak: number) {
    const boost = Math.min(Math.max(streak - 1, 0), 3);
    void playCrowd(randomCheer(), { volume: 0.55 + boost * 0.1, rate: vary() });
    // From the third win in a row the crowd gets excited: a second reaction on top
    if (streak >= 3) void playCrowd(randomCheer(), { volume: 0.4, delay: 0.35, rate: vary() });
  },
  // Someone else won the round: the crowd still reacts, but more quietly
  otherWin() {
    void playCrowd(randomCheer(), { volume: 0.32, rate: vary(), maxSeconds: 2.6 });
  },
  // Winning the game: a clearly bigger reaction than for a round, but short and controlled
  gameWin() {
    void playCrowd('applause', { volume: 0.55, maxSeconds: 4.2 });
    void playCrowd('cheer1', { volume: 0.6, delay: 0.1 });
  },
  // Something went well in the middle of a game
  cheer(volume: number) {
    void playCrowd(randomCheer(), { volume, rate: vary() });
  },
  // Losing the game: short, polite applause for the winner
  gameLose() {
    void playCrowd('applause', { volume: 0.28, maxSeconds: 3 });
  },
};
