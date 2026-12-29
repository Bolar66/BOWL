import * as THREE from 'three';
import { drawing, halo, mesh } from '../studio/parts';
import { createCrafts, shade, turned } from './crafts';
import { addBench, addCupboard, addGarland, addLogs, addPans, addShelf, addStove, trailing } from './kitchenThings';
import { FLOOR, type Places } from './places';
import { dice, disc, linear, radial, saved, TAU, type Pen } from './sponsors/pen';
import { glaze } from './surfaces';

// The kitchen in the evening: a window to the blue dusk, a tiled stove with a fire in it, a cupboard, shelves, a bench with
// cushions and a warm lamp. It is behind the players and a little out of focus, so that the cards are what is looked at.

const TOP = 4.1;
const HIGH = TOP - FLOOR;
const UNIT = 190;
// The wood panels go up to here
const PANEL = 0.5;

// A sprig with berries, and a small bowl of flowers, as they were printed on old wallpaper
function printed(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const stem = (x: number, y: number, turn: number, k: number) => saved(g, () => {
    g.translate(x * size, y * size);
    g.rotate(turn);
    g.scale(k * size, k * size);
    Object.assign(g, { strokeStyle: 'rgba(112,104,58,.55)', lineWidth: 0.011, lineCap: 'round' });
    g.beginPath();
    g.moveTo(0, 0.2);
    g.quadraticCurveTo(0.06, 0, 0, -0.2);
    g.stroke();
    for (let i = 0; i < 6; i++) saved(g, () => {
      g.translate(0.028 - Math.abs(i - 2.5) * 0.009, 0.15 - i * 0.062);
      g.rotate(i % 2 ? -0.95 : 0.95);
      disc(g, 0, -0.045, 0.019, 'rgba(118,122,70,.5)', 0.045);
    });
    for (const [px, py] of [[0, -0.225], [-0.035, -0.2], [0.035, -0.2]] as const) disc(g, px, py, 0.02, 'rgba(178,66,44,.6)');
  });
  for (const [x, y] of [[0.25, 0.25], [0.75, 0.75]] as const) { stem(x - 0.1, y, -0.5, 0.86); stem(x + 0.1, y, 0.5, 0.86); }
  for (const [x, y] of [[0.75, 0.25], [0.25, 0.75]] as const) saved(g, () => {
    g.translate(x * size, y * size);
    g.scale(size, size);
    for (const [px, py, r, color] of [[-0.05, -0.05, 0.03, 'rgba(178,66,44,.55)'], [0.05, -0.055, 0.03, 'rgba(203,134,40,.7)'], [0, -0.09, 0.034, 'rgba(178,66,44,.6)']] as const) disc(g, px, py, r, color);
    g.fillStyle = 'rgba(74,96,120,.55)';
    g.beginPath();
    g.moveTo(-0.1, -0.02);
    g.bezierCurveTo(-0.09, 0.09, 0.09, 0.09, 0.1, -0.02);
    g.closePath();
    g.fill();
    g.fillRect(-0.035, 0.06, 0.07, 0.018);
  });
  return canvas;
}

