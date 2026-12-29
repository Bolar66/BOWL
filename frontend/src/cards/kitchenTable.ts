import * as THREE from 'three';
import type { Colour } from '../../../shared/lastCard';
import { drawing, hazeTexture, mesh, toward } from '../studio/parts';
import { lightRing, turnGlow } from './turnLight';
import { suit } from './faces';
import { GLAZE } from './glaze';
import { atEdge, type Places, type Spot } from './places';
import { ball, join, sculpt } from './sculpt';
import { edgeOf, plate, sweep } from './shapes';
import { dice, disc, radial, saved, TAU, type Pen } from './sponsors/pen';
import { glaze } from './surfaces';

// The kitchen table: oiled wood, a woven rug in the middle, a crocheted cloth under the cards, coffee and a cinnamon bun

const OUT = 0.27;
export const BOWL = { rim: 0.86, high: 0.43 };

// What is on the table depends on the game. In Last Card the cards are thrown on a cloth in the middle, and arrows of the colour
// to follow go around it. In the games with an ordinary pack a small bowl at the side takes the cards that are given away.
export type Setting = 'colours' | 'pack';
export const sideBowl = ({ tall }: Places) => (tall ? { x: -1.0, y: 0, z: 1.3, scale: 0.46 } : { x: -1.86, y: 0, z: 1.2, scale: 0.52 });
// How far from the middle the arrows are
export const roundOf = ({ tall }: Places) => (tall ? 0.83 : 1.02);

// ---------- Wood ----------
function plank(g: Pen, x: number, y: number, w: number, h: number, seed: number) {
  const next = dice(seed);
  const tone = 0.86 + next() * 0.28;
  const c = (r: number, gr: number, b: number, a = 1) => `rgba(${Math.min(255, r * tone)},${Math.min(255, gr * tone)},${Math.min(255, b * tone)},${a})`;
  saved(g, () => {
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = c(170, 104, 56);
    g.fillRect(x, y, w, h);
    // A knot or two, and the grain goes around them
    const knots = Array.from({ length: next() > 0.45 ? 1 : 0 }, () => ({ x: x + w * (0.1 + next() * 0.8), y: y + h * (0.25 + next() * 0.5), r: h * (0.07 + next() * 0.08) }));
    const wave = next() * 9;
    for (let i = 0; i < 46; i++) {
      const base = y + ((i + 0.5) / 46) * h;
      const dark = next() > 0.5;
      g.strokeStyle = dark ? c(110, 58, 24, 0.12 + next() * 0.3) : c(226, 164, 100, 0.1 + next() * 0.24);
      g.lineWidth = 0.8 + next() * h * 0.02;
      g.beginPath();
      for (let px = 0; px <= w; px += 14) {
        let dy = Math.sin(px * 0.0021 + wave + i * 0.045) * h * 0.06 + Math.sin(px * 0.0073 + i * 0.11) * h * 0.012;
        for (const knot of knots) {
          const [kx, ky] = [x + px - knot.x, base - knot.y];
          dy += Math.sign(ky || 1) * knot.r * 1.5 * Math.exp(-((kx / (knot.r * 3.4)) ** 2)) * Math.exp(-Math.abs(ky) / (knot.r * 2.2));
        }
        if (px === 0) g.moveTo(x + px, base + dy);
        else g.lineTo(x + px, base + dy);
      }
      g.stroke();
    }
    for (const knot of knots) {
      disc(g, knot.x, knot.y, knot.r * 1.2, radial(g, knot.x, knot.y, knot.r * 1.2, [c(58, 27, 10), c(96, 50, 20, 0.9), c(120, 66, 30, 0)]), knot.r * 0.8);
    }
    // Pores
    for (let i = 0; i < w * 0.6; i++) {
      g.fillStyle = c(70, 34, 12, 0.1 + next() * 0.2);
      g.fillRect(x + next() * w, y + next() * h, 5 + next() * 22, 1);
    }
  });
}
function woodPicture(w: number, h: number, planks: number, seed: number, seams = true) {
  const made = drawing(w, h, g => {
    const high = h / planks;
    const next = dice(seed);
    for (let i = 0; i < planks; i++) {
      // Two boards end to end in every row, at different places
      const cut = planks > 1 ? w * (0.25 + next() * 0.5) : w;
      plank(g, 0, i * high, cut, high, seed + i * 7 + 1);
      if (cut < w) plank(g, cut, i * high, w - cut, high, seed + i * 7 + 4);
      if (!seams) continue;
      g.fillStyle = 'rgba(44,18,4,.75)';
      g.fillRect(0, i * high - 1.5, w, 3);
      g.fillRect(cut - 1, i * high, 2, high);
      g.fillStyle = 'rgba(255,214,160,.2)';
      g.fillRect(0, i * high + 1.5, w, 1.5);
    }
  });
  made.redraw();
  made.texture.anisotropy = 16;
  return made.texture;
}
export const oiled = (map: THREE.Texture | null, color = '#ffffff') => new THREE.MeshPhysicalMaterial({
  map, color, roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.32, envMapIntensity: 0.75, side: THREE.DoubleSide,
});

