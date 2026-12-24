import * as THREE from 'three';
import type { Frame } from './cue';
import { PAWN } from './contestants';
import { beam, BONE, drawing, glow, halo, LIME, mat, mesh, random, roundBox, toward } from './parts';
import { paintScreen, paintWipe, SCREEN_SIZE, type ScreenState } from './screen';
import { createSeason, seasonNow } from './seasons';

// The set of the studio: the floor, the big screen, the lights, the audience and the player's own podium

export const SCREEN = { w: 7.7, h: 3.37, y: 5.8, z: -6.6 };
const WIPE_MS = 420;
const CROWD_COLORS = ['#2c3223', '#363d2a', '#252c30', '#33292a', '#3e452f', '#2a2733'];
const CONFETTI_COLORS = [LIME, BONE, '#FFD977', '#6BB8FF', '#FF8A5C'];
const CONFETTI = 170;

const pickFrom = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;

// Reflections: a few soft lamps around the stage, seen in everything that shines
function addReflections(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#0d100a');
  const lamps: [string, number, [number, number, number], number, number][] = [
    ['#fff6dd', 9, [0, 6, 2], 6, 2.4], [LIME, 3.4, [-7, 2, 0], 2, 5], ['#7FB8FF', 3.4, [7, 2, 0], 2, 5], ['#ffffff', 2.2, [0, 2, 8], 7, 0.7],
  ];
  for (const [color, strength, at, w, h] of lamps) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    room.add(lamp);
  }
  const generator = new THREE.PMREMGenerator(renderer);
  scene.environment = generator.fromScene(room, 0.035).texture;
  scene.environmentIntensity = 0.75;
  generator.dispose();
}

function createBigScreen(scene: THREE.Scene, calm: boolean) {
  const picture = drawing(SCREEN_SIZE.w, SCREEN_SIZE.h, (g, w, h, s: ScreenState, next?: ScreenState, progress: number = 1) => {
    if (next) paintWipe(g, w, h, s, next, progress);
    else paintScreen(g, w, h, s);
  });
  picture.redraw({});
  mesh(roundBox(SCREEN.w + 0.3, SCREEN.h + 0.3, 0.3, 0.26), mat('#1A1E14', 0.35), scene, [0, SCREEN.y, SCREEN.z - 0.2], false);
  const light = halo(scene, LIME, [15, 8.5], 0.12, [0, SCREEN.y, SCREEN.z - 0.6]);
  mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: picture.texture, fog: false, transparent: true }), scene, [0, SCREEN.y, SCREEN.z + 0.02], false);
  for (const x of [-3.3, 3.3]) mesh(new THREE.CylinderGeometry(0.11, 0.11, 4.4, 12), mat('#23281C'), scene, [x, 1.8, SCREEN.z - 0.2], false);

  let shown: ScreenState = {};
  let wipe: { old: ScreenState; began: number } | null = null;
  return {
    light,
    // Changes the picture at once
    set(state: ScreenState) { wipe = null; shown = state; picture.redraw(state); },
    // Changes the picture with a wipe
    wipe(state: ScreenState) {
      if (calm) { this.set(state); return; }
      wipe = { old: shown, began: performance.now() };
      shown = state;
    },
    redraw() { if (!wipe) picture.redraw(shown); },
    update() {
      if (!wipe) return;
      const k = Math.min(1, (performance.now() - wipe.began) / WIPE_MS);
      picture.redraw(wipe.old, shown, k * k * (3 - 2 * k));
      if (k === 1) wipe = null;
    },
  };
}

