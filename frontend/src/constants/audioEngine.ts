// The shared sound engine: one AudioContext, separate channels for music and effects, and the user's volume
// settings. Browsers allow sound only after the first touch.

export interface AudioSettings {
  muted: boolean;
  music: number; // 0–1
  sfx: number; // 0–1
  voice: number; // 0–1, the host of the trivia show
}

const SETTINGS_KEY = 'kpsl-audio';
const DEFAULTS: AudioSettings = { muted: false, music: 0.6, sfx: 0.9, voice: 1 };

function readSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    // The old mute setting is moved to the new form
    const legacyMuted = localStorage.getItem('kpsl-muted') === '1';
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS, muted: legacyMuted };
  } catch {
    return { ...DEFAULTS };
  }
}

let settings = readSettings();
const listeners = new Set<() => void>();

export function getAudioSettings() {
  return settings;
}

export function subscribeAudioSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function updateAudioSettings(change: Partial<AudioSettings>) {
  settings = { ...settings, ...change };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // No storage: the setting lasts only for this visit
  }
  applyVolumes();
  listeners.forEach(l => l());
}

// ---------- Audio graph ----------
// music → ducking (duck) → pause filter → music volume ┐
// effects → effects volume ────────────────────────────┤
// voice of the trivia host → voice volume ─────────────┴→ main volume → speakers
let ctx: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let duckGain: GainNode;
let pauseFilter: BiquadFilterNode;
let pauseGain: GainNode;
let sfxBus: GainNode;
let voiceBus: GainNode;
// Whether the page was in the background (e.g. the user left Safari): the sound is then rebuilt
let wasHidden = false;
const recreateListeners = new Set<() => void>();
// iPhone/iPad (including iPadOS, which introduces itself as a Mac)
const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// A control that feels more even to the ear: the slider value is raised to a power, so that small values can
// be told apart too
const curve = (v: number) => v * v;

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(settings.muted ? 0 : 1, t, 0.05);
  // Music is background: even the full value leaves room for the effects and the crowd
  musicBus.gain.setTargetAtTime(curve(settings.music) * 0.55, t, 0.05);
  sfxBus.gain.setTargetAtTime(curve(settings.sfx), t, 0.05);
  voiceBus.gain.setTargetAtTime(curve(settings.voice), t, 0.05);
}

function buildGraph() {
  ctx = new AudioContext();
  master = ctx.createGain();
  master.connect(ctx.destination);
  musicBus = ctx.createGain();
  duckGain = ctx.createGain();
  pauseFilter = ctx.createBiquadFilter();
  pauseFilter.type = 'lowpass';
  pauseFilter.frequency.value = 20000;
  pauseGain = ctx.createGain();
  duckGain.connect(pauseFilter).connect(pauseGain).connect(musicBus).connect(master);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  voiceBus = ctx.createGain();
  voiceBus.connect(master);
  applyVolumes();
}

// When Safari has been in the background, iOS may leave the sound mute even if it "wakes up". The surest fix:
// the old audio system is closed and a new one is created from a touch by the user.
function recreate() {
  try { void ctx?.close(); } catch { /* already closed */ }
  ctx = null;
  buildGraph();
  wasHidden = false;
  recreateListeners.forEach(l => l());
}

// Tells that the audio system was created again (the music is restarted)
export function onAudioRecreated(listener: () => void) {
  recreateListeners.add(listener);
}

// Called from a touch by the user: wakes up or rebuilds the sound when needed
function handleGesture() {
  if (!ctx || document.hidden) return;
  if (wasHidden || ctx.state === 'closed') recreate();
  else if (ctx.state !== 'running') void ctx.resume().catch(() => {});
}

// The sound is faded out softly before it is stopped. If it is cut in the middle of a waveform, the speaker
// clicks or beeps (e.g. when the app is closed on a phone).
const FADE_OUT_SECONDS = 0.08;
let suspendTimer: ReturnType<typeof setTimeout> | undefined;

