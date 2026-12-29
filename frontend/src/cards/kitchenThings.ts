import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { drawing, halo, hazeTexture, mesh } from '../studio/parts';
import { around, cushion, garland, leaf, shade, turned, type Crafts, type Paint } from './crafts';
import { FLOOR } from './places';
import { dice, disc, linear, radial, saved, TAU, type Pen } from './sponsors/pen';
import { glaze } from './surfaces';

// What makes the kitchen a home: a tiled stove with a fire in it, a cupboard full of plates, shelves with cups on hooks, a
// bench with cushions, and a string of small lights. Everything has round edges, and things that look used.

const [CREAM, RED, BLUE, HONEY, GREEN, SAGE] = ['#F3E8D2', '#A8323A', '#2D4F7C', '#D79A35', '#2F7A63', '#8FA184'];
const [OAK, PINE] = ['#94592F', '#B8794A'];
const round = (w: number, h: number, d: number, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));

// ---------- Crockery ----------
const WARES = {
  bowl: [[0, 0], [0.1, 0], [0.11, 0.02], [0.17, 0.05], [0.22, 0.12], [0.235, 0.19], [0.225, 0.19], [0.2, 0.11], [0, 0.04]],
  cup: [[0, 0], [0.07, 0], [0.088, 0.03], [0.09, 0.08], [0.088, 0.15], [0.078, 0.15], [0.07, 0.03], [0, 0.02]],
  jar: [[0, 0], [0.12, 0], [0.14, 0.05], [0.14, 0.24], [0.11, 0.29], [0.115, 0.31], [0.12, 0.33], [0.05, 0.36], [0.03, 0.375], [0.035, 0.4], [0, 0.42]],
  jug: [[0, 0], [0.1, 0], [0.145, 0.07], [0.145, 0.14], [0.1, 0.26], [0.078, 0.32], [0.1, 0.4], [0.088, 0.4], [0.065, 0.32], [0, 0.2]],
  plate: [[0, 0.018], [0.1, 0.014], [0.13, 0.012], [0.2, 0.042], [0.205, 0.05], [0.13, 0.024], [0, 0.03]],
  pan: [[0, 0], [0.17, 0], [0.19, 0.012], [0.2, 0.07], [0.192, 0.07], [0.18, 0.016], [0, 0.012]],
} as const;
type Ware = keyof typeof WARES;
const HIGH = { bowl: 0.19, cup: 0.15, jar: 0.42, jug: 0.4, plate: 0.05, pan: 0.07 };
// Two thin lines and a row of dots around it, painted by hand
const banded = (kind: Ware, base: string, line: string): Paint => (x, y, z) => {
  const k = y / HIGH[kind];
  if (kind === 'plate') { const r = Math.hypot(x, z); return r > 0.185 || (r > 0.125 && r < 0.14) ? line : r > 0.14 && Math.sin(Math.atan2(z, x) * 12) > 0.2 ? line : base; }
  if (k > 0.93 && kind !== 'jar') return line;
  return (k > 0.52 && k < 0.57) || (k > 0.74 && k < 0.79) ? line : k >= 0.57 && k <= 0.74 && Math.sin(Math.atan2(z, x) * 9) > 0.25 ? line : base;
};
function handle(made: Crafts, x: number, y: number, z: number, turn: number, r: number, color: string) {
  made.add('glazed', new THREE.TorusGeometry(r, r * 0.2, 8, 18, Math.PI * 1.1).rotateZ(-Math.PI * 0.55), color, [x, y, z], [0, turn, 0]);
}
function ware(made: Crafts, kind: Ware, at: readonly [number, number, number], base: string, line = base, size = 1, turn = 0.6) {
  made.add('glazed', turned(WARES[kind], kind === 'plate' ? 48 : 36, kind === 'plate' ? 26 : 30), banded(kind, base, line), at, [0, turn, 0], size);
  if (kind === 'cup') handle(made, at[0] + Math.cos(turn) * 0.09 * size, at[1] + 0.08 * size, at[2] - Math.sin(turn) * 0.09 * size, turn, 0.042 * size, base);
  if (kind === 'jug') handle(made, at[0] + Math.cos(turn) * 0.115 * size, at[1] + 0.25 * size, at[2] - Math.sin(turn) * 0.115 * size, turn, 0.085 * size, base);
}

