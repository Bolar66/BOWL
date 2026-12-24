import * as THREE from 'three';
import {
  PHYSICS, PLACE, speedFor, SPINS, step, stoneOf, stopsAt, TABLE, throwOf, type Shot,
} from '../../../shared/shuffleboard';
import type { Effects } from './effects';
import type { Hud } from './hud';
import { clamp, START } from './places';
import { sound } from './sound';
import type { Timeline } from './timeline';

// The hand of the player. There are two ways to throw, and both work without a setting: a push forward with a finger or the
// mouse, and a pull back that shows the path. With a keyboard the arrows aim and Enter throws.

// How far the weight goes comes from the speed of the finger on the glass alone, and not from where it lets go. The
// distance grows more slowly than the speed, so that a finger is exact enough.
const EVEN = 0.9;
const POWER = 0.35;
const STEEPEST_PUSH = 0.17;
const STEEPEST_PULL = 0.2;
// This many pixels back begin a pull
const PULL = 14;
// How far the shortest pull goes, and how much further the longest
const [SHORTEST, FURTHER] = [17, 15];
// The hand goes this far back with the weight
const BACK = 0.9;
// The weights that would not even pass the first line are not throws
const TOO_WEAK = TABLE.one + 0.6;
const DOTS = 24;
const AIM_EVERY_MS = 90;

const touch = window.matchMedia('(pointer: coarse)').matches;
export const HOW: readonly [string, string] = touch ? ['Flick it forward', 'Or pull back to aim, and let go'] : ['Pull back and let go', 'Or flick it forward'];
// The other way, told once the first one is known
export const OTHER_WAY = touch ? 'You can also pull back to aim' : 'You can also flick it forward';

interface Moment { t: number; x: number; y: number; up: number }
interface Hold { at: { x: number; y: number }; x: number; y: number; px: number; py: number; back: boolean; tick: number; trail: Moment[] }

// The weight that is thrown next, also when it is the turn of the other player
export interface Ready { mesh: THREE.Group | null; x: number; y: number; bornAt: number; landed: boolean }

export interface AimOptions {
  // The whole game listens to the finger, and not only the weight. The buttons keep their own touches.
  area: HTMLElement;
  gauge: HTMLElement;
  demo: HTMLElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  effects: Effects;
  hud: Hud;
  timeline: Timeline;
  calm: boolean;
  onScreen: (place: THREE.Vector3) => { x: number; y: number };
  // False when the time has run out or there is no connection
  allowed: () => boolean;
  moved: (x: number, y: number) => void;
  say: (text: string, small?: string) => void;
  quiet: () => void;
  // A tap when there is nothing to throw
  tapped: () => void;
}

// How high a place is on the gauge, in per cent
export const onGauge = (y: number) => clamp(((y - 11) / 20.5) * 100, 0, 100);