// ---------- The rug ----------
// Its stripes from the far edge to the near one, as shares of its width
type Stripes = [string, number][];
const STRIPES: Stripes = [
  ['#EFE3CD', 5], ['#A8323A', 8], ['#EFE3CD', 3], ['#2D4F7C', 9], ['#EFE3CD', 4], ['#D79A35', 4], ['#EFE3CD', 34], ['#D79A35', 4], ['#EFE3CD', 4], ['#2D4F7C', 9], ['#EFE3CD', 3], ['#A8323A', 8], ['#EFE3CD', 5],
];
// The white cards lie on a dark middle
const DARK_STRIPES: Stripes = [
  ['#EFE3CD', 4], ['#A8323A', 6], ['#EFE3CD', 2], ['#D79A35', 3], ['#EFE3CD', 2], ['#264A48', 66], ['#EFE3CD', 2], ['#D79A35', 3], ['#EFE3CD', 2], ['#A8323A', 6], ['#EFE3CD', 4],
];
function rug(root: THREE.Object3D, { tall }: Places, z: number, stripes: Stripes) {
  const [long, wide] = tall ? [2.75, 1.86] : [5.2, 1.92];
  const unit = 300;
  const fringe = 0.17;
  const [w, h] = [Math.round((long + fringe * 2) * unit), Math.round(wide * unit)];
  const next = dice(23);
  const rows = 74;
  const draw = (bump: boolean) => {
    const made = drawing(w, h, g => {
      const total = stripes.reduce((sum, [, n]) => sum + n, 0);
      const colorAt = (k: number) => { let s = 0; for (const [color, n] of stripes) { s += n / total; if (k < s) return color; } return stripes[0]![0]; };
      const high = h / rows;
      for (let i = 0; i < rows; i++) {
        const base = colorAt((i + 0.5) / rows);
        // The rags go over and under the warp
        for (let x = fringe * unit; x < w - fringe * unit; x += 9) {
          const over = (Math.round(x / 9) + i) % 2 === 0;
          const v = next();
          if (bump) { const b = over ? 150 + v * 90 : 60 + v * 50; g.fillStyle = `rgb(${b},${b},${b})`; g.fillRect(x, i * high, 9, high); continue; }
          g.fillStyle = base;
          g.fillRect(x, i * high, 9.5, high + 0.5);
          g.fillStyle = over ? `rgba(255,250,235,${0.05 + v * 0.13})` : `rgba(40,14,4,${0.13 + v * 0.17})`;
          g.fillRect(x, i * high, 9.5, high + 0.5);
        }
        g.fillStyle = bump ? 'rgb(30,30,30)' : 'rgba(40,14,4,.26)';
        g.fillRect(fringe * unit, i * high, w - fringe * 2 * unit, 1.4);
      }
      // The ends of the warp are tied into a fringe
      for (const side of [0, 1]) for (let i = 0; i < 44; i++) {
        const y = ((i + 0.5) / 44) * h;
        const from = side ? w - fringe * unit : fringe * unit;
        const dir = side ? 1 : -1;
        g.strokeStyle = bump ? '#999' : next() > 0.5 ? '#F6EBD6' : '#E3D4B8';
        g.lineWidth = 5.5;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(from, y);
        g.quadraticCurveTo(from + dir * fringe * unit * 0.5, y + (next() - 0.5) * 9, from + dir * fringe * unit * (0.8 + next() * 0.16), y + (next() - 0.5) * 15);
        g.stroke();
      }
    });
    made.redraw();
    made.texture.anisotropy = 16;
    if (bump) made.texture.colorSpace = THREE.NoColorSpace;
    return made.texture;
  };
  const cloth = new THREE.MeshStandardMaterial({ map: draw(false), bumpMap: draw(true), bumpScale: 2.2, roughness: 1, envMapIntensity: 0.25, transparent: true, alphaTest: 0.5 });
  // A little uneven, as a rug is
  const sheet = new THREE.PlaneGeometry(long + fringe * 2, wide, 60, 16).rotateX(-Math.PI / 2);
  const { position } = sheet.attributes;
  for (let i = 0; i < position!.count; i++) {
    const [x, pz] = [position!.getX(i), position!.getZ(i)];
    position!.setY(i, 0.014 + Math.sin(x * 2.1 + pz * 1.3) * 0.004 + Math.sin(x * 5.3 - pz * 3) * 0.002);
  }
  sheet.computeVertexNormals();
  mesh(sheet, cloth, root, [0, 0, z]);
}