// The audience: game pieces that sway to the music and jump when they cheer
function createAudience(scene: THREE.Scene) {
  const places: [number, number, number][] = [];
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 26; i++) {
      const x = (i - 12.5) * 0.74 + random(-0.1, 0.1);
      // The upper row is hidden behind the big screen in the middle
      if (Math.abs(x) > 3.6 || row < 3) places.push([x, 1.1 + row * 0.62, -6.9 - row * 0.72 + Math.abs(x) * 0.32]);
    }
  }
  const bodies = new THREE.InstancedMesh(new THREE.LatheGeometry(PAWN, 12), mat('#fff', 0.8), places.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 14, 10), mat('#fff', 0.8), places.length);
  const people = places.map((at, i) => {
    const color = new THREE.Color(pickFrom(CROWD_COLORS));
    bodies.setColorAt(i, color);
    heads.setColorAt(i, color);
    return { at, phase: random(0, 6) };
  });
  scene.add(bodies, heads);
  const matrix = new THREE.Matrix4();
  return ({ t, dt, pulse, cue }: Frame) => {
    cue.cheer = Math.max(0, cue.cheer - dt * 0.42);
    cue.wave += dt * 11;
    people.forEach(({ at: [x, y, z], phase }, i) => {
      const inWave = Math.max(0, 1 - Math.abs(x - cue.wave) / 1.7);
      const up = Math.abs(Math.sin(t * (6 + (i % 3)) + phase)) * 0.34 * Math.min(1, cue.cheer * 1.4) + pulse * 0.045 * (i % 2 ? 1 : 0.5) + inWave * inWave * 0.75;
      bodies.setMatrixAt(i, matrix.makeTranslation(x, y + up - 0.5, z));
      heads.setMatrixAt(i, matrix.makeTranslation(x, y + up + 0.42, z));
    });
    bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
  };
}

function createConfetti(scene: THREE.Scene, calm: boolean) {
  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.15), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), CONFETTI);
  const bits = Array.from({ length: CONFETTI }, (_, i) => {
    paper.setColorAt(i, new THREE.Color(pickFrom(CONFETTI_COLORS)));
    return { x: 0, y: HIDDEN, z: 0, vx: 0, vy: 0, vz: 0, r: 0 };
  });
  paper.frustumCulled = false;
  paper.visible = false;
  scene.add(paper);
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const angle = new THREE.Euler();
  const size = new THREE.Vector3(1, 1, 1);
  return {
    // Two cannons, one on each side of the stage
    fire(wide: boolean) {
      if (calm) return;
      bits.forEach((b, i) => {
        const side = i % 2 ? 1 : -1;
        Object.assign(b, {
          x: side * (wide ? 5.4 : 3.2), y: 0.4, z: random(-3, 0), vx: -side * random(0.6, 4.6), vy: random(6.5, 12), vz: random(-1, 2.6), r: random(0, 6),
        });
      });
    },
    update({ dt }: Frame) {
      paper.visible = bits.some(b => b.y > -2);
      if (!paper.visible) return;
      bits.forEach((b, i) => {
        b.vy = Math.max(-1.7, b.vy - 9.5 * dt);
        b.vx *= 1 - 0.9 * dt;
        b.vz *= 1 - 0.9 * dt;
        b.x += (b.vx + Math.sin(b.r) * 0.5) * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.r += dt * 5;
        paper.setMatrixAt(i, matrix.compose(at.set(b.x, b.y, b.z), turn.setFromEuler(angle.set(b.r, b.r * 0.7, i)), size));
      });
      paper.instanceMatrix.needsUpdate = true;
    },
  };
}
const HIDDEN = -9;

// The player's own podium with the leaderboard on it
function createOwnPodium(scene: THREE.Scene, board: THREE.Texture) {
  const group = new THREE.Group();
  scene.add(group);
  mesh(roundBox(2.1, 1.4, 0.5, 0.12), mat('#1A1E14', 0.6, { envMapIntensity: 0.3 }), group, [0, 0.7, 0]);
  const top = mesh(roundBox(2.2, 0.92, 0.09, 0.12), mat('#14170F', 0.6, { envMapIntensity: 0.35 }), group, [0, 1.63, 0.06]);
  top.rotation.x = -Math.PI / 2 + 0.74;
  const screen = mesh(new THREE.PlaneGeometry(2.04, 0.677), new THREE.MeshBasicMaterial({ map: board, transparent: true, fog: false }), top, [0, 0.02, 0.052], false);
  const lamp = mesh(new THREE.CapsuleGeometry(0.022, 1.9, 4, 12), glow(LIME), group, [0, 1.95, -0.31], false);
  lamp.rotation.z = Math.PI / 2;
  return { group, screen, setLamp: (on: boolean) => { lamp.material.color.set(on ? LIME : '#4B5241'); } };
}

