import * as THREE from 'three';
import type { Frame } from './cue';
import { BONE, drawing, hazeTexture, LIME, mesh, pick, random } from './parts';

// What is seen behind the studio at different times of the year. It is only decoration: nothing of the game depends on it.

export const SEASONS = ['christmas', 'newyear', 'winter', 'summer'] as const;
export type Season = (typeof SEASONS)[number];

export function seasonOf(date: Date): Season | null {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  if (day >= 1228 || day <= 106) return 'newyear';
  if (day >= 1201) return 'christmas';
  if (day <= 229) return 'winter';
  return day >= 601 && day <= 815 ? 'summer' : null;
}

// The address of a game may ask for another season (?season=summer), for showing them all
export function seasonNow(): Season | null {
  const asked = new URLSearchParams(window.location.search).get('season');
  return SEASONS.find(s => s === asked) ?? seasonOf(new Date());
}

type Update = (frame: Frame) => void;

// The sky is far behind the audience. Its lower half is hidden, so the horizon is a little above the middle.
const SKY = { w: 64, h: 34, y: 12, z: -18 };
const HORIZON = 0.72;

function skyPicture(season: Season) {
  const summer = season === 'summer';
  const picture = drawing(1024, 544, (g, w, h) => {
    const line = h * HORIZON;
    const f = g.createLinearGradient(0, 0, 0, line);
    const colors = summer ? ['#141d2e', '#2c3350', '#6b4a5f', '#b8694a', '#e39a55'] : ['#04060a', '#070b12', '#0b121b', '#111b24', '#17252c'];
    colors.forEach((color, i) => f.addColorStop(i / (colors.length - 1), color));
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
    if (summer) {
      // The sun of a white night only touches the horizon
      const sun = g.createRadialGradient(w * 0.33, line - 6, 6, w * 0.33, line - 6, 190);
      sun.addColorStop(0, 'rgba(255,226,160,.95)');
      sun.addColorStop(0.09, 'rgba(255,190,110,.75)');
      sun.addColorStop(1, 'rgba(255,150,90,0)');
      g.fillStyle = sun;
      g.fillRect(0, 0, w, line);
    } else {
      for (let i = 0; i < 230; i++) {
        g.fillStyle = `rgba(243,245,234,${random(0.15, 0.85)})`;
        g.beginPath();
        g.arc(random(0, w), random(0, line - 20), random(0.4, 1.25), 0, 7);
        g.fill();
      }
    }
    // A forest behind a lake, or behind snow
    for (const [color, high, step] of summer ? [['#4b3b41', 26, 9], ['#1c2119', 40, 12]] as const : [['#131d20', 26, 9], ['#090e0e', 42, 12]] as const) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, line + 4);
      for (let x = 0; x < w; x += step) {
        const top = line - high * (0.45 + 0.35 * Math.sin(x / 90 + high) + random(0, 0.35));
        g.lineTo(x + step * 0.5, top);
        g.lineTo(x + step, line - 6);
      }
      g.lineTo(w, line + 4);
      g.fill();
    }
    const ground = g.createLinearGradient(0, line, 0, h);
    ground.addColorStop(0, summer ? '#8b5a4a' : '#26353a');
    ground.addColorStop(0.35, summer ? '#2b2c38' : '#10181a');
    ground.addColorStop(1, '#0a0c08');
    g.fillStyle = ground;
    g.fillRect(0, line, w, h);
    if (summer) {
      g.fillStyle = 'rgba(255,205,130,.5)';
      for (let i = 0; i < 9; i++) g.fillRect(w * 0.33 - 30 + i * 2.4 + random(-4, 4), line + 4 + i * 6, 60 - i * 5, 1.6);
    }
  });
  picture.redraw();
  return picture.texture;
}