// ---------- Plants ----------
// A plant whose stems hang over the edge
function trailing(made: Crafts, [x, y, z]: readonly [number, number, number], pot: string, seed: number, stems = 9, long = 0.75) {
  const next = dice(seed);
  made.add('glazed', turned([[0, 0], [0.09, 0], [0.105, 0.03], [0.13, 0.17], [0.135, 0.19], [0.12, 0.19], [0.1, 0.15], [0, 0.15]]), pot, [x, y, z]);
  for (let i = 0; i < stems; i++) {
    const a = -0.35 + (i / (stems - 1)) * (Math.PI + 0.7);
    const reach = 0.13 + next() * 0.13;
    const down = (i % 3 ? 0.35 + next() * 0.65 : 0.1) * long;
    const n = Math.round(4 + down * 11);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const out = reach * Math.min(1, t * 2.4) + Math.sin(t * 7 + i) * 0.015;
      const py = y + 0.2 + Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.09 - Math.max(0, t - 0.25) * down * 1.3;
      const size = (0.105 - t * 0.035) * (0.8 + next() * 0.45);
      made.add('soft', leaf(size, size * 0.78), ['#4E7F3A', '#6B9A48', '#3C6A34', '#83AC57'][Math.floor(next() * 4)]!, [x + Math.cos(a) * out, py, z + Math.sin(a) * out], [next() * 0.8, -a + (next() - 0.5) * 2.2, -0.7 - next() * 0.6]);
    }
  }
}

