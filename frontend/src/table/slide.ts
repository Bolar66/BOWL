import * as THREE from 'three';
import { PHYSICS, STEP, step, TABLE, worthOf, type Stone, type Team, type Tell } from '../../../shared/shuffleboard';
import { toward } from '../studio/parts';
import type { Cue } from './camera';
import type { Effects } from './effects';
import type { Hud } from './hud';
import { clamp, TEAM_COLORS, type Piece } from './places';
import { sound } from './sound';

// Shows a throw in the time of the picture. The count goes in even steps, and the time slows down at the edge, after a
// hard hit and in a replay.

const { end: END } = TABLE;
// The first part of a throw by the other player is shown a little faster. The turn comes back sooner, and in a game with a
// friend both see the end at about the same moment, although the throw has first travelled over the network.
export const QUICK = 1.45;
const QUICK_UNTIL = 17;
export const SLOW = 0.4;
// So many steps before the hit begins a replay
export const BEFORE = 60;

export const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* not on this device */ } };

interface Slide { stones: Piece[]; live: Piece | null; quick: boolean; tell: Tell; done: () => void }

export function createSlides({ cue, effects, hud, calm, busy }: {
  cue: Cue;
  effects: Effects;
  hud: Hud;
  calm: boolean;
  // Somebody still watches a weight that falls
  busy: () => boolean;
}) {
  let slide: Slide | null = null;
  // The time that is left over from the last step
  let left = 0;
  let pace = 1;
  let zone = 0;
  let slammed = false;
  let beat = 0;

  const paceOf = ({ live, quick }: Slide) => {
    const { replay, drama } = cue;
    if (replay) return replay.steps < BEFORE + 30 || replay.steps > replay.end - 40 ? SLOW : replay.end > BEFORE + 170 ? 1 : 0.65;
    if (drama?.on) return drama.pace;
    return quick && live && live.y < QUICK_UNTIL ? QUICK : 1;
  };

  // The weight creeps towards the edge: the time slows down and the heart beats
  function creep(real: number) {
    const { drama } = cue;
    if (!drama) return;
    const { star } = drama;
    const speed = Math.hypot(star.vx, star.vy);
    const far = END - star.y;
    const on = star.state === 'in' && speed > 0.02 && speed < 3.3 && far < 2.4;
    if (on && !drama.on) {
      drama.on = true;
      beat = 0;
      cue.near = { x: star.x, y: star.y, dive: drama.dive };
      hud.set({ tense: true });
      sound.ooh(0.3);
    }
    if (!drama.on) return;
    if (star.state === 'in' && cue.near) {
      cue.near.x = star.x + star.vx * left;
      cue.near.y = star.y + star.vy * left;
    }
    const k = clamp((far - 0.2) / 1.7, 0, 1);
    beat -= real;
    if (beat <= 0) {
      sound.heart(1.1 - k * 0.5);
      buzz(10);
      beat = 0.4 + 0.22 * k;
    }
    if (!on) {
      cue.drama = null;
      hud.set({ tense: false });
    }
  }
  // A replay first waits where the weights meet, and then goes with those that fall
  function followReplay(real: number) {
    const { replay } = cue;
    if (!replay || replay.steps < BEFORE + 6) return;
    const { stars } = replay;
    const x = stars.reduce((n, s) => n + s.x, 0) / stars.length;
    const y = stars.reduce((n, s) => n + s.y, 0) / stars.length;
    const wide = Math.max(...stars.map(s => Math.hypot(s.x - x, s.y - y)));
    replay.x = toward(replay.x, clamp(x, -2.1, 2.1), 3.6, real);
    replay.y = toward(replay.y, Math.min(y, END + 0.3), 3.6, real);
    replay.wide = toward(replay.wide, wide, 3.6, real);
  }
  function drawWeights({ stones }: Slide, dt: number) {
    let top = 0;
    // The picture shows also the time that has gone since the last step, or slow motion would jerk. A weight that bends to
    // the right turns to the left.
    for (const s of stones) {
      if (s.state !== 'in') continue;
      const speed = Math.hypot(s.vx, s.vy);
      top = Math.max(top, speed);
      s.mesh.position.set(s.x + s.vx * left, 0, -(s.y + s.vy * left));
      s.mesh.rotation.y += s.spin * dt;
      if (speed && !cue.replay) {
        s.trail ??= effects.trail(TEAM_COLORS[s.team]);
        s.trail.add(s.x, s.y);
      }
      if (speed > 2.5 && Math.random() < speed * dt * 5) effects.spray(s.x, s.y, s.vx, s.vy);
    }
    sound.slide(top * 0.6);
  }
  // Every line that the weight passes lights up and rings a higher note
  function passLines({ live }: Slide) {
    if (!live || cue.replay || live.state !== 'in') return;
    const now = Math.min(3, worthOf(live));
    if (now <= zone) return;
    zone = now;
    effects.glow(zone, 0.5);
    sound.line(zone);
  }

  return {
    get pace() { return pace; },
    get running() { return slide !== null; },
    // startPace: a throw begins at the speed at which the hand let go of it
    show(stones: Piece[], live: Piece | null, { quick = false, startPace = 1 }, tell: Tell) {
      zone = 0;
      slammed = false;
      left = 0;
      pace = startPace;
      return new Promise<void>(done => { slide = { stones, live, quick, tell, done }; });
    },
    // The look and the sound of a hit
    hit(a: Stone, b: Stone, force: number) {
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      const k = Math.min(1, force / 6);
      if (force > 0.04) sound.metal(force / 5);
      if (force <= 0.5) return;
      effects.dust(x, y, 8 + Math.round(k * 34), 1.6 + k * 4.4);
      effects.dust(x, y, Math.round(k * 16), 3 + k * 5, '#D4FF3A');
      effects.ring(x, y, cue.replay ? 0.9 : 1 + k * 2.2);
      buzz(8 + k * 22);
      if (calm || cue.replay) return;
      cue.shake = Math.max(cue.shake, k * 0.15);
      // The first hard hit of a throw holds the time for a moment
      if (force > 2 && !slammed) { slammed = true; pace = Math.min(pace, cue.drama ? 0.5 : 0.22); }
    },
    clear() {
      slide = null;
      cue.drama = cue.replay = null;
      sound.slide(0);
      hud.set({ tense: false });
    },
    // Returns how much time the table has lived in this picture
    update(real: number): number {
      if (!slide) { pace = 1; return real; }
      const { drama, replay } = cue;
      if (drama?.on) drama.pace = Math.min(drama.pace, 0.4 + 0.6 * clamp((END - drama.star.y - 0.15) / 1.4, 0, 1));
      pace = toward(pace, paceOf(slide), 9, real);
      const dt = real * pace;
      left += dt;
      let moving = true;
      while (left >= STEP && moving) {
        moving = step(slide.stones, slide.tell);
        left -= STEP;
        if (replay) replay.steps++;
      }
      drawWeights(slide, dt);
      passLines(slide);
      creep(real);
      if (replay) {
        followReplay(real);
        if (replay.skip || replay.steps >= replay.end) moving = false;
      }
      if (!moving && (replay || !busy())) {
        const { done } = slide;
        slide = null;
        sound.slide(0);
        hud.set({ tense: false });
        done();
      }
      return dt;
    },
  };
}

// Where a weight lies in the gutter, when nobody saw it fall
export function inGutter({ x, y }: Stone, deep: number) {
  const out = PHYSICS.size + 0.1;
  const beside = Math.abs(x) > TABLE.side;
  return new THREE.Vector3(beside ? Math.sign(x) * (TABLE.side + out) : x, deep, beside ? -Math.min(y, END) : -(END + out));
}

export const teamColor = (team: Team) => TEAM_COLORS[team];
