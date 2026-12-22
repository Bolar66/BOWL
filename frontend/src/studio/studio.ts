import * as THREE from 'three';
import { createBalls } from './balls';
import { createBoards } from './boards';
import { createContestants, createSpotlight } from './contestants';
import { createCue, type Frame } from './cue';
import { createHost, HOST_PLACE } from './host';
import { forgetHaze, toward } from './parts';
import { beatAt } from './sound';
import { createStageSet, SCREEN } from './stageSet';

// The 3D studio of the trivia show, seen with the player's own eyes from behind their podium. This module owns the
// picture and the camera; what happens in the studio is decided in show.ts.

// The size of the leaderboard when it comes down in front of a phone
const DROPPED_SCALE = 1.27;
const LOW_HEIGHT = 520;
// The furthest that the head turns
const MOST_TURN = 0.62;

const { clamp } = THREE.MathUtils;

// Starts and stops softly, like a camera on a crane
function glide(now: THREE.Vector3, speed: THREE.Vector3, goal: THREE.Vector3, time: number, dt: number) {
  const o = 2 / time;
  const x = o * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  for (const axis of ['x', 'y', 'z'] as const) {
    const c = now[axis] - goal[axis];
    const s = (speed[axis] + o * c) * dt;
    speed[axis] = (speed[axis] - o * s) * e;
    now[axis] = goal[axis] + (c + s) * e;
  }
}