// ---------- Shelves ----------
// The edge of a shelf has a strip of white lace, as in old kitchens
function lace(root: THREE.Object3D, wide: number, at: [number, number, number]) {
  const made = drawing(2048, 128, (g, w, h) => {
    const n = Math.round(wide / 0.14);
    const step = w / n;
    g.fillStyle = '#FFFAEC';
    g.fillRect(0, 0, w, h * 0.3);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step;
      disc(g, x, h * 0.3, step * 0.5, '#FFFAEC', h * 0.66);
      g.globalCompositeOperation = 'destination-out';
      disc(g, x, h * 0.36, step * 0.13, '#000');
      for (let k = 0; k < 5; k++) { const a = (k / 4) * Math.PI; disc(g, x + Math.cos(a) * step * 0.31, h * 0.4 + Math.sin(a) * h * 0.36, step * 0.055, '#000'); }
      g.globalCompositeOperation = 'source-over';
    }
  });
  made.redraw();
  const cloth = new THREE.MeshStandardMaterial({ map: made.texture, roughness: 1, alphaTest: 0.5, side: THREE.DoubleSide });
  mesh(new THREE.PlaneGeometry(wide, 0.15), cloth, root, at, false);
}
export function addShelf(root: THREE.Object3D, made: Crafts, x: number, y: number, back: number, wide: number, wares: readonly (readonly [Ware, number, string, string?, number?])[], cups: readonly string[]) {
  made.add('wood', round(wide, 0.07, 0.42, 0.03), OAK, [x, y, back + 0.21]);
  // Brackets that bend like a branch
  const arm = new THREE.CatmullRomCurve3([[0, -0.34, 0.03], [0, -0.2, 0.05], [0, -0.08, 0.14], [0, -0.03, 0.32]].map(p => new THREE.Vector3(...p)));
  for (const s of [-1, 1]) made.add('wood', new THREE.TubeGeometry(arm, 16, 0.026, 10), OAK, [x + s * wide * 0.42, y, back]);
  for (const s of [-1, 1]) made.add('wood', new THREE.SphereGeometry(0.04, 14, 10), OAK, [x + s * wide * 0.42, y - 0.35, back + 0.035]);
  shade(root, [wide * 1.35, 0.9], [x, y - 0.2, back + 0.006], 0.62);
  shade(root, [wide * 1.1, 0.7], [x, y + 0.2, back + 0.007], 0.4);
  lace(root, wide - 0.05, [x, y - 0.075, back + 0.424]);
  // Plates that lean on the wall behind the rest
  for (const [i, line] of [BLUE, RED, GREEN].entries()) {
    made.add('glazed', turned(WARES.plate, 48, 26), banded('plate', CREAM, line), [x + (i - 1) * wide * 0.27, y + 0.25, back + 0.05], [Math.PI / 2 - 0.12, 0, 0], 1.05);
  }
  for (const [kind, at, base, line = base, up = 0] of wares) ware(made, kind, [x + at * wide * 0.5, y + 0.035 + up, back + 0.25], base, line, 1, at * 3);
  cups.forEach((color, i) => {
    const px = x + ((i + 0.5) / cups.length - 0.5) * wide * 0.72;
    made.add('metal', new THREE.TorusGeometry(0.022, 0.005, 6, 14, Math.PI * 1.4), '#C99A4A', [px, y - 0.055, back + 0.2], [0, 0, Math.PI]);
    // They hang from their handles, a little askew
    const tilt = 0.32 + ((i * 7) % 3) * 0.06;
    made.add('glazed', turned(WARES.cup, 32, 26), banded('cup', color, color === CREAM ? RED : CREAM), [px - 0.05, y - 0.25, back + 0.2], [0, 0, tilt]);
    made.add('glazed', new THREE.TorusGeometry(0.042, 0.009, 8, 18, Math.PI * 1.1).rotateZ(-Math.PI * 0.55), color, [px - 0.05 + Math.cos(tilt) * 0.09 - Math.sin(tilt) * 0.08, y - 0.25 + Math.sin(tilt) * 0.09 + Math.cos(tilt) * 0.08, back + 0.2], [0, 0, tilt]);
  });
}