// Wood panels below and wallpaper above. lights: where a lamp or a fire shines on the wall, how far, and how strongly.
type Pool = readonly [x: number, y: number, r: number, strength: number];
function wallPicture(wide: number, print: HTMLCanvasElement, pools: readonly Pool[], bump = false) {
  const made = drawing(Math.round(wide * UNIT), Math.round(HIGH * UNIT), (g, w, h) => {
    const X = (x: number) => (x + wide / 2) * UNIT;
    const Y = (y: number) => (TOP - y) * UNIT;
    const rail = Y(PANEL);
    g.fillStyle = bump ? '#808080' : '#EAD2A0';
    g.fillRect(0, 0, w, h);
    if (!bump) {
      const paper = g.createPattern(print, 'repeat')!;
      paper.setTransform(new DOMMatrix().translate(w / 2, rail).scale((0.78 * UNIT) / print.width));
      g.fillStyle = paper;
      g.fillRect(0, 0, w, rail);
    }
    // Narrow boards with a round groove between them
    const board = 0.2 * UNIT;
    for (let x = (w / 2) % board - board; x < w; x += board) {
      const colors = bump ? ['#101010', '#8A8A8A', '#A8A8A8', '#8A8A8A', '#101010'] : ['#4E5F47', '#8FA283', '#9BAD8E', '#8A9D7E', '#4A5A43'];
      const f = g.createLinearGradient(x, 0, x + board, 0);
      [0, 0.12, 0.5, 0.88, 1].forEach((at, i) => f.addColorStop(at, colors[i]!));
      g.fillStyle = f;
      g.fillRect(x, rail, board + 1, h - rail);
    }
    if (bump) return;
    // Old paint is not even
    const next = dice(44);
    for (let i = 0; i < 260; i++) disc(g, next() * w, next() * h, 20 + next() * 70, next() > 0.5 ? 'rgba(255,240,205,.03)' : 'rgba(70,34,10,.035)', 14 + next() * 30);
    g.fillStyle = linear(g, [0, rail], [0, rail + 0.4 * UNIT], ['rgba(30,20,8,.5)', 'rgba(30,20,8,0)']);
    g.fillRect(0, rail, w, 0.4 * UNIT);
    // It is evening: the light comes only from the lamps and the fire
    g.fillStyle = 'rgba(52,20,4,.3)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = linear(g, [0, 0], [0, h], ['rgba(30,10,2,.55)', 'rgba(30,10,2,0)', 'rgba(30,10,2,0)', 'rgba(30,10,2,.6)']);
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'soft-light';
    for (const [x, y, r, strength] of pools) disc(g, X(x), Y(y), r * UNIT, radial(g, X(x), Y(y), r * UNIT, [`rgba(255,214,140,${strength})`, `rgba(255,196,110,${strength * 0.5})`, 'rgba(255,190,100,0)']));
    g.globalCompositeOperation = 'source-over';
  });
  made.redraw();
  if (bump) made.texture.colorSpace = THREE.NoColorSpace;
  return made.texture;
}

// Dusk behind the glass: a hill with firs, a house with a light in it, and the moon
function duskPicture(snowy: boolean) {
  const made = drawing(768, 640, (g, w, h) => {
    g.fillStyle = linear(g, [0, 0], [0, h], ['#16244F', '#2F4B8C', '#6F7FB4', '#D9A58C']);
    g.fillRect(0, 0, w, h);
    const next = dice(12);
    for (let i = 0; i < 60; i++) disc(g, next() * w, next() * h * 0.4, 0.7 + next() * 1.3, `rgba(255,250,230,${0.3 + next() * 0.6})`);
    disc(g, w * 0.75, h * 0.2, 78, radial(g, w * 0.75, h * 0.2, 78, ['rgba(255,244,214,.55)', 'rgba(255,244,214,0)']));
    disc(g, w * 0.75, h * 0.2, 26, '#FFF6DC');
    const [far, near, tree] = snowy ? ['#8FA3CE', '#C6D3EC', '#24395F'] : ['#33507A', '#27465A', '#142C33'];
    const hill = (y: number, bend: number, fill: string) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) g.lineTo(x, y + Math.sin(x * 0.008 + bend) * 34);
      g.lineTo(w, h);
      g.fill();
    };
    hill(h * 0.62, 1, far!);
    const fir = (x: number, y: number, size: number) => {
      for (let i = 0; i < 4; i++) {
        const k = i / 4;
        g.fillStyle = tree!;
        g.beginPath();
        g.moveTo(x, y - size * (1 - k * 0.7));
        g.lineTo(x + size * (0.14 + k * 0.2), y - size * (0.62 - k * 0.62));
        g.lineTo(x - size * (0.14 + k * 0.2), y - size * (0.62 - k * 0.62));
        g.fill();
        if (!snowy) continue;
        g.fillStyle = 'rgba(232,240,255,.72)';
        g.beginPath();
        g.moveTo(x, y - size * (1 - k * 0.7));
        g.lineTo(x + size * (0.07 + k * 0.09), y - size * (0.8 - k * 0.66));
        g.lineTo(x - size * (0.1 + k * 0.11), y - size * (0.78 - k * 0.66));
        g.fill();
      }
    };
    for (let i = 0; i < 17; i++) fir(next() * w, h * (0.64 + next() * 0.06), 50 + next() * 60);
    hill(h * 0.8, 3.4, near!);
    // The neighbour is at home
    g.fillStyle = '#7E2A2C';
    g.fillRect(w * 0.27, h * 0.67, 112, 74);
    g.fillStyle = snowy ? '#EEF3FF' : '#2B2320';
    g.fill(new Path2D(`M${w * 0.27 - 14} ${h * 0.67 + 3} L${w * 0.27 + 56} ${h * 0.67 - 48} L${w * 0.27 + 126} ${h * 0.67 + 3} Z`));
    for (const x of [22, 66]) { g.fillStyle = '#FFD27A'; g.fillRect(w * 0.27 + x, h * 0.67 + 24, 24, 26); }
    disc(g, w * 0.27 + 56, h * 0.67 + 37, 90, radial(g, w * 0.27 + 56, h * 0.67 + 37, 90, ['rgba(255,196,96,.42)', 'rgba(255,196,96,0)']));
    for (const [x, size] of [[0.08, 190], [0.6, 150], [0.93, 220]] as const) fir(w * x, h * 0.93, size);
  });
  made.redraw();
  return made.texture;
}