// Crocheted from the middle out: rings of arches in thick cotton
function doily(root: THREE.Object3D, { x, z }: Spot, r: number) {
  const made = drawing(1024, 1024, (g, w) => {
    const c = w / 2;
    const thread = (width: number, dark: boolean) => { g.strokeStyle = dark ? 'rgba(90,60,30,.5)' : '#FFFBF0'; g.lineWidth = width; };
    for (const dark of [true, false]) {
      saved(g, () => {
        if (dark) g.translate(2, 4);
        for (const [at, wide] of [[0.62, 9], [0.7, 6], [0.83, 8]] as const) { thread(wide, dark); g.beginPath(); g.arc(c, c, c * at, 0, TAU); g.stroke(); }
        for (let i = 0; i < 48; i++) {
          const a = (i / 48) * TAU;
          const at = (k: number, t: number) => [c + Math.cos(a + t) * c * k, c + Math.sin(a + t) * c * k] as const;
          thread(5, dark);
          g.beginPath();
          g.moveTo(...at(0.62, 0));
          g.lineTo(...at(0.7, 0));
          g.stroke();
          g.beginPath();
          g.moveTo(...at(0.7, 0));
          g.quadraticCurveTo(...at(0.8, TAU / 96), ...at(0.83, 0));
          g.moveTo(...at(0.7, 0));
          g.quadraticCurveTo(...at(0.8, -TAU / 96), ...at(0.83, 0));
          g.stroke();
          if (i % 2) continue;
          thread(7, dark);
          g.beginPath();
          g.moveTo(...at(0.83, 0));
          g.bezierCurveTo(...at(1.02, 0.01), ...at(1.02, TAU / 24 - 0.01), ...at(0.83, TAU / 24));
          g.stroke();
          thread(4, dark);
          g.beginPath();
          g.arc(...at(0.885, TAU / 48), 9, 0, TAU);
          g.stroke();
        }
      });
    }
    disc(g, c, c, c * 0.6, '#FFFBF0');
  });
  made.redraw();
  const cloth = new THREE.MeshStandardMaterial({ map: made.texture, color: '#CDBB9C', roughness: 1, transparent: true, envMapIntensity: 0.25 });
  mesh(new THREE.CircleGeometry(r, 64).rotateX(-Math.PI / 2), cloth, root, [x, 0.028, z], false);
}

// ---------- The bowl ----------
// Its painted band has the four suits
function bandPicture() {
  const made = drawing(2048, 128, (g, w, h) => {
    g.fillStyle = '#FFF9EC';
    g.fillRect(0, 0, w, h);
    const count = 22;
    for (let i = 0; i < count; i++) {
      g.fillStyle = i % 2 ? '#1B2036' : '#C4202B';
      suit(g, 'hsdc'[i % 4]!, ((i + 0.5) / count) * w - h * 0.33, h * 0.17, h * 0.66);
    }
    g.fillStyle = GLAZE.jade.dark;
    for (const y of [0, h - 7]) g.fillRect(0, y, w, 7);
  });
  made.redraw();
  made.texture.wrapS = THREE.RepeatWrapping;
  return made.texture;
}