// ---------- The tiled stove ----------
// Tall and round, covered with cream tiles that have a flower each. The fire is seen through the arch of its brass door.
function tilePicture(bump: boolean, across: number, rows: number) {
  const made = drawing(2048, 2048, (g, w, h) => {
    const [tw, th] = [w / across, h / rows];
    const next = dice(61);
    g.fillStyle = bump ? '#000' : '#A79678';
    g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) for (let i = 0; i < across; i++) saved(g, () => {
      g.translate((i + 0.5) * tw, (r + 0.5) * th);
      const tone = 0.95 + next() * 0.05;
      const [hw, hh] = [tw * 0.482, th * 0.482];
      g.beginPath();
      g.roundRect(-hw, -hh, hw * 2, hh * 2, tw * 0.05);
      g.fillStyle = bump ? '#9A9A9A' : `rgb(${245 * tone},${234 * tone},${210 * tone})`;
      g.fill();
      // A raised frame, and the flower in the middle of it
      g.strokeStyle = bump ? '#FFF' : 'rgba(176,140,88,.42)';
      g.lineWidth = tw * 0.03;
      g.beginPath();
      g.roundRect(-hw * 0.84, -hh * 0.84, hw * 1.68, hh * 1.68, tw * 0.09);
      g.stroke();
      flower(g, Math.min(tw, th) * 0.33, bump);
    });
  });
  made.redraw();
  if (bump) made.texture.colorSpace = THREE.NoColorSpace;
  made.texture.anisotropy = 8;
  return made.texture;
}
function flower(g: Pen, r: number, bump: boolean) {
  const [blue, sage, heart] = bump ? ['#D8D8D8', '#C4C4C4', '#FFF'] : ['#36598C', '#7C9A74', '#C8493A'];
  Object.assign(g, { strokeStyle: sage, lineWidth: r * 0.09, lineCap: 'round' });
  for (let i = 0; i < 4; i++) saved(g, () => {
    g.rotate((i / 4) * TAU + TAU / 8);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(r * 0.3, -r * 0.55, 0, -r * 1.12);
    g.stroke();
    g.translate(r * 0.24, -r * 0.72);
    g.rotate(0.8);
    disc(g, 0, 0, r * 0.13, sage!, r * 0.26);
  });
  for (let i = 0; i < 8; i++) saved(g, () => { g.rotate((i / 8) * TAU); disc(g, 0, -r * 0.44, r * 0.17, blue!, r * 0.27); });
  disc(g, 0, 0, r * 0.2, heart!);
}
// The logs and the flames behind the arch
function firePicture() {
  const made = drawing(512, 640, (g, w, h) => {
    g.fillStyle = radial(g, w / 2, h * 0.74, h * 0.66, ['#C2410C', '#5E1A06', '#1B0602']);
    g.fillRect(0, 0, w, h);
    const next = dice(5);
    const tongue = (x: number, high: number, wide: number, fill: string, bend: number) => {
      const y = h * 0.86;
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(x - wide, y);
      g.bezierCurveTo(x - wide * 1.3, y - high * 0.5, x + bend, y - high * 0.55, x + bend * 1.3, y - high);
      g.bezierCurveTo(x + bend + wide * 0.6, y - high * 0.55, x + wide * 1.4, y - high * 0.42, x + wide, y);
      g.fill();
    };
    for (const [colors, k] of [['rgba(255,98,18,.85)', 1], ['rgba(255,160,38,.9)', 0.72], ['rgba(255,226,130,.95)', 0.42]] as const) {
      for (let i = 0; i < 6; i++) tongue(w * (0.2 + i * 0.12), h * (0.42 + next() * 0.3) * k, w * 0.085 * (0.6 + k * 0.5), colors, (next() - 0.5) * 60);
    }
    for (const [x, y, turn] of [[0.36, 0.87, -0.12], [0.66, 0.88, 0.1], [0.5, 0.8, 0.05]] as const) saved(g, () => {
      g.translate(w * x, h * y);
      g.rotate(turn);
      g.beginPath();
      g.roundRect(-w * 0.24, -h * 0.045, w * 0.48, h * 0.09, h * 0.045);
      g.fillStyle = linear(g, [0, -h * 0.045], [0, h * 0.045], ['#FF9A3C', '#7A2D0D', '#2A0E05']);
      g.fill();
    });
  });
  made.redraw();
  return made.texture;
}
const arch = (w: number, h: number) => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-w / 2, h - w / 2);
  s.absarc(0, h - w / 2, w / 2, Math.PI, 0, true);
  s.lineTo(w / 2, 0);
  s.closePath();
  return s;
};
export function addStove(root: THREE.Object3D, made: Crafts, x: number, z: number, turn: number, calm: boolean) {
  const place = new THREE.Group();
  place.position.set(x, FLOOR, z);
  place.rotation.y = turn;
  root.add(place);
  const [r, high] = [0.78, 3.9];
  const [across, rows] = [10, 8];
  const tiles = glaze(tilePicture(false, across, rows));
  Object.assign(tiles, { bumpMap: tilePicture(true, across, rows), bumpScale: 3, envMapIntensity: 0.8 });
  mesh(new THREE.CylinderGeometry(r, r, high, 72, 1, true).translate(0, 0.32 + high / 2, 0), tiles, place, [0, 0, 0], false);
  const [w, h, low, front] = [0.62, 0.86, 0.72, r + 0.035];
  made.within([x, FLOOR, z], turn, () => {
    made.add('glazed', turned([[r + 0.16, 0], [r + 0.17, 0.06], [r + 0.15, 0.2], [r + 0.06, 0.26], [r + 0.05, 0.34], [r - 0.02, 0.36]], 72, 24), GREEN, [0, 0, 0]);
    made.add('glazed', turned([[r, 0], [r + 0.05, 0.02], [r + 0.065, 0.05], [r + 0.05, 0.08], [r, 0.1]], 72, 14), GREEN, [0, 1.94, 0]);
    // The arch of brass, its two doors that stand open, and a handle on each
    const frame = arch(w + 0.17, h + 0.14);
    frame.holes.push(arch(w, h));
    made.add('metal', new THREE.ExtrudeGeometry(frame, { depth: 0.05, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 3, curveSegments: 20 }), '#D7A24C', [0, low - 0.04, front - 0.1]);
    for (const s of [-1, 1]) {
      const door = new THREE.Shape();
      door.moveTo(0, 0);
      door.lineTo((s * w) / 2, 0);
      door.lineTo((s * w) / 2, h);
      door.quadraticCurveTo(s * 0.02, h * 0.97, 0, h * 0.66);
      door.closePath();
      made.add('metal', new THREE.ExtrudeGeometry(door, { depth: 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 12 }), '#C28F3E', [s * (w / 2 + 0.03), low, front - 0.03], [0, s > 0 ? -1.05 : 1.05, 0]);
    }
    made.add('metal', new THREE.SphereGeometry(0.035, 14, 10), '#E3B25A', [-0.34, 1.86, r + 0.02]);
    made.add('metal', new THREE.SphereGeometry(0.035, 14, 10), '#E3B25A', [0.34, 1.86, r + 0.02]);
  });
  const fire = mesh(new THREE.ShapeGeometry(arch(w, h), 20), new THREE.MeshBasicMaterial({ map: firePicture() }), place, [0, low, front - 0.045], false);
  const { uv, position } = fire.geometry.attributes;
  for (let i = 0; i < uv!.count; i++) uv!.setXY(i, position!.getX(i) / w + 0.5, position!.getY(i) / h);
  const shine = halo(place, '#FF6A1E', [2.6, 2.3], 0.2, [0, low + 0.36, front + 0.16]);
  const pool = halo(place, '#FF7A2A', [3, 2.6], 0.4, [0, 0.015, r + 0.7], true);
  const glow = new THREE.PointLight('#FF8B3D', 3.4, 5.5, 1.7);
  glow.position.set(0, 1.1, r + 0.55);
  place.add(glow);
  return (t: number) => {
    // A fire is never still, but it does not flash either
    const k = calm ? 1 : 1 + Math.sin(t * 5.3) * 0.05 + Math.sin(t * 8.9 + 1) * 0.04 + Math.sin(t * 2.1) * 0.05;
    fire.material.color.setScalar(1.05 * k);
    shine.material.opacity = 0.2 * k;
    pool.material.opacity = 0.34 * k;
    glow.intensity = 3.4 * k;
  };
}