export function createStageSet(scene: THREE.Scene, renderer: THREE.WebGLRenderer, ownBoard: THREE.Texture, calm: boolean) {
  addReflections(scene, renderer);
  scene.add(new THREE.HemisphereLight('#E8F0D0', '#1a1e13', 0.8));
  const key = new THREE.SpotLight('#FFF7E0', 190, 26, 0.62, 0.55, 1.7);
  key.position.set(1.5, 9.5, 6.5);
  key.target.position.set(0, 0.8, -1.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0006;
  key.shadow.radius = 5;
  scene.add(key, key.target);
  const rims = [[LIME, -5.5], ['#7FB8FF', 5.5]].map(([color, x]) => {
    const light = new THREE.PointLight(color as string, 26, 13, 1.8);
    light.position.set(x as number, 3.4, -0.6);
    scene.add(light);
    return light;
  });

  // The floor is the inside of a bowl seen from above: rings that light up towards the host
  const floor = drawing(1024, 1024, (g, w) => {
    const f = g.createRadialGradient(w / 2, w / 2, 60, w / 2, w / 2, w / 2);
    f.addColorStop(0, '#262C1B');
    f.addColorStop(0.45, '#161A10');
    f.addColorStop(1, '#0B0D08');
    g.fillStyle = f;
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < 9; i++) {
      const strong = i % 3 === 2;
      g.beginPath();
      g.arc(w / 2, w / 2, 70 + i * 50, 0, Math.PI * 2);
      g.lineWidth = strong ? 7 : 2;
      g.strokeStyle = strong ? '#4A5538' : '#2A3020';
      g.stroke();
    }
  });
  floor.redraw();
  mesh(new THREE.CircleGeometry(9.2, 72), new THREE.MeshStandardMaterial({ map: floor.texture, roughness: 0.5, metalness: 0.2 }), scene, [0, 0, -1.4], false).rotation.x = -Math.PI / 2;
  const ring = mesh(new THREE.TorusGeometry(1.75, 0.03, 8, 90), glow(LIME), scene, [0, 0.03, -1.4], false);
  ring.rotation.x = Math.PI / 2;
  halo(scene, LIME, [6.2, 6.2], 0.2, [0, 0.02, -1.4], true);

  // The studio sits in a huge bowl made of light
  const arcs = [5.5, 6.5, 7.5, 8.5].map((size, i) => {
    const arc = mesh(new THREE.TorusGeometry(size, 0.05, 6, 90, Math.PI), new THREE.MeshBasicMaterial({ color: LIME, fog: false }), scene, [0, 8.2, -9.6 - i * 0.25], false);
    arc.rotation.z = Math.PI;
    return arc;
  });
  const beams = [-5.4, -2.7, 2.7, 5.4].map((x, i) => {
    const b = beam(i % 3 ? BONE : LIME, 0.06, 1.25, 24);
    b.cone.position.set(x, 9, -5.2);
    scene.add(b.cone);
    return b;
  });

  const updateSeason = createSeason(scene, seasonNow(), calm);
  const screen = createBigScreen(scene, calm);
  const moveAudience = createAudience(scene);
  const confetti = createConfetti(scene, calm);
  const own = createOwnPodium(scene, ownBoard);

  return {
    screen,
    own,
    confetti,
    update(frame: Frame) {
      const { t, dt, pulse, cue: { view, tense } } = frame;
      moveAudience(frame);
      const { cheer } = frame.cue;
      beams.forEach(({ cone, strength }, i) => {
        cone.rotation.z = Math.sin(t * (0.35 + cheer * 1.6) + i * 1.7) * (0.2 + cheer * 0.2);
        strength.value = (tense ? 0.025 : 0.06) + cheer * 0.08;
      });
      key.intensity = toward(key.intensity, view === 'peek' ? 75 : tense ? 60 : 190 + pulse * 14, tense ? 3 : 7, dt);
      rims.forEach((light, i) => { light.intensity = 26 + cheer * 50 * Math.abs(Math.sin(t * 8 + i * 2)); });
      ring.scale.setScalar(1 + (tense ? Math.sin(t * 12) * 0.02 : pulse * 0.012));
      own.screen.visible = view === 'studio' || view === 'board' || view === 'screen';
      // Light runs along the bowl around the studio
      arcs.forEach((arc, i) => {
        const k = 0.1 + (0.16 * (Math.sin(t * (1.3 + cheer * 5) - i * 0.9) + 1)) / 2 + pulse * 0.07 + cheer * 0.3 * Math.abs(Math.sin(t * 7 - i));
        arc.material.color.set(LIME).multiplyScalar(tense ? 0.05 : k);
      });
      screen.light.material.opacity = tense ? 0.04 : 0.12 + cheer * 0.08 + pulse * 0.02;
      screen.update();
      confetti.update(frame);
      updateSeason(frame);
    },
  };
}