function bowl(root: THREE.Object3D, { x, z }: Spot, scale: number) {
  const body = new THREE.Group();
  body.position.set(x, 0.03, z);
  body.scale.setScalar(scale);
  root.add(body);
  const { rim, high } = BOWL;
  contact(root, x, z, 0.86 * scale, 0.036);
  const line = (points: [number, number][]) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(p => new THREE.Vector2(...p))).getPoints(40), 96);
  const [outside, inside] = [glaze(null, GLAZE.jade.light), glaze(null, GLAZE.jade.mid)];
  // A round belly that rises steeply to the rim, so its painted side is seen from the player's chair
  const wall = (y: number) => 0.52 + (rim - 0.52) * Math.sin(Math.min(1, (y - 0.03) / (high - 0.03)) * Math.PI * 0.5) ** 0.72;
  const out = [0.05, 0.08, 0.13, 0.19, 0.25, 0.31, 0.37, high].map(y => [wall(y), y] as [number, number]);
  mesh(line([[0.47, 0], [0.49, 0.02], ...out]), outside, body);
  mesh(line([[0, 0.07], [0.34, 0.075], [0.56, 0.1], [0.7, 0.17], [0.785, 0.28], [rim - 0.035, high - 0.01]]), inside, body);
  // The bare clay shows at the rim
  mesh(new THREE.TorusGeometry(rim - 0.018, 0.026, 14, 96).rotateX(Math.PI / 2), glaze(null, '#F1DFC0'), body, [0, high, 0]);
  const at = [0.2, 0.235, 0.27, 0.305, 0.335].map(y => [wall(y) + 0.006, y] as [number, number]);
  const belt = new THREE.MeshPhysicalMaterial({ map: bandPicture(), roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2, side: THREE.DoubleSide });
  mesh(line(at), belt, body, [0, 0, 0], false);
}