// A basket of birch logs beside the stove
export function addLogs(made: Crafts, x: number, z: number) {
  const weave: Paint = (px, y, pz) => ((Math.floor(y / 0.045) + Math.floor((Math.atan2(pz, px) / TAU) * 26)) % 2 ? '#B98A50' : '#8C5F2E');
  made.add('soft', turned([[0, 0], [0.3, 0], [0.36, 0.1], [0.4, 0.36], [0.42, 0.44], [0.4, 0.46], [0.36, 0.36], [0, 0.1]], 52, 30), weave, [x, FLOOR, z]);
  const next = dice(9);
  for (let i = 0; i < 9; i++) {
    const r = 0.075 + next() * 0.03;
    const long = 0.72;
    const marks = next() * 9;
    const bark: Paint = (px, y, pz) => (Math.abs(y) > long / 2 - 0.004 ? (Math.hypot(px, pz) < r * 0.45 ? '#D9A86A' : '#EBC68F') : Math.sin(y * 40 + marks) + Math.sin(Math.atan2(pz, px) * 3 + y * 17 + marks) > 1.35 ? '#3B2A20' : '#EFE8DA');
    const a = (i / 9) * TAU;
    const out = i < 3 ? 0.08 : 0.24;
    made.add('soft', new THREE.CylinderGeometry(r, r, long, 18, 26), bark, [x + Math.cos(a) * out, FLOOR + 0.5 + next() * 0.12, z + Math.sin(a) * out], [Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24]);
  }
}

