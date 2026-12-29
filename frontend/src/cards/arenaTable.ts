import * as THREE from 'three';
import { drawing, halo, mesh } from '../studio/parts';
import { BAND } from './clearance';
import { atEdge, FLOOR, RAIL, type Places } from './places';
import { edgeOf, plate, sweep } from './shapes';
import { bowlLogo, SPONSORS } from './sponsors';
import { dice, grotesk, saved, type Pen } from './sponsors/pen';
import { lightRing, turnGlow } from './turnLight';
import { COBALT, glaze, GOLD, gold, goldPaint, IVORY, leather, velvet, vine, waves } from './surfaces';

// The table of the BOWL Open is a big porcelain dish: a glazed rim with the names of the sponsors painted on it, gold lines,
// velvet in the middle, and a leather rail for the arms

const clothPicture = ({ table, board, card, tall }: Places) => {
  const unit = tall ? 400 : 330;
  const w = Math.round(table.rx * 2 * unit);
  const h = Math.round(table.rz * 2 * unit);
  const made = drawing(w, h, g => {
    const X = (x: number) => (x - table.x + table.rx) * unit;
    const Y = (z: number) => (z - table.z + table.rz) * unit;
    const f = g.createRadialGradient(X(0), Y(board.z), 0, X(0), Y(board.z), Math.max(w, h) * 0.6);
    f.addColorStop(0, '#2550D8');
    f.addColorStop(0.5, '#17369F');
    f.addColorStop(1, '#0B1B58');
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
    // The waves are woven into the cloth, and show best near the edge
    saved(g, () => { g.globalAlpha = 0.1; waves(g, w, h, unit * 0.17, '#A9C2FF', 0.06); });
    const next = dice(17);
    for (let i = 0; i < 30_000; i++) {
      g.fillStyle = i % 2 ? 'rgba(200,215,255,.035)' : 'rgba(0,4,40,.09)';
      g.fillRect(next() * w, next() * h, 2.4, 1.2);
    }
    // The line of the bets, in gold thread
    g.strokeStyle = 'rgba(232,188,99,.62)';
    g.lineWidth = unit * 0.011;
    g.setLineDash([unit * 0.05, unit * 0.022]);
    g.beginPath();
    g.ellipse(w / 2, h / 2, (table.rx - BAND - 0.11) * unit, (table.rz - BAND - 0.11) * unit, 0, 0, 7);
    g.stroke();
    g.setLineDash([]);
    // The places of the five cards
    for (let i = 0; i < 5; i++) {
      const wide = card * unit;
      const [x, y] = [X((i - 2) * card * 1.1), Y(board.z)];
      g.beginPath();
      g.roundRect(x - wide / 2, y - wide * 0.7, wide, wide * 1.4, wide * 0.08);
      g.fillStyle = 'rgba(4,12,60,.26)';
      g.fill();
      g.strokeStyle = 'rgba(232,188,99,.5)';
      g.lineWidth = unit * 0.008;
      g.stroke();
      saved(g, () => { g.translate(x, y); g.globalAlpha = 0.2; bowlLogo(g, wide * 0.44, '#BFD0FF', '#BFD0FF'); });
    }
    // The name of the event is sewn on. On a tall table the pot is there.
    if (!tall) saved(g, () => {
      g.translate(X(0), Y(board.z + card * 1.24));
      g.textBaseline = 'middle';
      g.font = grotesk(unit * 0.2);
      const wide = g.measureText('BOWL Open').width;
      const paint = goldPaint(g, -wide / 2, -unit * 0.1, wide / 2, unit * 0.1);
      const both = (body: string | CanvasGradient, toys: string, dy: number) => {
        saved(g, () => { g.translate(-wide / 2 - unit * 0.06, dy); bowlLogo(g, unit * 0.25, body, toys); });
        g.fillStyle = body;
        g.textAlign = 'left';
        g.fillText('BOWL Open', -wide / 2 + unit * 0.13, unit * 0.012 + dy);
      };
      both('rgba(2,6,34,.7)', 'rgba(2,6,34,.7)', unit * 0.014);
      both(paint, '#D4FF3A', 0);
    });
  });
  made.redraw();
  made.texture.anisotropy = 16;
  return made.texture;
};