// ---------- The colour and the direction ----------
// Three arrows around the thrown cards have the colour that must be followed, and go the same way as the turn. When the
// direction changes, they flash and turn over.
function arrows(root: THREE.Object3D, { x, z }: Spot, r: number, calm: boolean) {
  const made = drawing<[Colour]>(1024, 1024, (g, w, _, colour) => {
    const c = w / 2;
    const at = c * 0.86;
    const path = (from: number) => {
      const to = from + TAU * 0.262;
      const tip = to + 0.2;
      const on = (a: number, k: number) => [c + Math.cos(a) * k, c + Math.sin(a) * k] as const;
      const p = new Path2D();
      p.arc(c, c, at + c * 0.052, from, to);
      p.lineTo(...on(to, at + c * 0.128));
      p.lineTo(...on(tip, at));
      p.lineTo(...on(to, at - c * 0.128));
      p.lineTo(...on(to, at - c * 0.052));
      p.arc(c, c, at - c * 0.052, to, from, true);
      p.closePath();
      return p;
    };
    for (let i = 0; i < 3; i++) {
      const p = path((i / 3) * TAU);
      Object.assign(g, { lineJoin: 'round', strokeStyle: 'rgba(40,14,2,.4)', lineWidth: 30 });
      saved(g, () => { g.translate(0, 7); g.stroke(p); });
      Object.assign(g, { strokeStyle: '#FFF6E2', lineWidth: 24 });
      g.stroke(p);
      g.fillStyle = GLAZE[colour].light;
      g.fill(p);
      Object.assign(g, { strokeStyle: GLAZE[colour].dark, lineWidth: 5 });
      g.stroke(p);
    }
  });
  made.texture.anisotropy = 16;
  const skin = new THREE.MeshBasicMaterial({ map: made.texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const plane = mesh(new THREE.PlaneGeometry(r * 2.32, r * 2.32).rotateX(-Math.PI / 2), skin, root, [x, 0.036, z], false);
  let shown: Colour | null = null;
  // way: which way they point, and between 1 and -1 while they turn over
  let [speed, flash, way] = [0, 0, 0];
  return {
    show(colour: Colour) { if (colour !== shown) { shown = colour; made.redraw(colour); } },
    flash() { flash = 1; },
    update(dt: number, direction: 1 | -1, still: boolean) {
      way = calm || way === 0 ? direction : toward(way, direction, 9, dt);
      // They go around slowly, and rest while the player thinks. A new direction takes them once around.
      speed = toward(speed, calm ? 0 : flash > 0.25 ? 3.2 : still ? 0 : 0.3, 4, dt);
      plane.rotation.y -= speed * direction * dt;
      flash = Math.max(0, flash - dt / TURN_S);
      const big = calm ? 1 : 1 + Math.sin(Math.min(1, flash * 1.4) * Math.PI) * 0.1;
      plane.scale.set(way * big, 1, big);
      skin.color.setScalar(0.86 + Math.sin(Math.min(1, flash * 1.5) * Math.PI * 0.5) * 0.75);
    },
  };
}
// How long a change of the direction is shown, in seconds
const TURN_S = 2.2;

// Small brass arrows inlaid along the edge of the table show the direction of the game too. When it changes, light runs along
// them the new way, from player to player.
const CHEVRONS = 44;
function inlay(root: THREE.Object3D, { table }: Places) {
  const mark = new THREE.Shape();
  mark.moveTo(-0.05, 0.062);
  mark.lineTo(-0.008, 0.062);
  mark.lineTo(0.05, 0);
  mark.lineTo(-0.008, -0.062);
  mark.lineTo(-0.05, -0.062);
  mark.lineTo(0.004, 0);
  mark.closePath();
  const marks = new THREE.InstancedMesh(new THREE.ShapeGeometry(mark).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }), CHEVRONS);
  marks.frustumCulled = false;
  root.add(marks);
  const [spot, color, brass, lime] = [new THREE.Object3D(), new THREE.Color(), new THREE.Color('#B5823A'), new THREE.Color('#D4FF3A')];
  const edge = edgeOf(table);
  // Equally far from each other along the edge, not in degrees
  const degrees = Array.from({ length: CHEVRONS }, (_, i) => { let d = 0; while (d < 360 && edge.at(d) < i / CHEVRONS) d += 0.5; return d; });
  let way: 1 | -1 | null = null;
  let flash = 0;
  const lay = (direction: 1 | -1) => degrees.forEach((d, i) => {
    const { x, z } = atEdge(table, d, -0.02);
    const ahead = atEdge(table, d + direction * 0.5, -0.02);
    spot.position.set(x, 0.0035, z);
    spot.rotation.y = -Math.atan2(ahead.z - z, ahead.x - x);
    spot.updateMatrix();
    marks.setMatrixAt(i, spot.matrix);
  });
  return {
    flash() { flash = 1; },
    update(dt: number, direction: 1 | -1) {
      if (way === direction && flash === 0) return;
      if (way !== direction) { lay(direction); marks.instanceMatrix.needsUpdate = true; way = direction; }
      flash = Math.max(0, flash - dt / TURN_S);
      // The light goes once around, and all of them glow until it is there
      const head = (1 - flash) * 1.25;
      for (let i = 0; i < CHEVRONS; i++) {
        const k = i / CHEVRONS;
        const behind = head - (direction === 1 ? k : 1 - k);
        const lit = flash === 0 ? 0 : behind > 0 && behind < 0.34 ? 1 - behind / 0.34 : 0;
        marks.setColorAt(i, color.copy(brass).lerp(lime, Math.min(1, lit * 1.3)).multiplyScalar(1 + lit * 1.7));
      }
      marks.instanceColor!.needsUpdate = true;
    },
  };
}