// ---------- The cupboard ----------
const PAINT = '#4F7468';
const DOOR = '#5E8678';
// Its back is against the wall behind it, and it looks towards +z
export function addCupboard(root: THREE.Object3D, made: Crafts, x: number, z: number, turn: number) {
  const [wide, deep, high] = [2.7, 0.86, 1.56];
  const place = new THREE.Group();
  place.position.set(x, FLOOR, z);
  place.rotation.y = turn;
  root.add(place);
  shade(place, [wide * 1.5, 4.2], [0, 1.7, -deep / 2 + 0.008], 0.75);
  made.within([x, FLOOR, z], turn, () => {
    made.add('wood', round(wide, high - 0.1, deep, 0.07), PAINT, [0, 0.1 + (high - 0.1) / 2, 0]);
    for (const s of [-1, 1]) for (const d of [-1, 1]) made.add('wood', turned([[0, 0], [0.05, 0], [0.075, 0.05], [0.055, 0.1], [0.08, 0.14], [0, 0.15]], 20, 12), OAK, [s * (wide / 2 - 0.13), 0, d * (deep / 2 - 0.12)]);
    made.add('wood', round(wide + 0.16, 0.09, deep + 0.14, 0.044), PINE, [0, high + 0.03, 0.03]);
    // Three drawers and three doors, each with a raised panel and a knob of porcelain
    for (let i = 0; i < 3; i++) {
      const px = (i - 1) * 0.87;
      for (const [w, h, y] of [[0.8, 0.27, 1.34], [0.8, 0.92, 0.7]] as const) {
        made.add('wood', round(w, h, 0.05, 0.024), DOOR, [px, y, deep / 2 + 0.012]);
        made.add('wood', round(w - 0.17, h - 0.15, 0.04, 0.02), '#6C9586', [px, y, deep / 2 + 0.034]);
      }
      made.add('glazed', new THREE.SphereGeometry(0.036, 18, 12), CREAM, [px, 1.34, deep / 2 + 0.09]);
      made.add('glazed', new THREE.SphereGeometry(0.036, 18, 12), CREAM, [px + (i === 2 ? -0.31 : 0.31), 0.78, deep / 2 + 0.08]);
    }
    // The upper part: two shelves between round posts, under a curved top
    const [base, up, back] = [high + 0.07, 1.62, -deep / 2 + 0.05];
    made.add('wood', round(wide - 0.06, up, 0.06, 0.02), '#456459', [0, base + up / 2, back]);
    for (const s of [-1, 1]) {
      made.add('wood', round(0.07, up, 0.36, 0.03), PAINT, [s * (wide / 2 - 0.06), base + up / 2, back + 0.17]);
      made.add('wood', turned([[0, 0], [0.05, 0], [0.05, 0.05], [0.03, 0.09], [0.042, 0.3], [0.042, up - 0.35], [0.03, up - 0.12], [0.05, up - 0.06], [0.05, up], [0, up]], 18, 40), PINE, [s * (wide / 2 - 0.08), base, back + 0.36]);
    }
    const top = new THREE.Shape();
    top.moveTo(-wide / 2 - 0.04, 0);
    top.lineTo(-wide / 2 - 0.04, 0.12);
    top.bezierCurveTo(-wide * 0.3, 0.12, -wide * 0.26, 0.4, 0, 0.4);
    top.bezierCurveTo(wide * 0.26, 0.4, wide * 0.3, 0.12, wide / 2 + 0.04, 0.12);
    top.lineTo(wide / 2 + 0.04, 0);
    top.closePath();
    made.add('wood', new THREE.ExtrudeGeometry(top, { depth: 0.36, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 4, curveSegments: 20 }), PAINT, [0, base + up, back + 0.03]);
    // A painted garland on it
    around(5, (_, i) => made.add('soft', new THREE.SphereGeometry(0.04, 14, 10), i === 2 ? RED : HONEY, [(i - 2) * 0.24, base + up + 0.2 - Math.abs(i - 2) * 0.035, back + 0.42], [0, 0, 0], [1, 1, 0.3]));
    for (const [row, y] of [base + 0.52, base + 1.06].entries()) {
      made.add('wood', round(wide - 0.14, 0.045, 0.34, 0.02), PINE, [0, y, back + 0.18]);
      for (let i = 0; i < 5; i++) {
        const line = [BLUE, RED, HONEY, GREEN, BLUE, RED][(i + row * 2) % 6]!;
        made.add('glazed', turned(WARES.plate, 48, 26), banded('plate', i % 2 ? '#EAF0EE' : CREAM, line), [(i - 2) * 0.49, y + 0.24, back + 0.09], [Math.PI / 2 - 0.16, 0, 0], 1.05);
      }
    }
    for (const [i, color] of [CREAM, RED, HONEY, SAGE, BLUE, CREAM].entries()) ware(made, 'cup', [(i - 2.5) * 0.4, base + 0.545, back + 0.25], color, color === CREAM ? BLUE : CREAM, 0.95, i * 1.3);
    // On the counter: a jug with wild flowers, fruit, bread on a board and a tea pot
    ware(made, 'jug', [-0.95, base - 0.02, 0.12], RED, CREAM, 1.15, 2.6);
    ware(made, 'bowl', [-0.22, base - 0.02, 0.14], CREAM, BLUE, 1.35);
    for (const [i, color] of ['#D8402B', '#EFA31D', '#C62F22', '#8DAA3E', '#E98A1B'].entries()) {
      made.add('glazed', new THREE.SphereGeometry(0.115, 22, 16), color, [-0.22 + Math.cos(i * 1.7) * (i === 4 ? 0 : 0.14), base + (i === 4 ? 0.31 : 0.2), 0.14 + Math.sin(i * 1.7) * (i === 4 ? 0 : 0.14)], [0, 0, 0], [1, 0.92, 1]);
    }
    made.add('wood', turned([[0, 0], [0.32, 0], [0.335, 0.02], [0.32, 0.04], [0, 0.04]], 40, 10), PINE, [0.78, base - 0.02, 0.12]);
    const crust: Paint = (px, y) => (y > 0.02 && Math.abs(((px * 9 + 40) % 1) - 0.5) < 0.12 ? '#F0D6A2' : y > 0.05 ? '#A8652C' : '#C98A48');
    made.add('soft', new THREE.SphereGeometry(0.25, 44, 26), crust, [0.78, base + 0.1, 0.12], [0, 0.5, 0], [1, 0.58, 0.74]);
  });
}