// The rim is painted in cobalt: a sponsor's name in a frame, and flowers between the names. All of it can be read from the
// player's side.
function rimPicture({ table, tall }: Places) {
  const edge = edgeOf(table);
  const w = 8192;
  const unit = w / edge.long;
  const h = Math.round(BAND * unit);
  const made = drawing(w, h, (g: Pen) => {
    g.fillStyle = IVORY;
    g.fillRect(0, 0, w, h);
    const letters = unit * 0.135;
    const spots = tall ? [-134, -70, 70, 134, -19, 19] : [-126, -72, -23, 23, 72, 126];
    const order = [3, 0, 5, 4, 1, 2];
    const frames = spots.map((angle, i) => {
      const sponsor = SPONSORS[order[i]!]!;
      let wide = 0;
      saved(g, () => { g.globalAlpha = 0; wide = sponsor.logo(g, letters, COBALT); });
      return { x: edge.at(angle) * w, wide: wide + letters * 1.5, sponsor };
    }).sort((a, b) => a.x - b.x);
    g.fillStyle = COBALT;
    g.fillRect(0, h * 0.075, w, h * 0.022);
    g.fillRect(0, h * 0.9, w, h * 0.022);
    frames.forEach((frame, i) => {
      const next = frames[i + 1];
      const from = frame.x + frame.wide / 2 + h * 0.1;
      const to = next ? next.x - next.wide / 2 - h * 0.1 : w;
      vine(g, from, to, h / 2, h * 0.86, COBALT);
    });
    vine(g, 0, frames[0]!.x - frames[0]!.wide / 2 - h * 0.1, h / 2, h * 0.86, COBALT);
    for (const { x, wide, sponsor } of frames) {
      saved(g, () => {
        g.translate(x, h / 2);
        g.beginPath();
        g.roundRect(-wide / 2, -h * 0.35, wide, h * 0.7, h * 0.35);
        g.fillStyle = IVORY;
        g.fill();
        g.strokeStyle = '#C4933F';
        g.lineWidth = h * 0.028;
        g.stroke();
        sponsor.logo(g, letters, COBALT);
      });
    }
  });
  made.redraw();
  made.texture.anisotropy = 16;
  return made.texture;
}

// A stitched seam: short threads on top of the leather
function seam(root: THREE.Object3D, { table }: Places, out: number, y: number) {
  const { long } = edgeOf(table);
  const count = Math.round(long / 0.052);
  const threads = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.0042, 0.026, 3, 6).rotateZ(Math.PI / 2), gold(0.5), count);
  const spot = new THREE.Object3D();
  // Equally far from each other along the edge, not in degrees
  const edge = edgeOf(table);
  let degrees = 0;
  for (let i = 0; i < count; i++) {
    while (degrees < 360 && edge.at(degrees) < i / count) degrees += 0.05;
    const { x, z } = atEdge(table, degrees, out);
    const ahead = atEdge(table, degrees + 0.2, out);
    spot.position.set(x, y, z);
    spot.rotation.y = -Math.atan2(ahead.z - z, ahead.x - x);
    spot.updateMatrix();
    threads.setMatrixAt(i, spot.matrix);
  }
  root.add(threads);
}