// Soft dots of light, drawn all at once
function createDots(scene: THREE.Scene, count: number, size: number) {
  const geometry = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const color = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute('position', at);
  geometry.setAttribute('color', color);
  const material = new THREE.PointsMaterial({
    size, map: hazeTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const dots = new THREE.Points(geometry, material);
  dots.frustumCulled = false;
  scene.add(dots);
  return { at, color, changed() { at.needsUpdate = color.needsUpdate = true; } };
}

// ---------- New Year ----------

// A burst is a ball of sparks, and every spark has a short tail of dots
const SPARKS = 46;
const TAIL = 4;
const DOTS = SPARKS * TAIL;
const TAIL_S = 0.055;
const ROCKETS = 7;
const RISE_S = 0.9;
const BURN_S = 2.2;
const COLORS = [LIME, BONE, '#FFD977', '#6BB8FF', '#FF8A5C', '#FF7BB0'];

function createFireworks(scene: THREE.Scene): Update {
  const dots = createDots(scene, ROCKETS * DOTS, 0.8);
  const rockets = Array.from({ length: ROCKETS }, () => ({
    at: new THREE.Vector3(), age: Infinity, color: new THREE.Color(), heart: new THREE.Color(), power: 1,
    ways: Array.from({ length: SPARKS }, () => new THREE.Vector3().randomDirection().multiplyScalar(random(0.86, 1.06))),
  }));
  const color = new THREE.Color();
  let wait = 0.4;
  return ({ t, dt, cue }) => {
    wait -= dt * (1 + cue.cheer * 6);
    const free = rockets.find(r => r.age > RISE_S + BURN_S + TAIL * TAIL_S);
    // It is quiet while something is about to be revealed, and nearly so when the player is thinking
    if (wait < 0 && free && !cue.tense) {
      wait = random(0.5, 1.4) * (cue.answering || cue.view === 'desk' ? 3 : 1);
      // Beside the big screen, or above it
      const x = random(-11, 11);
      free.at.set(x, Math.abs(x) < 7 ? random(15, 18.5) : random(11, 17), SKY.z + 1.5);
      free.age = 0;
      free.color.set(pick(COLORS));
      free.heart.set(pick(COLORS));
      free.power = random(3.2, 5.2);
    }
    rockets.forEach((r, i) => {
      r.age += dt;
      for (let k = 0; k < DOTS; k++) {
        const n = i * DOTS + k;
        const behind = k % TAIL;
        const burn = r.age - RISE_S - behind * TAIL_S;
        let light: number;
        if (r.age < RISE_S) {
          // The rocket is one dot with a tail
          const up = 1 - (1 - Math.max(0, r.age - k * 0.012) / RISE_S) ** 2;
          dots.at.setXYZ(n, r.at.x + Math.sin(up * 9) * 0.06, 3 + (r.at.y - 3) * up, r.at.z);
          light = k < 12 ? 0.7 * (1 - k / 12) : 0;
        } else {
          const way = r.ways[(k / TAIL) | 0]!;
          // The rockets that have not been sent yet are endlessly old, but their dots need a place too
          const s = Math.min(BURN_S, Math.max(0, burn));
          const out = (1 - Math.exp(-2.8 * s)) * r.power * (k % (TAIL * 3) < TAIL ? 0.5 : 1);
          dots.at.setXYZ(n, r.at.x + way.x * out, r.at.y + way.y * out - s * s * 0.6, r.at.z + way.z * out);
          light = burn > BURN_S ? 0 : (1 - s / BURN_S) ** 1.1 * (1 - behind / TAIL) * (s > 1.1 ? 0.5 + 0.5 * Math.sin(t * 36 + k * 2.4) : 1.25);
        }
        // The sparks of the middle have another colour, and all of them are white at first
        color.copy(k % (TAIL * 3) < TAIL && r.age > RISE_S ? r.heart : r.color).lerp(WHITE, Math.max(0, 0.7 - Math.abs(burn) * 2.4)).multiplyScalar(light);
        dots.color.setXYZ(n, color.r, color.g, color.b);
      }
    });
    dots.changed();
  };
}
const WHITE = new THREE.Color('#fff');

// ---------- Christmas ----------

// Paper stars and small lamps on wires that hang over the audience
function createLanterns(scene: THREE.Scene, calm: boolean): Update {
  const wires: [THREE.Vector3, THREE.Vector3, number][] = [
    [new THREE.Vector3(-14, 10.6, -8.6), new THREE.Vector3(-4.6, 11.9, -7.4), 1.9],
    [new THREE.Vector3(-4.6, 11.9, -7.4), new THREE.Vector3(4.6, 11.9, -7.4), 0.9],
    [new THREE.Vector3(4.6, 11.9, -7.4), new THREE.Vector3(14, 10.6, -8.6), 1.9],
  ];
  const lamps: THREE.Vector3[] = [];
  const stars: THREE.Vector3[] = [];
  for (const [from, to, sag] of wires) {
    const count = Math.round(from.distanceTo(to) / 0.52);
    const points = Array.from({ length: count + 1 }, (_, i) => {
      const k = i / count;
      return from.clone().lerp(to, k).setY(from.y + (to.y - from.y) * k - sag * 4 * k * (1 - k));
    });
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), count * 2, 0.014, 4), new THREE.MeshBasicMaterial({ color: '#2c3223' }), scene, [0, 0, 0], false);
    points.forEach((p, i) => {
      if (i === 0 || i === count) return;
      if (i % 5 === 3) stars.push(p.clone().setY(p.y - 0.62)); else lamps.push(p.clone().setY(p.y - 0.09));
    });
  }
  const five = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [r, a] = [i % 2 ? 0.17 : 0.4, (i * Math.PI) / 5 + Math.PI / 2];
    five[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  const paper = new THREE.InstancedMesh(new THREE.ExtrudeGeometry(five, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.03, bevelSegments: 1 }), new THREE.MeshStandardMaterial({ color: '#FFB25E', emissive: '#FF9A3C', emissiveIntensity: 0.85, roughness: 0.9 }), stars.length);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 10, 8), new THREE.MeshBasicMaterial({ color: '#FFE3AE' }), lamps.length);
  const matrix = new THREE.Matrix4();
  lamps.forEach((p, i) => bulbs.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z)));
  scene.add(paper, bulbs);
  const lights = createDots(scene, lamps.length + stars.length, 1.5);
  const warm = new THREE.Color('#FFB765');
  const spin = new THREE.Matrix4();
  const place = (t: number) => {
    stars.forEach((p, i) => paper.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z).multiply(spin.makeRotationY(Math.sin(t * 0.5 + i * 2) * 0.55))));
    paper.instanceMatrix.needsUpdate = true;
  };
  [...lamps, ...stars].forEach((p, i) => lights.at.setXYZ(i, p.x, p.y, p.z + 0.12));
  place(0);
  const snow = createSnow(scene, calm);
  return frame => {
    const { t, cue } = frame;
    if (!calm) place(t);
    for (let i = 0; i < lamps.length + stars.length; i++) {
      const star = i >= lamps.length;
      const k = (star ? 0.8 : 0.42 + (calm ? 0 : 0.16 * Math.sin(t * 1.7 + i * 2.1))) * (cue.tense ? 0.4 : 1) + cue.cheer * 0.25;
      lights.color.setXYZ(i, warm.r * k, warm.g * k, warm.b * k);
    }
    lights.changed();
    snow(frame);
  };
}

