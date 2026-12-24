import { getAudioContext, getAudioSettings, musicOutput, onAudioRecreated, setMusicMuffled, subscribeAudioSettings, unlockAudioOnFirstGesture } from './audioEngine';
import { preloadCrowd } from './sound';

// Background music (CC0, OpenGameArt): calm lo-fi in the menus, more intense lo-fi techno in a game. The
// tracks are normalised to the same loudness (−20 LUFS), so the change does not jump. Browsers keep the files for a month:
// a track that changes needs a new file name.
export type MusicTrack = 'menu' | 'game';

const TRACKS: Record<MusicTrack, string> = {
  menu: '/music/menu-lofi-again-96.mp3',
  game: '/music/game-kuia-112.mp3',
};
const CROSSFADE_SECONDS = 1.6;

const buffers = new Map<MusicTrack, Promise<AudioBuffer | null>>();
let wanted: MusicTrack | null = null;
let playing: { track: MusicTrack; source: AudioBufferSourceNode; gain: GainNode } | null = null;
let unlocked = false;
// What a game will need soon
const soon = { music: false, crowd: false };

const musicIsOn = () => { const { muted, music } = getAudioSettings(); return !muted && music > 0; };

function load(track: MusicTrack): Promise<AudioBuffer | null> {
  let p = buffers.get(track);
  if (!p) {
    p = fetch(TRACKS[track])
      .then(r => r.arrayBuffer())
      .then(data => getAudioContext()!.decodeAudioData(data))
      // Tried again the next time that the track is wanted
      .catch(() => { buffers.delete(track); return null; });
    buffers.set(track, p);
  }
  return p;
}

// An MP3 file has silence added by the codec at the start and end: the loop is limited to the sound
function loopBounds(buffer: AudioBuffer): [number, number] {
  const data = buffer.getChannelData(0);
  const threshold = 0.0005;
  let start = 0;
  while (start < data.length && Math.abs(data[start]!) < threshold) start++;
  let end = data.length - 1;
  while (end > start && Math.abs(data[end]!) < threshold) end--;
  return [start / buffer.sampleRate, (end + 1) / buffer.sampleRate];
}

async function switchTo(track: MusicTrack | null) {
  const a = getAudioContext();
  const out = musicOutput();
  if (!a || !out) return;
  if (playing?.track === track) return;

  // The old track fades out
  if (playing) {
    const old = playing;
    playing = null;
    old.gain.gain.setTargetAtTime(0, a.currentTime, CROSSFADE_SECONDS / 4);
    old.source.stop(a.currentTime + CROSSFADE_SECONDS * 1.5);
  }
  // Somebody who has turned the music off does not download it
  if (!track || !musicIsOn()) return;

  const buffer = await load(track);
  // The wanted track may have changed during the load
  if (!buffer || wanted !== track || playing) return;

  const source = a.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const [loopStart, loopEnd] = loopBounds(buffer);
  source.loopStart = loopStart;
  source.loopEnd = loopEnd;
  const gain = a.createGain();
  gain.gain.setValueAtTime(0, a.currentTime);
  gain.gain.setTargetAtTime(1, a.currentTime, CROSSFADE_SECONDS / 4);
  source.connect(gain).connect(out);
  source.start(a.currentTime, loopStart);
  playing = { track, source, gain };
}

// Sets the track to play. It starts only after the user has touched the page.
export function setMusic(track: MusicTrack | null) {
  wanted = track;
  if (unlocked) void switchTo(track);
}

unlockAudioOnFirstGesture(() => {
  unlocked = true;
  void switchTo(wanted);
  loadSoon();
});
// The sounds may be turned on later
subscribeAudioSettings(() => {
  if (!unlocked) return;
  void switchTo(wanted);
  loadSoon();
});

function loadSoon() {
  const { muted, sfx } = getAudioSettings();
  if (soon.music && musicIsOn()) void load('game');
  if (soon.crowd && !muted && sfx > 0) preloadCrowd();
}

// The sounds of a game are loaded when the player is in its room, so that they are ready when the game starts, and a
// visit to the menus stays light. The trivia show and the shuffleboard have no music of their own here.
export function prepareSounds({ music }: { music: boolean }) {
  soon.crowd = true;
  if (music) soon.music = true;
  if (unlocked) loadSoon();
}

// Hidden surprise: the music slows down and fades for a moment, as if everything went into slow motion
export function setMusicHazy(hazy: boolean) {
  const a = getAudioContext();
  if (!a || !playing) return;
  playing.source.playbackRate.setTargetAtTime(hazy ? 0.82 : 1, a.currentTime, hazy ? 0.6 : 0.8);
  setMusicMuffled(hazy);
}

// The audio system was created again (back from Safari): the old player is mute, so a new one is started
onAudioRecreated(() => {
  playing = null;
  if (unlocked) void switchTo(wanted);
});