// ---------- Coffee and a bun ----------
// The soft dark place where a thing touches the table
let touch: THREE.Texture | null = null;
export function contact(root: THREE.Object3D, x: number, z: number, r: number, y = 0.031) {
  if (!touch) {
    const made = drawing(128, 128, (g, w) => disc(g, w / 2, w / 2, w / 2, radial(g, w / 2, w / 2, w / 2, ['rgba(38,14,2,.8)', 'rgba(38,14,2,.72)', 'rgba(38,14,2,.28)', 'rgba(38,14,2,0)'])));
    made.redraw();
    touch = made.texture;
    touch.addEventListener('dispose', () => { touch = null; });
  }
  const skin = new THREE.MeshBasicMaterial({ map: touch, transparent: true, depthWrite: false });
  mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), skin, root, [x, y, z], false);
}
function mug(root: THREE.Object3D, [x, z]: readonly [number, number], calm: boolean) {
  const cup = new THREE.Group();
  cup.position.set(x, 0, z);
  cup.rotation.y = -0.7;
  root.add(cup);
  // White enamel with a blue rim and a few chips in it
  contact(root, x, z, 0.27, 0.021);
  const enamel = drawing(1024, 256, (g, w, h) => {
    g.fillStyle = '#F5F1E4';
    g.fillRect(0, 0, w, h);
    const next = dice(3);
    for (let i = 0; i < 260; i++) disc(g, next() * w, next() * h, 0.6 + next() * 1.6, `rgba(45,79,124,${0.2 + next() * 0.5})`);
    g.fillStyle = '#2D4F7C';
    g.fillRect(0, 0, w, h * 0.07);
    g.fillRect(0, h * 0.95, w, h * 0.05);
  });
  enamel.redraw();
  const skin = glaze(enamel.texture);
  const blue = glaze(null, '#2D4F7C');
  mesh(new THREE.CylinderGeometry(0.17, 0.16, 0.31, 56, 1, true), skin, cup, [0, 0.165, 0]);
  mesh(new THREE.CylinderGeometry(0.16, 0.155, 0.03, 56), blue, cup, [0, 0.016, 0]);
  mesh(new THREE.TorusGeometry(0.17, 0.0085, 10, 56).rotateX(Math.PI / 2), blue, cup, [0, 0.32, 0]);
  const ear = new THREE.CatmullRomCurve3([[0.16, 0.26, 0], [0.25, 0.265, 0], [0.285, 0.18, 0], [0.24, 0.09, 0], [0.158, 0.075, 0]].map(p => new THREE.Vector3(...p)));
  mesh(new THREE.TubeGeometry(ear, 40, 0.0185, 12), skin, cup);
  mesh(new THREE.CircleGeometry(0.164, 48).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: '#2A1207', roughness: 0.12, clearcoat: 1, envMapIntensity: 1.3 }), cup, [0, 0.262, 0], false);
  const steam = [0, 1, 2].map(i => {
    const skin2 = new THREE.SpriteMaterial({ map: hazeTexture(), color: '#FFF4E0', transparent: true, opacity: 0, depthWrite: false });
    const puff = new THREE.Sprite(skin2);
    cup.add(puff);
    return { puff, phase: i / 3 };
  });
  return (t: number) => {
    for (const { puff, phase } of steam) {
      const k = calm ? 0.3 + phase * 0.4 : (t * 0.17 + phase) % 1;
      puff.position.set(Math.sin(k * 5 + phase * 7) * 0.05, 0.34 + k * 0.62, 0);
      puff.scale.set(0.16 + k * 0.28, 0.26 + k * 0.34, 1);
      puff.material.opacity = Math.sin(k * Math.PI) * 0.13;
    }
  };
}