// ---------- The bench ----------
// Knitted and woven covers. The colours of the stripes are told from one side to the other.
const knit = (colors: readonly string[], size: number, way: 'x' | 'y'): Paint => (x, y) => colors[((Math.floor((way === 'x' ? x : y) / size) % colors.length) + colors.length) % colors.length]!;
const checked: Paint = (x, y) => { const [a, b] = [Math.floor(x / 0.075 + 40) % 2, Math.floor(y / 0.075 + 40) % 2]; return a && b ? '#A8323A' : a || b ? '#D58C80' : '#F4E8D2'; };
export function addBench(root: THREE.Object3D, made: Crafts, wide: number, back: number) {
  const seat = FLOOR + 0.72;
  const deep = 0.62;
  shade(root, [wide * 1.3, 2.1], [0, seat + 0.3, back + 0.009], 0.6);
  made.add('wood', round(wide, 0.1, deep, 0.045), PINE, [0, seat, back + deep / 2 + 0.02]);
  made.add('wood', round(wide - 0.12, 0.62, 0.1, 0.03), OAK, [0, seat - 0.36, back + deep - 0.1]);
  made.add('wood', round(wide, 0.11, 0.1, 0.05), PINE, [0, seat + 0.86, back + 0.1]);
  for (let i = 0; i <= 22; i++) made.add('wood', new THREE.CylinderGeometry(0.022, 0.026, 0.84, 10), PINE, [(i / 22 - 0.5) * (wide - 0.2), seat + 0.43, back + 0.1]);
  made.add('soft', round(wide - 0.12, 0.13, deep - 0.08, 0.06), knit([SAGE, SAGE, SAGE, CREAM, RED, CREAM], 0.11, 'x'), [0, seat + 0.1, back + deep / 2 + 0.05]);
  const covers: [number, number, Paint, number][] = [
    [-2.72, 0.58, knit([RED, CREAM, RED, HONEY], 0.05, 'y'), 0.1], [-2.12, 0.62, checked, -0.12], [-1.42, 0.52, knit([BLUE, BLUE, CREAM], 0.055, 'x'), 0.16],
    [1.36, 0.52, knit([HONEY, HONEY, CREAM], 0.05, 'y'), -0.14], [2.02, 0.62, knit([GREEN, GREEN, CREAM, GREEN, RED, CREAM], 0.05, 'x'), 0.1], [2.66, 0.58, checked, -0.08],
  ];
  for (const [x, size, paint, roll] of covers) made.add('soft', cushion(size, size, 0.27), paint, [x, seat + 0.14 + size / 2, back + 0.3], [-0.24, 0, roll]);
}