export function createAim(o: AimOptions) {
  const { area, scene, camera, effects, hud, timeline, calm } = o;
  const ready: Ready = { mesh: null, x: 0, y: START, bornAt: 0, landed: true };
  let answer: ((shot: Shot) => void) | null = null;
  let hold: Hold | null = null;
  let pulled: Shot | null = null;
  // The hand shows how to throw until the first throw has gone well
  let learning = true;
  // With a keyboard: how hard (0–1) and in which direction
  let keys: { power: number; slope: number } | null = null;
  let toldAt = -Infinity;

  // ---------- The path and the gauge ----------
  const dots = Array.from({ length: DOTS }, (_, i) => {
    const shape = new THREE.CircleGeometry(0.085 * (1 - (i / DOTS) * 0.4), 20).rotateX(-Math.PI / 2);
    const dot = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: '#1B1D14', transparent: true }));
    dot.visible = false;
    scene.add(dot);
    return dot;
  });
  const pointer = new THREE.Mesh(
    new THREE.RingGeometry(PHYSICS.size * 1.15, PHYSICS.size * 1.42, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#D4FF3A', transparent: true, depthWrite: false, toneMapped: false }),
  );
  pointer.visible = false;
  scene.add(pointer);
  let path: [number, number][] = [];
  function showPath(shot: Shot) {
    const s = stoneOf(0, shot);
    const alone = [s];
    path = [];
    let next = s.y + 0.4;
    while (path.length < 118 && step(alone) && s.state === 'in') {
      if (s.y < next) continue;
      path.push([s.x, s.y]);
      next += 0.09;
    }
  }
  const setGauge = (speed: number, from = ready.y) => { o.gauge.style.bottom = `${speed ? onGauge(stopsAt(speed, from)) : 0}%`; };

  function show() { ready.mesh?.position.set(ready.x, ready.mesh.position.y, -ready.y); }
  function tell(now = false) {
    if (!now && timeline.now() - toldAt < AIM_EVERY_MS) return;
    toldAt = timeline.now();
    o.moved(ready.x, ready.y);
  }
  // The weight goes back to its place
  function release() {
    hold = null;
    pulled = null;
    keys = null;
    path = [];
    setGauge(0);
    ready.y = START;
    show();
    tell(true);
  }
  function send(shot: Shot) {
    const done = answer;
    if (!done) return;
    if (!o.allowed()) { release(); return; }
    learning = false;
    stop();
    done(shot);
  }
  function stop() {
    answer = null;
    hold = null;
    pulled = null;
    keys = null;
    path = [];
    hud.set({ throwing: false });
  }

  // ---------- A finger or the mouse ----------
  const ray = new THREE.Raycaster();
  const flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  const spot = new THREE.Vector3();
  function onTable(e: PointerEvent) {
    const r = area.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    return ray.ray.intersectPlane(flat, spot) ? { x: spot.x, y: -spot.z } : null;
  }
  // A hand slows down a little before it lets go, so the fastest moment of the last bit counts
  function speedOfHand(trail: readonly Moment[]) {
    const last = trail[trail.length - 1]!;
    let [finger, slope] = [0, 0];
    for (let i = trail.length - 1; i > 0 && last.t - trail[i]!.t <= 150; i--) {
      const e = trail[i]!;
      let from = i;
      while (from > 0 && e.t - trail[from]!.t < 45) from--;
      const f = trail[from]!;
      const seconds = (e.t - f.t) / 1000;
      if (seconds < 0.012) continue;
      const speed = (f.up - e.up) / area.clientHeight / seconds;
      if (speed > finger) { finger = speed; slope = (e.x - f.x) / Math.max(0.05, e.y - f.y); }
    }
    if (finger <= 0) return null;
    const reach = START + (TABLE.two + 0.7 - START) * (finger / EVEN) ** POWER;
    const speed = Math.min(PHYSICS.top, speedFor(Math.max(1, reach - last.y)));
    slope = clamp(slope * 0.45, -STEEPEST_PUSH, STEEPEST_PUSH);
    const n = Math.hypot(1, slope);
    return { vx: (speed * slope) / n, vy: speed / n, speed, reach };
  }
  // The throw of a pull: k = how hard, from 0 to 1
  function pullTo(x: number, y: number, k: number, slope: number) {
    const speed = speedFor(SHORTEST + k * FURTHER - y);
    const n = Math.hypot(1, slope);
    pulled = throwOf(x, y, (speed * slope) / n, speed / n, hud.get().spin);
    ready.x = x;
    ready.y = y - k * BACK;
    show();
    showPath(pulled);
    setGauge(speed, y);
    tell();
  }
  function letGo(h: Hold) {
    const v = speedOfHand(h.trail);
    if (v && v.reach >= TOO_WEAK) { send(throwOf(ready.x, ready.y, v.vx, v.vy, hud.get().spin)); return; }
    // The weight comes back, and the game tells what to do
    const moved = Math.max(...h.trail.map(p => h.trail[0]!.up - p.up)) / area.clientHeight;
    const placed = Math.abs(ready.x - h.x) >= 0.1;
    if (moved >= 0.03) o.say(v ? 'Faster! Give it a flick' : 'Let go while it moves', 'Or pull back to aim');
    else if (!placed) o.say(...HOW);
    if (!placed) learning = true;
    release();
  }
  const down = (e: PointerEvent) => {
    if ((e.target as Element).closest('button, input, a')) return;
    if (!answer) { o.tapped(); return; }
    const at = onTable(e);
    if (!at || hold || !o.allowed()) return;
    e.preventDefault();
    if (keys) release();
    ready.bornAt = -Infinity;
    ready.landed = true;
    sound.take();
    try { area.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
    hold = { at, x: ready.x, y: ready.y, px: e.clientX, py: e.clientY, back: false, tick: 0, trail: [{ t: e.timeStamp, x: ready.x, y: ready.y, up: e.clientY }] };
  };
  const move = (e: PointerEvent) => {
    if (!hold || !answer) return;
    const h = hold;
    const dx = e.clientX - h.px;
    const dy = e.clientY - h.py;
    const moment: Moment = { t: e.timeStamp, x: ready.x, y: ready.y, up: e.clientY };
    h.trail.push(moment);
    if (h.trail.length > 90) h.trail.shift();
    if (dy > PULL) {
      const k = Math.min(1, (Math.hypot(dx, dy) - PULL) / (area.clientHeight * 0.2));
      if (!h.back) o.quiet();
      if (Math.floor(k * 14) !== h.tick) { h.tick = Math.floor(k * 14); sound.pull(k); }
      h.back = true;
      pullTo(h.x, h.y, k, clamp((-dx / dy) * 0.16, -STEEPEST_PULL, STEEPEST_PULL));
      return;
    }
    if (h.back) { h.back = false; pulled = null; path = []; setGauge(0); }
    const at = onTable(e);
    if (!at) return;
    ready.x = clamp(h.x + at.x - h.at.x, -PLACE.side, PLACE.side);
    ready.y = Math.max(0.6, h.y + at.y - h.at.y);
    moment.x = ready.x;
    moment.y = ready.y;
    const v = speedOfHand(h.trail);
    if (v) setGauge(v.speed);
    tell();
    if (ready.y >= TABLE.foul) { ready.y = TABLE.foul; letGo(h); return; }
    show();
  };
  const up = (e: PointerEvent) => {
    if (!hold || !answer) return;
    const h = hold;
    if (h.back && pulled) { ready.y = h.y; send(pulled); return; }
    h.trail.push({ t: e.timeStamp, x: ready.x, y: ready.y, up: e.clientY });
    letGo(h);
  };
  const cancel = () => { if (hold) release(); };

  // ---------- The keyboard ----------
  const key = (e: KeyboardEvent) => {
    const at = e.target as Element;
    if (!answer || hold || !o.allowed() || document.querySelector('[aria-modal="true"]') || at.closest('input:not([type="range"]), textarea')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      if (at.closest('button, a') || !pulled) return;
      e.preventDefault();
      ready.y = START;
      send(pulled);
      return;
    }
    const [side, more] = [{ ArrowLeft: -1, ArrowRight: 1 }[e.key] ?? 0, { ArrowDown: -1, ArrowUp: 1 }[e.key] ?? 0];
    // On the slider the arrows change the spin
    if ((!side && !more) || at.closest('input')) return;
    e.preventDefault();
    o.quiet();
    if (!keys) keys = { power: 0.5, slope: 0 };
    else keys.power = clamp(keys.power + more * 0.02, 0, 1);
    if (e.shiftKey) keys.slope = clamp(keys.slope + side * 0.01, -STEEPEST_PULL, STEEPEST_PULL);
    else ready.x = clamp(ready.x + side * 0.08, -PLACE.side, PLACE.side);
    if (more) sound.pull(keys.power);
    pullTo(ready.x, START, keys.power, keys.slope);
  };

  area.addEventListener('pointerdown', down);
  area.addEventListener('pointermove', move);
  area.addEventListener('pointerup', up);
  area.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key);

  // A new weight drops on the table and bounces once
  function dropHeight() {
    const t = (timeline.now() - ready.bornAt) / 1000;
    if (calm) return 0;
    const falling = 0.9 - 15 * t * t;
    if (falling > 0) return falling;
    if (!ready.landed) {
      ready.landed = true;
      sound.metal(0.16);
      effects.dust(ready.x, ready.y, 7, 0.9);
    }
    const u = t - 0.245;
    return u < 0.2 ? Math.max(0, 1.6 * u - 8 * u * u) : 0;
  }

  return {
    ready,
    get learning() { return learning; },
    get holding() { return hold !== null || keys !== null; },
    show,
    put(mesh: THREE.Group) {
      Object.assign(ready, { mesh, x: 0, y: START, bornAt: timeline.now(), landed: false });
      show();
    },
    // The weight leaves the hand
    take() {
      const { mesh } = ready;
      ready.mesh = null;
      return mesh;
    },
    // Lets the player throw
    ask() {
      setGauge(0);
      hud.set({ throwing: true });
      return new Promise<Shot>(done => { answer = done; });
    },
    stop,
    // A pause: what was in the hand goes back to its place
    cancel() { if (hold || keys) release(); },
    setSpin(spin: number) {
      hud.set({ spin: clamp(Math.round(spin), -SPINS, SPINS) });
      sound.spin();
      if (keys) pullTo(ready.x, START, keys.power, keys.slope);
    },
    update(seconds: number) {
      if (ready.mesh) ready.mesh.position.y = dropHeight();
      const wanting = !!answer && !hold && !keys && !!ready.mesh;
      pointer.visible = wanting;
      if (wanting) {
        const k = calm ? 0.3 : (seconds * 0.9) % 1;
        pointer.position.set(ready.x, 0.008, -ready.y);
        pointer.scale.setScalar(1 + k * 0.75);
        pointer.material.opacity = (1 - k) * 0.9;
      }
      // The dots run along the path
      dots.forEach((dot, i) => {
        const k = (i + (calm ? 0 : (seconds * 1.7) % 1)) * 4.9;
        const p = path[Math.floor(k)];
        dot.visible = !!p;
        if (!p) return;
        dot.position.set(p[0], 0.009, -p[1]);
        dot.material.opacity = 0.95 * Math.min(1, k / 5) * (1 - k / 122);
      });
      const helping = learning && wanting;
      o.demo.hidden = !helping;
      if (!helping) return;
      const { x, y } = o.onScreen(ready.mesh!.position);
      o.demo.style.transform = `translate(${x}px, ${y}px)`;
      o.demo.classList.toggle('back', !touch);
    },
    dispose() {
      area.removeEventListener('pointerdown', down);
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerup', up);
      area.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
    },
  };
}