const GINGHAM = () => {
  const made = drawing(512, 512, (g, w) => {
    g.fillStyle = '#F6EBD6';
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = 'rgba(168,50,58,.46)';
      g.fillRect((i * w) / 8, 0, w / 16, w);
      g.fillRect(0, (i * w) / 8, w, w / 16);
    }
  });
  made.redraw();
  made.texture.wrapS = made.texture.wrapT = THREE.RepeatWrapping;
  return made.texture;
};
// Cloth that hangs in folds
function curtain(wide: number, high: number, folds: number, gather: number) {
  const cloth = new THREE.PlaneGeometry(wide, high, folds * 14, 24);
  const { position } = cloth.attributes;
  for (let i = 0; i < position!.count; i++) {
    const k = position!.getX(i) / wide + 0.5;
    const down = 0.5 - position!.getY(i) / high;
    // Tied to the side below the middle
    const narrow = 1 - gather * Math.sin(Math.min(1, down * 1.35) * Math.PI * 0.55);
    position!.setX(i, (k - 0.5) * wide * (gather ? narrow : 1) - (gather ? (1 - narrow) * wide * 0.5 : 0));
    position!.setZ(i, (Math.cos(k * folds * TAU) * 0.062 + Math.sin(k * folds * TAU * 0.5 + 1) * 0.02) * (0.5 + down * 0.7));
  }
  cloth.computeVertexNormals();
  return cloth;
}