function createSnow(scene: THREE.Scene, calm: boolean): Update {
  const FLAKES = 190;
  const dots = createDots(scene, FLAKES, 0.2);
  const flakes = Array.from({ length: FLAKES }, () => ({ x: random(-16, 16), y: random(1, 18), z: random(-16, -9.8), v: random(0.45, 1), k: random(0.35, 0.95) }));
  flakes.forEach((f, i) => { dots.color.setXYZ(i, f.k * 0.86, f.k * 0.93, f.k); dots.at.setXYZ(i, f.x, f.y, f.z); });
  dots.changed();
  return ({ t, dt }) => {
    if (calm) return;
    flakes.forEach((f, i) => {
      f.y -= f.v * dt;
      if (f.y < 1) f.y = 18;
      dots.at.setXYZ(i, f.x + Math.sin(t * 0.6 + i) * 0.35, f.y, f.z);
    });
    dots.at.needsUpdate = true;
  };
}

// ---------- Winter ----------

// Northern lights: a curtain whose folds move, brightest at its lower edge
function createAurora(scene: THREE.Scene, calm: boolean): Update {
  const time = { value: 0 };
  const power = { value: 1 };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: time, power },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      uniform float t; uniform float power; varying vec2 at;
      float curtain(float x, float y, float n) {
        float low = .2 + .13 * sin(x * 3.1 + t * .21 + n) + .06 * sin(x * 7.3 - t * .33 + n * 2.);
        float up = y - low;
        float rays = .62 + .38 * sin(x * 46. + 5. * sin(x * 5. + t * .4 + n) + t * .7);
        return smoothstep(0., .05, up) * exp(-up * 5.2) * mix(1., rays, smoothstep(.02, .3, up)) * (.55 + .45 * sin(x * 4.3 - t * .27 + n * 3.));
      }
      void main() {
        float a = curtain(at.x, at.y, 0.);
        float b = curtain(at.x + .37, at.y - .1, 2.4) * .7;
        vec3 color = a * mix(vec3(.42, 1., .3), vec3(.5, .24, .9), smoothstep(.25, .75, at.y)) + b * mix(vec3(.16, .85, .62), vec3(.62, .2, .75), smoothstep(.35, .8, at.y));
        float edge = smoothstep(0., .14, at.x) * smoothstep(1., .86, at.x);
        gl_FragColor = vec4(color * edge * power, 1.);
      }`,
  });
  mesh(new THREE.PlaneGeometry(SKY.w * 0.86, 17), material, scene, [0, 16.5, SKY.z + 0.6], false);
  const snow = createSnow(scene, calm);
  return frame => {
    if (!calm) time.value = frame.t % 10_000;
    power.value = (frame.cue.tense ? 0.35 : 0.72) + frame.cue.cheer * 0.35 + frame.pulse * 0.05;
    snow(frame);
  };
}

// ---------- Summer ----------

// Seeds that float in the light of the evening
function createSummer(scene: THREE.Scene, calm: boolean): Update {
  const SEEDS = 46;
  const dots = createDots(scene, SEEDS, 0.2);
  const seeds = Array.from({ length: SEEDS }, () => ({ x: random(-11, 11), y: random(2, 11), z: random(-9.5, -5), k: random(0.3, 0.8), a: random(0, 6) }));
  const move = (t: number) => {
    seeds.forEach((s, i) => {
      dots.at.setXYZ(i, s.x + Math.sin(t * 0.16 + s.a) * 1.6, s.y + Math.sin(t * 0.23 + s.a * 2) * 0.8, s.z);
      const k = s.k * (0.7 + 0.3 * Math.sin(t * 0.9 + s.a * 3));
      dots.color.setXYZ(i, k, k * 0.8, k * 0.48);
    });
    dots.changed();
  };
  move(0);
  return ({ t }) => { if (!calm) move(t); };
}

export function createSeason(scene: THREE.Scene, season: Season | null, calm: boolean): Update {
  if (!season) return () => {};
  mesh(new THREE.PlaneGeometry(SKY.w, SKY.h), new THREE.MeshBasicMaterial({ map: skyPicture(season), fog: false }), scene, [0, SKY.y, SKY.z], false);
  if (season === 'newyear') return calm ? () => {} : createFireworks(scene);
  if (season === 'christmas') return createLanterns(scene, calm);
  return season === 'winter' ? createAurora(scene, calm) : createSummer(scene, calm);
}