// Throws an error if the device cannot show 3D graphics
export function createStudio(container: HTMLElement, bubble: HTMLElement) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  forgetHaze();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'studio-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  container.prepend(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0A0C08');
  scene.fog = new THREE.Fog('#0A0C08', 13, 27);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60);

  const cue = createCue();
  const boards = createBoards(scene);
  const set = createStageSet(scene, renderer, boards.own, calm);
  const host = createHost(scene);
  const balls = createBalls(scene, host);
  const cast = createContestants(scene);
  const updateSpotlight = createSpotlight(scene);

  // ---------- The size of the picture ----------
  let [width, height] = [1, 1];
  let [wide, low] = [true, false];
  let baseFov = 50;
  // Half of the visible width at the distance of one, and how much further back a narrow phone stands
  let reach = 1;
  let back = 0;
  // How many pixels a panel covers at the bottom, and whether it is at the side (a low screen)
  let covered = 0;
  // How far a card in the left corner reaches from the edge (a wide screen)
  let left = 0;

  // Phones differ a lot: the picture gets a little coarser if the device cannot keep up
  let sharpness = Math.min(window.devicePixelRatio, 2);
  let slow = { ms: 0, pictures: 0 };
  // The latest cut. If it did not help, the phone only limits the pictures (an iPhone that saves its battery shows 30 a
  // second), and the picture is made sharp again for good.
  let cut: { mean: number; from: number } | null = null;
  let settled = false;
  function keepUp(ms: number) {
    // The page was in the background
    if (ms > 250 || settled) return;
    slow.ms += ms;
    if (++slow.pictures < 90) return;
    const mean = slow.ms / slow.pictures;
    slow = { ms: 0, pictures: 0 };
    if (mean <= 24) return;
    if (cut && mean > cut.mean * 0.92) {
      sharpness = cut.from;
      settled = true;
    } else if (sharpness > 0.8) {
      cut = { mean, from: sharpness };
      sharpness = Math.max(0.8, sharpness - 0.3);
    } else return;
    resize();
  }

  function resize() {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    wide = width / height > 1;
    low = height <= LOW_HEIGHT;
    renderer.setPixelRatio(sharpness);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    baseFov = wide ? 50 : Math.min(76, 58 + (height / width - 1) * 14);
    reach = Math.tan((baseFov * Math.PI) / 360) * camera.aspect;
    back = wide ? 0 : Math.max(0, 8.95 * (0.425 / reach - 1));
    set.own.group.position.set(0, 0.25, wide ? 4.3 : 4.5 + back);
    set.own.group.scale.set(wide ? 0.85 : 0.8, 0.85, 0.85);
    placeBoards();
    boards.setWide(wide);
  }
  // The leaderboard hangs above the big screen on a phone and stands beside it on a wide screen
  function placeBoards() {
    const side = Math.min(5.6, reach * 12 - 1.35);
    for (const [wall, sign] of [[boards.wallTall, 1], [boards.wallInfo, -1]] as const) {
      wall.visible = wide;
      wall.position.set(sign * side, 3.95, -4.7);
      wall.rotation.set(0, -sign * 0.42, 0);
      wall.scale.setScalar(1);
    }
    if (wide) boards.wallTall.position.y = 6 - boards.height / 2;
    boards.cables.forEach(c => { c.visible = !wide; });
    boards.wallFlat.visible = !wide;
    boards.wallFlat.position.set(0, SCREEN.y + 2.85, SCREEN.z);
  }

  // ---------- The camera ----------
  const eye = new THREE.Vector3(0, 6.5, 12);
  const aim = new THREE.Vector3(0, 2, -2);
  const eyeGoal = new THREE.Vector3();
  const aimGoal = new THREE.Vector3();
  const eyeSpeed = new THREE.Vector3();
  const aimSpeed = new THREE.Vector3();
  let turn = 0;
  let turnGoal = 0;
  let zoom = 0;
  // How many pixels the whole picture is moved, so that a card does not cover the host: up on a phone, and to the right
  // on a wide screen
  let lift = 0;
  let shift = 0;

  function lookAtDesk(z: number) {
    // The host stays in the middle of the free space, whatever the size of the answer panel
    const free = low ? { x: -0.55, y: 0.3 } : { x: 0, y: 1 - (56 + Math.max(120, height - covered)) / height };
    const from = z - 0.5;
    const pitch = Math.atan((1.75 - 2.9) / (from + 1.4)) - Math.atan(free.y * Math.tan((baseFov * Math.PI) / 360));
    const side = Math.atan(-free.x * reach);
    eyeGoal.set(0, 2.9, from);
    aimGoal.set(Math.sin(side) * Math.cos(pitch) * 6, 2.9 + Math.sin(pitch) * 6, from - Math.cos(side) * Math.cos(pitch) * 6);
  }

  function lookAtBoard() {
    if (wide) {
      const { x, y, z } = boards.wallTall.position;
      const distance = Math.max(4.4, (boards.height + 1.4) / 0.933);
      eyeGoal.set(x - 0.41 * distance, y - 0.1, z + 0.91 * distance);
      aimGoal.set(x - 0.7, y + 0.15, z);
      return;
    }
    // The whole board fits below the top bar
    const size = boards.height * DROPPED_SCALE;
    const middle = 3 + size / 2;
    const up = reach / camera.aspect;
    const distance = Math.max(1.88 / reach, size / (1.5 - (2 * covered) / height) / up);
    eyeGoal.set(0, middle, -3.6 + distance);
    aimGoal.set(0, middle + (size / up / distance > 1.2 ? 0.07 * up * distance : -0.35), -3.6);
  }

  function setGoals() {
    const z = 7.4 + back;
    const { view, focus } = cue;
    if (view === 'desk') lookAtDesk(z);
    else if (view === 'screen') {
      // On a phone the host is seen between the screen and a card
      const card = !wide && covered > 90;
      eyeGoal.set(0, 3.6, SCREEN.z + (wide ? 10.5 : (card ? 4.9 : 4.15) / reach));
      aimGoal.set(0, wide ? 5.1 : 4.9, -6);
    }
    else if (view === 'board') lookAtBoard();
    else if (view === 'host') { eyeGoal.set(0.4, 2.7, wide ? 2.6 : 3.7); aimGoal.set(0, wide ? 2 : 1.8, -1.4); }
    else if (view === 'peek') { const d = Math.max(3.3, 1.3 / reach); eyeGoal.set(0, 2.15 + 0.76 * d, -0.7 + 0.65 * d); aimGoal.set(0, 2.05, -0.75); }
    else if (view === 'juggle') { eyeGoal.set(0, 2.9, wide ? 4.9 : 6.1 + back); aimGoal.set(0, wide ? (low ? 1.95 : 2.8) : 2.6, -1.4); }
    else if (view === 'player' && focus) {
      const { position: { x, z: depth }, rotation, scale } = focus.group;
      const a = rotation.y * 0.7;
      const distance = a ? (wide ? 3.5 : 4.1) * scale.x : 2.95;
      eyeGoal.set(x + Math.sin(a) * distance, focus.home + 1.75, depth + Math.cos(a) * distance);
      aimGoal.set(x, focus.home + (wide ? 1.05 : 0.8), depth);
    } else {
      eyeGoal.set(0, 2.75, z);
      aimGoal.set(Math.sin(turn) * 9, wide ? 2.2 : 2.62, z - Math.cos(turn) * 9);
    }
  }

  function moveCamera({ t, dt }: Frame) {
    setGoals();
    turn = toward(turn, turnGoal, 9, dt);
    if (calm) { eye.copy(eyeGoal); aim.copy(aimGoal); }
    else { glide(eye, eyeSpeed, eyeGoal, 0.6, dt); glide(aim, aimSpeed, aimGoal, 0.52, dt); }
    camera.position.copy(eye);
    cue.shake = Math.max(0, cue.shake - dt * 2.4);
    if (!calm) {
      camera.position.y += Math.sin(t * 1.4) * 0.012 + Math.sin(t * 61) * cue.shake * 0.05;
      camera.position.x += Math.sin(t * 53) * cue.shake * 0.05;
    }
    camera.lookAt(aim);
    if (!calm) camera.rotation.z += Math.sin(t * 0.8) * 0.0025 + eyeSpeed.x * -0.004;
    // A slow zoom while everyone waits, and a push when something is revealed
    zoom = toward(zoom, cue.tense && !calm ? 0.13 : 0, cue.tense ? 1.1 : 7, dt);
    cue.kick = toward(cue.kick, 0, 6, dt);
    camera.fov = baseFov * (1 - zoom - (calm ? 0 : cue.kick));
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    makeRoom(dt);
  }

  // The leaderboard above the big screen still stays below the top bar
  function makeRoom(dt: number) {
    const roof = ((1 - point.set(0, SCREEN.y + 3.5, SCREEN.z).project(camera).y) / 2) * height + lift;
    const room = cue.view === 'board' ? covered : roof - 62;
    const goal = wide || cue.view === 'desk' ? 0 : clamp(covered / 2, 0, Math.max(0, room));
    lift = calm ? goal : toward(lift, goal, 5, dt);
    shift = calm ? left * 0.2 : toward(shift, left * 0.2, 5, dt);
    if (lift < 0.5 && shift < 0.5) camera.clearViewOffset();
    else camera.setViewOffset(width, height, -shift, lift, width, height);
  }

  // On a phone the tall leaderboard comes down on its cables
  const drop = { y: 0, v: 0 };
  function dropBoard({ t, dt }: Frame) {
    if (wide) return;
    const to = cue.view === 'board' ? 1 : 0;
    if (calm) drop.y = to;
    else { drop.v += ((to - drop.y) * 90 - drop.v * 13) * dt; drop.y += drop.v * dt; }
    const wall = boards.wallTall;
    wall.visible = drop.y > 0.02;
    wall.scale.setScalar(DROPPED_SCALE);
    wall.position.set(0, 3 + (boards.height * DROPPED_SCALE) / 2 + (1 - drop.y) * 9, -3.6);
    wall.rotation.set(calm ? 0 : drop.v * -0.02, 0, calm ? 0 : Math.sin(t * 1.3) * 0.006);
  }

  // ---------- The speech bubble ----------
  // It hangs below the host, or at the bottom when the host is not in the picture (also while the camera is still on its
  // way). When the big screen fills the picture, the host is low and the bubble is between the two. It is above the host also
  // when a tall answer panel would push it over the face.
  const said = { x: 0, y: 0, fresh: true, above: false };
  const point = new THREE.Vector3();
  function moveBubble(dt: number) {
    const onScreen = (up: number) => ((1 - point.set(0, HOST_PLACE.y + up, -0.7).project(camera).y) / 2) * height;
    const chin = onScreen(0.02) + 10;
    const free = cue.view === 'player' || cue.view === 'board' || point.z > 1 || Math.abs(point.x) > 1;
    bubble.classList.toggle('free', free);
    // On a low screen the answer panel is on the right, so the bubble has only the left side
    const beside = low && cue.view === 'desk';
    bubble.classList.toggle('beside', beside);
    bubble.style.maxWidth = left ? `${Math.min(560, width - left - 24)}px` : '';
    const [w, h] = [bubble.offsetWidth, bubble.offsetHeight];
    const lowest = height - h - (covered && !low ? covered + 14 : low ? covered + 10 : 18);
    const above = !free && (cue.view === 'screen' || chin > lowest + (said.above ? 20 : 45));
    said.above = above;
    bubble.classList.toggle('above', above);
    const x = clamp((free ? width : (point.x + 1) * width) / 2 - w / 2, left ? left + 12 : 10, Math.max(10, (beside ? width - Math.min(560, width * 0.62) - 12 : width) - w - 10));
    const y = free ? lowest - (cue.view === 'board' && !wide ? 0 : height * 0.06) : Math.max(low ? 10 : 62, above ? onScreen(1.62) - h - 12 : Math.min(lowest, chin));
    const k = said.fresh ? 1 : 1 - Math.exp(-dt * 12);
    said.fresh = false;
    said.x += (x - said.x) * k;
    said.y += (y - said.y) * k;
    bubble.style.transform = `translate(${said.x}px, ${said.y}px)`;
  }

  // ---------- One picture ----------
  let last = performance.now();
  let request = 0;
  function picture(now: number) {
    request = requestAnimationFrame(picture);
    keepUp(now - last);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const beat = beatAt(now);
    const frame: Frame = { now, t: now / 1000, dt, pulse: calm || beat === null ? 0 : Math.exp(-beat * 5), wide, low, calm, cue };
    moveCamera(frame);
    host.update(frame, balls.juggling());
    balls.update(frame);
    cast.update(frame);
    updateSpotlight(frame);
    dropBoard(frame);
    set.update(frame);
    moveBubble(dt);
    renderer.render(scene, camera);
  }

  // ---------- Looking around and catching balls ----------
  let onGrab: ((x: number, y: number) => void) | null = null;
  let drag: { x: number; turn: number } | null = null;
  const down = (e: PointerEvent) => {
    drag = { x: e.clientX, turn: turnGoal };
    canvas.setPointerCapture(e.pointerId);
    onGrab?.(e.clientX, e.clientY);
  };
  // A finger drags the studio sideways
  const move = (e: PointerEvent) => {
    if (drag) turnGoal = clamp(drag.turn - ((e.clientX - drag.x) / width) * (wide ? 1.1 : 0.9), -MOST_TURN, MOST_TURN);
  };
  const up = () => {
    drag = null;
    turnGoal = 0;
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  return {
    calm, cue, boards, set, host, balls, cast,
    get wide() { return wide; },
    // Behind another view the studio rests, so that it does not use the battery
    setActive(active: boolean) {
      cancelAnimationFrame(request);
      if (!active) return;
      resize();
      last = performance.now();
      request = requestAnimationFrame(picture);
    },
    // Where the player stands and catches things
    ownHand: () => new THREE.Vector3(0, 1.7, set.own.group.position.z - 0.2),
    // The boards change their size with the number of players
    placeBoards,
    // The answers and the choices are in a panel over the picture
    setCovered(bottom: number, side: number) { covered = bottom; left = side; },
    freshBubble() { said.fresh = true; },
    set onGrab(grab: ((x: number, y: number) => void) | null) { onGrab = grab; },
    // Where something is on the page, in pixels
    toPage(at: THREE.Vector3) {
      point.copy(at).project(camera);
      return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
    },
    dispose() {
      cancelAnimationFrame(request);
      observer.disconnect();
      scene.traverse(object => {
        const { geometry, material } = object as Partial<THREE.Mesh>;
        geometry?.dispose();
        for (const m of Array.isArray(material) ? material : material ? [material] : []) {
          (m as THREE.MeshBasicMaterial).map?.dispose();
          m.dispose();
        }
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;