function addWindow(root: THREE.Object3D, z: number, snowy: boolean, calm: boolean) {
  const [wide, high, y] = [2.5, 2.1, 1.72];
  const place = new THREE.Group();
  place.position.set(0, y, z);
  root.add(place);
  mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ map: duskPicture(snowy), color: '#D8DCF0' }), place, [0, 0, 0.012], false);
  const paint = new THREE.MeshStandardMaterial({ color: '#F3E9D4', roughness: 0.55 });
  const bar = (w: number, h: number, x: number, dy: number, d = 0.09) => mesh(new THREE.BoxGeometry(w, h, d), paint, place, [x, dy, 0.05], false);
  for (const s of [-1, 1]) { bar(0.12, high + 0.2, s * (wide / 2), 0); bar(wide + 0.24, 0.12, 0, s * (high / 2)); }
  bar(0.06, high, 0, 0, 0.06);
  bar(wide, 0.05, 0, 0.28, 0.06);
  mesh(new THREE.BoxGeometry(wide + 0.5, 0.07, 0.42), paint, place, [0, -high / 2 - 0.08, 0.2]);

  const check = GINGHAM();
  const cloth = new THREE.MeshStandardMaterial({ map: check, roughness: 1, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const side = mesh(curtain(1.05, high + 0.25, 5, 0.42), cloth, place, [s * (wide / 2 + 0.02), -0.02, 0.17], false);
    if (s > 0) side.scale.x = -1;
    const tie = mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 20), new THREE.MeshStandardMaterial({ color: '#A8323A', roughness: 0.9 }), place, [s * (wide / 2 + 0.22), -0.42, 0.17], false);
    tie.rotation.x = Math.PI / 2;
  }
  mesh(curtain(wide + 0.75, 0.42, 14, 0), cloth, place, [0, high / 2 - 0.02, 0.24], false);

  // Things on the sill: a herb in a pot, and a candle
  const pot = new THREE.Group();
  pot.position.set(-0.86, -high / 2 - 0.045, 0.25);
  place.add(pot);
  mesh(new THREE.CylinderGeometry(0.15, 0.11, 0.24, 28), new THREE.MeshStandardMaterial({ color: '#B8613A', roughness: 0.9 }), pot, [0, 0.12, 0]);
  const next = dice(8);
  const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.052, 8, 6).scale(1, 0.32, 0.62), new THREE.MeshStandardMaterial({ color: '#5E8A3E', roughness: 0.8 }), 70);
  const spot = new THREE.Object3D();
  for (let i = 0; i < 70; i++) {
    const [a, r, up] = [next() * TAU, Math.sqrt(next()) * 0.2, next()];
    spot.position.set(Math.cos(a) * r, 0.27 + up * 0.27 * (1 - r * 2), Math.sin(a) * r * 0.8);
    spot.rotation.set(next() - 0.5, a, next() * 0.9);
    spot.updateMatrix();
    leaves.setMatrixAt(i, spot.matrix);
  }
  pot.add(leaves);
  const candle = new THREE.Group();
  candle.position.set(0.8, -high / 2 - 0.045, 0.26);
  place.add(candle);
  mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.035, 28), glaze(null, '#2D4F7C'), candle, [0, 0.02, 0]);
  mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.26, 20), new THREE.MeshStandardMaterial({ color: '#FBF1D8', roughness: 0.6, emissive: '#FFB45A', emissiveIntensity: 0.35 }), candle, [0, 0.16, 0]);
  const flame = mesh(new THREE.SphereGeometry(0.026, 14, 12).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFC25E').multiplyScalar(2.6) }), candle, [0, 0.355, 0], false);
  const shine = halo(candle, '#FFB24D', [1.5, 1.5], 0.3, [0, 0.36, 0.04]);

  // Snow falls behind the glass
  const flakes = snowy ? new THREE.InstancedMesh(new THREE.CircleGeometry(0.011, 8), new THREE.MeshBasicMaterial({ color: '#F4F7FF' }), 90) : null;
  const falling = Array.from({ length: 90 }, () => ({ x: (next() - 0.5) * wide * 0.95, y: next(), speed: 0.045 + next() * 0.06, way: next() * 6, size: 0.6 + next() }));
  if (flakes) { flakes.position.z = 0.016; flakes.frustumCulled = false; place.add(flakes); }
  let shown = false;
  return (t: number) => {
    if (!calm) {
      flame.scale.set(1 + Math.sin(t * 9) * 0.06, 1 + Math.sin(t * 7.3) * 0.09, 1);
      shine.material.opacity = 0.28 + Math.sin(t * 7.3) * 0.02 + Math.sin(t * 12.1) * 0.015;
    }
    if (!flakes || (calm && shown)) return;
    shown = true;
    falling.forEach((f, i) => {
      const k = (f.y + t * f.speed) % 1;
      spot.rotation.set(0, 0, 0);
      spot.position.set(f.x + Math.sin(t * 0.7 + f.way) * 0.05, (0.5 - k) * high * 0.96, 0);
      spot.scale.setScalar(f.size);
      spot.updateMatrix();
      flakes.setMatrixAt(i, spot.matrix);
    });
    flakes.instanceMatrix.needsUpdate = true;
  };
}