// A cinnamon bun: a rolled dough, brushed with egg and full of pearl sugar
function bun(root: THREE.Object3D, [x, z]: readonly [number, number]) {
  const plateSkin = glaze(null, '#F7F0E0');
  contact(root, x, z, 0.4, 0.021);
  const dish = new THREE.Group();
  dish.position.set(x, 0, z);
  root.add(dish);
  mesh(new THREE.LatheGeometry([[0, 0.02], [0.2, 0.02], [0.24, 0.028], [0.335, 0.062], [0.342, 0.068], [0.335, 0.07], [0.235, 0.044], [0, 0.036]].map(p => new THREE.Vector2(p[0], p[1])), 64), plateSkin, dish);
  mesh(new THREE.TorusGeometry(0.338, 0.006, 8, 72).rotateX(Math.PI / 2), glaze(null, '#A8323A'), dish, [0, 0.068, 0], false);
  const turns = 2.35;
  const roll = (px: number, pz: number) => {
    // How far this place is from the seam of the spiral, from 0 to 1
    const r = Math.hypot(px, pz) / 0.225;
    const a = Math.atan2(pz, px) / TAU + 0.5;
    const k = (((r * turns - a) % 1) + 1) % 1;
    return { r, seam: Math.min(k, 1 - k) * 2 };
  };
  const clay = (px: number, py: number, pz: number) => {
    const { r, seam } = roll(px, pz);
    const top = 0.15 * Math.sqrt(Math.max(0, 1 - (r * 0.86) ** 2)) + 0.055 - Math.max(0, 0.32 - seam) * 0.11;
    return Math.max(join(ball(px, py, pz, [0, 0.045, 0], 0.228, 0.62), 0.2, 0.01) * 0.9, py - top, -py) * 0.8;
  };
  const [gold, brown, cinnamon] = ['#D88C3C', '#A85A1E', '#5A2A10'].map(c => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color];
  const dough = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, clearcoat: 0.45, clearcoatRoughness: 0.4, envMapIntensity: 0.6 });
  const shapeOf = sculpt(clay, [-0.26, -0.01, -0.26], [0.26, 0.23, 0.26], 0.0125, (px, py, pz, out) => {
    const { seam } = roll(px, pz);
    out.copy(gold).lerp(brown, THREE.MathUtils.smoothstep(py, 0.09, 0.19) * 0.75).lerp(cinnamon, (1 - THREE.MathUtils.smoothstep(seam, 0.08, 0.3)) * THREE.MathUtils.smoothstep(py, 0.05, 0.09) * 0.92);
  });
  const baked = mesh(shapeOf, dough, dish, [0, 0.036, 0]);
  baked.rotation.y = 0.5;
  // Pearl sugar
  const next = dice(77);
  const sugar = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.0085), new THREE.MeshStandardMaterial({ color: '#FFFDF6', roughness: 0.35 }), 64);
  const spot = new THREE.Object3D();
  for (let i = 0; i < 64; i++) {
    const [a, r] = [next() * TAU, Math.sqrt(next()) * 0.17];
    const [px, pz] = [Math.cos(a) * r, Math.sin(a) * r];
    let y = 0.24;
    while (y > 0.03 && clay(px, y, pz) > 0) y -= 0.004;
    spot.position.set(px, y + 0.004, pz);
    spot.rotation.set(next() * 6, next() * 6, next() * 6);
    spot.scale.setScalar(0.7 + next() * 0.8);
    spot.updateMatrix();
    sugar.setMatrixAt(i, spot.matrix);
  }
  baked.add(sugar);
}

export function addKitchenTable(root: THREE.Object3D, places: Places, calm: boolean, set: Setting) {
  const { table, tall, board } = places;
  const unit = tall ? 330 : 290;
  const [w, h] = [Math.round((table.rx + OUT) * 2 * unit), Math.round((table.rz + OUT) * 2 * unit)];
  mesh(plate(table, 0, OUT - 0.06), oiled(woodPicture(w, h, 7, 11)), root, [0, 0, 0], false);
  const side = woodPicture(2048, 128, 1, 90, false);
  side.wrapS = THREE.RepeatWrapping;
  side.repeat.set(3, 1);
  const wood = oiled(side, '#C98F62');
  const round = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return [OUT - 0.06 + Math.sin(a) * 0.055, -0.055 + Math.cos(a) * 0.055] as const; });
  mesh(sweep(table, [...round, [OUT - 0.1, -0.13], [OUT - 0.13, -0.34]]), wood, root);
  // An inlaid line of brass, which is lit in front of the one whose turn it is
  const ring = lightRing('#8A5A22', '#D4FF3A');
  mesh(sweep(table, [[0.135, 0.002], [0.16, 0.002]]), ring.material, root, [0, 0, 0], false);
  mesh(sweep(table, [[-0.42, 0.016], [-0.1, 0.02], [0.147, 0.022], [OUT, 0.02]]), turnGlow(ring.uniforms), root, [0, 0, 0], false);

  const packed = set === 'pack';
  rug(root, places, board.z, packed ? DARK_STRIPES : STRIPES);
  if (packed) {
    const at = sideBowl(places);
    doily(root, at, 1.12 * at.scale);
    bowl(root, at, at.scale);
  } else doily(root, board, roundOf(places) * 0.84);
  const signs = packed ? null : { arrows: arrows(root, board, roundOf(places), calm), inlay: inlay(root, places) };
  const steam = mug(root, tall ? [-0.42, 2.12] : [-2.62, 1.02], calm);
  // The cards of six players need the room of the bun
  if (!packed) bun(root, tall ? [-0.98, 1.64] : [2.1, 1.3]);
  return { ring, edge: edgeOf(table), signs, steam };
}