function fadeOutAndSuspend() {
  if (!ctx || ctx.state === 'closed') return;
  const t = ctx.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setValueAtTime(master.gain.value, t);
  master.gain.linearRampToValueAtTime(0, t + FADE_OUT_SECONDS);
  clearTimeout(suspendTimer);
  // Stopped only after the fade. If the browser freezes the page before that, the sound is already silent.
  suspendTimer = setTimeout(() => { if (document.hidden) void ctx?.suspend().catch(() => {}); }, FADE_OUT_SECONDS * 1000 + 40);
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) {
    // No needless battery use in the background
    wasHidden = true;
    fadeOutAndSuspend();
  } else {
    clearTimeout(suspendTimer);
    // The sound returns softly to the level it had before
    applyVolumes();
    // In desktop browsers waking up works at once. On iOS a sound that "woke up" may still be mute, so there
    // the next touch always rebuilds it.
    if (!IS_IOS) void ctx.resume().then(() => { if (ctx?.state === 'running') wasHidden = false; }).catch(() => {});
  }
});

// The page is closed or moves to the browser's cache: the same soft fade
window.addEventListener('pagehide', fadeOutAndSuspend);
// Back from the browser's cache (the back button): the sound returns
window.addEventListener('pageshow', (e) => { if (e.persisted && ctx && !document.hidden) { clearTimeout(suspendTimer); applyVolumes(); } });

export function getAudioContext(): AudioContext | null {
  try {
    if (!ctx) buildGraph();
    else if (ctx.state === 'suspended' && !document.hidden && !wasHidden) void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

// The target of the effects; null if they are muted (no needless work)
export function sfxOutput(): AudioNode | null {
  if (settings.muted || settings.sfx === 0) return null;
  return getAudioContext() ? sfxBus : null;
}

// The target of the music sources
export function musicOutput(): AudioNode | null {
  return getAudioContext() ? duckGain : null;
}

// All three channels for the trivia studio, which makes its music and effects itself (studio/sound.ts)
export function studioOutputs(): { a: AudioContext; music: AudioNode; sfx: AudioNode; voice: AudioNode } | null {
  const a = getAudioContext();
  return a && { a, music: duckGain, sfx: sfxBus, voice: voiceBus };
}

// The music ducks for a moment (e.g. the reveal and applause), then returns softly
export function duckMusic(level: number, holdSeconds: number) {
  const a = getAudioContext();
  if (!a) return;
  const t = a.currentTime;
  duckGain.gain.cancelScheduledValues(t);
  duckGain.gain.setTargetAtTime(level, t, 0.08);
  duckGain.gain.setTargetAtTime(1, t + holdSeconds, 0.6);
}

// During a pause the music gets a little quieter and sounds softer (but not too muffled)
export function setMusicMuffled(muffled: boolean) {
  const a = getAudioContext();
  if (!a) return;
  pauseFilter.frequency.setTargetAtTime(muffled ? 1800 : 20000, a.currentTime, 0.25);
  pauseGain.gain.setTargetAtTime(muffled ? 0.7 : 1, a.currentTime, 0.25);
}

// The silent switch of an iPhone would otherwise mute the sound of the browser; the game's own mute controls
// it
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: string } };
try {
  const session = (navigator as NavigatorWithAudioSession).audioSession;
  if (session) session.type = 'playback';
} catch {
  // Not supported (browsers other than Safari): no effect
}

// iOS accepts unlocking the sound only when the finger is lifted (touchend/click), not at the start of a
// touch. These are listened to all the time, so that the sound also wakes up after an interruption.
const GESTURES = ['touchend', 'click', 'keydown'] as const;
GESTURES.forEach(ev => window.addEventListener(ev, handleGesture, { capture: true, passive: true }));

// The first touch unlocks the sound (browsers block autoplay)
export function unlockAudioOnFirstGesture(onUnlock: () => void) {
  const handler = () => {
    if (!getAudioContext()) return;
    GESTURES.forEach(ev => window.removeEventListener(ev, handler, true));
    onUnlock();
  };
  GESTURES.forEach(ev => window.addEventListener(ev, handler, { capture: true, passive: true }));
}