// A can of the sponsor in a golden holder
function canPicture() {
  const made = drawing(512, 256, (g, w, h) => {
    g.fillStyle = '#F0134D';
    g.fillRect(0, 0, w, h);
    for (const [color, y] of [['#FF9D1F', 0.72], ['#FFE23D', 0.84]] as const) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, h * y + Math.sin((x / w) * Math.PI * 4) * h * 0.05);
      g.lineTo(w, h);
      g.fill();
    }
    const ladle = SPONSORS.find(s => s.id === 'ladle')!;
    for (const x of [0.25, 0.75]) saved(g, () => { g.translate(w * x, h * 0.42); ladle.logo(g, h * 0.3, '#FFFFFF'); });
  });
  made.redraw();
  return made.texture;
}
function addCans(root: THREE.Object3D, { table, tall }: Places) {
  const steel = new THREE.MeshStandardMaterial({ color: '#D5DBEA', metalness: 1, roughness: 0.22, envMapIntensity: 1.3 });
  const label = new THREE.MeshPhysicalMaterial({ map: canPicture(), roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.1 });
  for (const angle of tall ? [-122, 122] : [-113, 113]) {
    const { x, z } = atEdge(table, angle, 0.16);
    mesh(new THREE.TorusGeometry(0.094, 0.013, 12, 40).rotateX(Math.PI / 2), gold(), root, [x, 0.112, z]);
    mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 32), new THREE.MeshBasicMaterial({ color: '#020308' }), root, [x, 0.108, z], false);
    const can = new THREE.Group();
    can.position.set(x, 0.03, z);
    can.rotation.y = angle < 0 ? 0.6 : -2.5;
    root.add(can);
    mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.25, 40, 1, true), label, can, [0, 0.135, 0]);
    mesh(new THREE.CylinderGeometry(0.058, 0.076, 0.026, 40), steel, can, [0, 0.273, 0]);
    mesh(new THREE.TorusGeometry(0.056, 0.005, 8, 32).rotateX(Math.PI / 2), steel, can, [0, 0.287, 0], false);
  }
}

export function addTable(root: THREE.Object3D, places: Places) {
  const { table } = places;
  mesh(plate(table, 0), velvet(clothPicture(places)), root, [0, 0, 0], false);
  // The rim rises a little towards the outside, like the rim of a dish
  mesh(sweep(table, [[-BAND, 0.012], [-BAND * 0.66, 0.02], [-BAND * 0.33, 0.03], [0, 0.042]]), glaze(rimPicture(places)), root, [0, 0, 0], false);
  mesh(sweep(table, [[-BAND - 0.022, 0.001], [-BAND - 0.016, 0.02], [-BAND - 0.004, 0.026], [-BAND + 0.006, 0.02], [-BAND + 0.01, 0.01]]), gold(), root);
  const ring = lightRing();
  mesh(sweep(table, [[-0.002, 0.043], [0.026, 0.046]]), ring.material, root, [0, 0, 0], false);
  mesh(sweep(table, [[-BAND - 0.3, 0.012], [-BAND, 0.05], [0, 0.075], [0.1, 0.15], [RAIL, 0.16]]), turnGlow(ring.uniforms), root, [0, 0, 0], false);
  mesh(sweep(table, [[0.026, 0.03], [0.029, 0.058], [0.038, 0.066], [0.047, 0.058], [0.05, 0.03]]), gold(), root);
  const rail = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI;
    return [0.05 + ((RAIL - 0.05) * (1 - Math.cos(a))) / 2, 0.03 + Math.sin(a) ** 0.72 * 0.095] as const;
  });
  mesh(sweep(table, [...rail, [RAIL, -0.16], [RAIL - 0.05, -0.22]]), leather(64, 3), root);
  seam(root, places, 0.088, 0.111);
  seam(root, places, RAIL - 0.052, 0.108);
  mesh(sweep(table, [[RAIL + 0.004, -0.13], [RAIL + 0.012, -0.142], [RAIL + 0.004, -0.156]]), gold(), root, [0, 0, 0], false);
  mesh(sweep(table, [[RAIL - 0.05, -0.2], [0.02, -0.42], [-0.3, -0.62]]), glaze(null, '#0C1230'), root, [0, 0, 0], false);
  halo(root, GOLD, [table.rx * 3.6, table.rz * 2.9], 0.12, [table.x, FLOOR + 0.02, table.z], true);
  addCans(root, places);
  return { ring, edge: edgeOf(table) };
}