export function addRoom(root: THREE.Object3D, { tall }: Places, calm: boolean) {
  const back = tall ? -4.9 : -4.7;
  const wide = 11.4;
  const side = wide / 2;
  const month = new Date().getMonth();
  const middle = TOP - HIGH / 2;
  const print = printed(384);
  const wall = (width: number, at: [number, number, number], turn: number, pools: readonly Pool[]) => {
    const paint = new THREE.MeshStandardMaterial({ map: wallPicture(width, print, pools), bumpMap: wallPicture(width, print, [], true), bumpScale: 2.4, roughness: 0.92, envMapIntensity: 0.25 });
    mesh(new THREE.PlaneGeometry(width, HIGH), paint, root, at, false).rotation.y = turn;
  };
  wall(wide, [0, middle, back], 0, [[0, 2.2, 3.4, 0.95], [-3.4, 2.2, 2.2, 0.8], [3.4, 2.2, 2.2, 0.8], [5, 0, 3, 0.7]]);
  wall(10, [-side, middle, back + 5], Math.PI / 2, [[2.6, 1.6, 3.2, 0.8], [-1, 1.4, 2.6, 0.5]]);
  wall(10, [side, middle, back + 5], -Math.PI / 2, [[-2.6, 0.6, 3.4, 0.9], [1, 1.4, 2.6, 0.5]]);

  const made = createCrafts();
  // The rail on top of the panels goes around the room, and so does the board at the floor
  const profile = new THREE.Shape();
  profile.moveTo(0, -0.09);
  profile.bezierCurveTo(0.03, -0.08, 0.03, -0.02, 0.07, 0);
  profile.bezierCurveTo(0.12, 0.01, 0.12, 0.06, 0.07, 0.07);
  profile.lineTo(0, 0.07);
  profile.closePath();
  for (const [long, at, turn] of [[wide, [-side, 0, back], 0], [10, [-side, 0, back + 10], Math.PI / 2], [10, [side, 0, back], -Math.PI / 2]] as const) {
    const strip = () => new THREE.ExtrudeGeometry(profile, { depth: long, bevelEnabled: false, curveSegments: 8 }).rotateY(Math.PI / 2).scale(1, 1, -1);
    for (const [y, color] of [[PANEL, '#A7B898'], [FLOOR + 0.12, '#7E9072']] as const) made.within([at[0], y, at[2]], turn, () => made.add('soft', strip(), color));
  }

  const window = addWindow(root, back + 0.01, month < 3 || month > 9, calm);
  addShelf(root, made, -3.42, 1.44, back, 2.5, [
    ['jar', -0.86, '#D79A35', '#F3E8D2'], ['cup', -0.6, '#F3E8D2', '#2D4F7C'], ['bowl', -0.24, '#A8323A', '#F3E8D2'], ['bowl', -0.24, '#F3E8D2', '#A8323A', 0.075], ['jug', 0.2, '#2D4F7C', '#F3E8D2'], ['cup', 0.5, '#8FA184'],
  ], ['#A8323A', '#F3E8D2', '#2D4F7C', '#D79A35']);
  trailing(made, [-3.42 + 1.02, 1.475, back + 0.24], '#F3E8D2', 3);
  addShelf(root, made, 3.42, 1.44, back, 2.5, [
    ['jug', -0.42, '#F3E8D2', '#A8323A'], ['cup', -0.12, '#D79A35'], ['bowl', 0.24, '#2F7A63', '#F3E8D2'], ['bowl', 0.24, '#F3E8D2', '#2F7A63', 0.075], ['jar', 0.62, '#8FA184', '#F3E8D2'], ['cup', 0.86, '#A8323A', '#F3E8D2'],
  ], ['#F3E8D2', '#2F7A63', '#D79A35', '#F3E8D2']);
  trailing(made, [3.42 - 1.02, 1.475, back + 0.24], '#A8323A', 14);
  addBench(root, made, 6.6, back);
  addGarland(root, made, back, 2.42);
  addCupboard(root, made, -side + 0.47, back + 2.5, Math.PI / 2);
  addPans(made, -side + 0.03, 1.5, back + 5.1, Math.PI / 2);
  const stove = addStove(root, made, side - 0.62, back + 1.75, -0.72, calm);
  shade(root, [3.4, 5.4], [side - 0.01, 0.9, back + 1.75], 0.7, [0, -Math.PI / 2, 0]);
  addLogs(made, side - 0.5, back + 3.35);

  // A clock with a red rim on the right wall. It is always ten past eight.
  made.within([side - 0.02, 1.7, back + 5], -Math.PI / 2, () => {
    made.add('glazed', turned([[0, 0], [0.4, 0], [0.43, 0.04], [0.4, 0.08], [0.35, 0.06], [0, 0.05]], 48, 20), (x, _, z) => (Math.hypot(x, z) > 0.345 ? '#A8323A' : '#FFF6E2'), [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 12; i++) made.add('soft', new THREE.BoxGeometry(i % 3 ? 0.01 : 0.02, 0.05, 0.01), '#3A1C0C', [Math.sin((i / 12) * TAU) * 0.29, Math.cos((i / 12) * TAU) * 0.29, 0.07], [0, 0, (-i / 12) * TAU]);
    for (const [turn, long, w] of [[(8 + 1 / 6) / 12, 0.16, 0.026], [1 / 6, 0.25, 0.018]] as const) made.add('soft', new THREE.BoxGeometry(w, long, 0.01).translate(0, long / 2, 0), '#3A1C0C', [0, 0, 0.08], [0, 0, -turn * TAU]);
  });

  // The lamp above the table: enamel outside, white inside, and a bulb that glows
  const lamp = new THREE.Group();
  lamp.position.set(0, tall ? 3.5 : 2.62, tall ? -1.5 : -1.35);
  root.add(lamp);
  const cone = turned([[0.07, 0.4], [0.1, 0.34], [0.2, 0.24], [0.42, 0.1], [0.5, 0]], 48);
  mesh(cone, new THREE.MeshPhysicalMaterial({ color: '#1F5B4C', roughness: 0.35, clearcoat: 1, side: THREE.BackSide }), lamp, [0, 0, 0], false);
  mesh(cone, new THREE.MeshStandardMaterial({ color: '#FFF1D2', roughness: 0.6, emissive: '#FFC36B', emissiveIntensity: 1.1 }), lamp, [0, 0, 0], false);
  mesh(new THREE.SphereGeometry(0.085, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFE2A6').multiplyScalar(2.6) }), lamp, [0, 0.07, 0], false);
  mesh(new THREE.CylinderGeometry(0.009, 0.009, 2.4), new THREE.MeshBasicMaterial({ color: '#1A0D06' }), lamp, [0, 1.6, 0], false);
  halo(lamp, '#FFBE66', [2.6, 1.9], 0.3, [0, 0, 0.1]);
  made.finish(root);

  // Wide old boards, and a round rug of rags under the table
  const floor = drawing(1024, 1024, (g: Pen, w) => {
    const next = dice(31);
    for (let i = 0; i < 12; i++) {
      const v = 0.85 + next() * 0.3;
      g.fillStyle = `rgb(${124 * v},${74 * v},${40 * v})`;
      g.fillRect(0, (i * w) / 12, w, w / 12);
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(${next() > 0.5 ? '60,28,10' : '180,120,72'},${0.06 + next() * 0.1})`; g.fillRect(next() * w - 100, ((i + next()) * w) / 12, 120 + next() * 300, 1 + next() * 2); }
      g.fillStyle = 'rgba(24,10,3,.75)';
      g.fillRect(0, (i * w) / 12, w, 3);
    }
    g.fillStyle = radial(g, w / 2, w / 2, w * 0.62, ['rgba(20,8,2,0)', 'rgba(20,8,2,.2)', 'rgba(20,8,2,.72)']);
    g.fillRect(0, 0, w, w);
  });
  floor.redraw();
  mesh(new THREE.PlaneGeometry(wide, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: floor.texture, color: '#A98A6A', roughness: 1, envMapIntensity: 0.1 }), root, [0, TOP, back + 5.8], false);
  mesh(new THREE.PlaneGeometry(wide, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: floor.texture, roughness: 0.75, envMapIntensity: 0.3 }), root, [0, FLOOR, back + 5.8], false);
  const rag = drawing(1024, 1024, (g: Pen, w) => {
    const next = dice(52);
    const rings = ['#A8323A', '#F0E2C6', '#2D4F7C', '#F0E2C6', '#D79A35', '#7E9072', '#F0E2C6', '#A8323A'];
    for (let r = 48; r > 0; r--) {
      disc(g, w / 2, w / 2, (r / 48) * w * 0.5, rings[Math.floor(r / 3) % rings.length]!);
      g.lineWidth = 3;
      for (let a = next(); a < TAU; a += 0.05 + 0.6 / r) { g.strokeStyle = next() > 0.5 ? 'rgba(255,245,220,.22)' : 'rgba(40,14,4,.3)'; g.beginPath(); g.arc(w / 2, w / 2, ((r - 0.5) / 48) * w * 0.5, a, a + 0.03); g.stroke(); }
    }
  });
  rag.redraw();
  mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: rag.texture, color: '#B9A48C', roughness: 1, envMapIntensity: 0.2 }), root, [0, FLOOR + 0.012, 0.1], false).scale.set(tall ? 3.9 : 4.7, 1, 3.6);
  return { update: (t: number) => { window(t); stove(t); }, lamp: lamp.position };
}