// ---------- Small lights ----------
export function addGarland(root: THREE.Object3D, made: Crafts, back: number, high: number) {
  const { cord, lights } = garland([[-5.5, high, back + 0.07], [-3.4, high - 0.04, back + 0.07], [-1.75, high + 0.05, back + 0.3], [0, high, back + 0.32], [1.75, high + 0.05, back + 0.3], [3.4, high - 0.04, back + 0.07], [5.5, high, back + 0.07]], 0.12, 0.27);
  made.add('soft', cord, '#3E2A18');
  const places = new Float32Array(lights.length * 3);
  lights.forEach((p, i) => {
    made.add('light', new THREE.SphereGeometry(0.024, 10, 8), '#FFCB73', [p.x, p.y - 0.035, p.z], [0, 0, 0], [1, 1.35, 1], 2.4);
    p.toArray(places, i * 3);
  });
  const cloud = new THREE.BufferGeometry();
  cloud.setAttribute('position', new THREE.BufferAttribute(places, 3));
  root.add(new THREE.Points(cloud, new THREE.PointsMaterial({ map: hazeTexture(), color: '#FFB24D', size: 0.42, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })));
}

// Copper pans on their hooks
export function addPans(made: Crafts, x: number, y: number, z: number, turn: number) {
  made.within([x, y, z], turn, () => {
    made.add('wood', round(1.7, 0.09, 0.05, 0.022), OAK, [0, 0.44, 0.03]);
    for (const [i, size] of [1.15, 0.95, 0.78].entries()) {
      const px = (i - 1) * 0.55;
      made.add('metal', turned(WARES.pan, 40, 18), '#C9744A', [px, 0.05 - (1 - size) * 0.1, 0.05], [Math.PI / 2, 0, 0], size);
      made.add('metal', round(0.045, 0.34, 0.016, 0.007), '#8E5A34', [px, 0.05 + 0.2 * size + 0.12, 0.09]);
    }
  });
}
export { trailing };
