import * as THREE from 'three';
import { drawing } from '../studio/parts';
import { dice, linear, saved, TAU, type Pen } from './sponsors/pen';

// The materials of the card table: glazed porcelain with cobalt painting, gold, leather and velvet

export const COBALT = '#1B3C9C';
export const IVORY = '#F4F1E6';
export const GOLD = '#E8BC63';

export const gold = (roughness = 0.24) => new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness, envMapIntensity: 1.5, side: THREE.DoubleSide });

// Glaze: white and hard, with a sharp reflection on top of a soft one
export const glaze = (map: THREE.Texture | null, color = '#ffffff') => new THREE.MeshPhysicalMaterial({
  map, color, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.7, side: THREE.DoubleSide,
});

function repeated(size: number, x: number, y: number, draw: (g: Pen, w: number) => void) {
  const made = drawing(size, size, draw);
  made.redraw();
  const { texture } = made;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(x, y);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

// The grain of leather: small cells of different sizes, light in the middle and dark in the creases
export function leather(x: number, y: number) {
  const grain = repeated(256, x, y, (g, w) => {
    g.fillStyle = '#4a4a4a';
    g.fillRect(0, 0, w, w);
    const next = dice(41);
    for (let i = 0; i < 1500; i++) {
      const [cx, cy, r] = [next() * w, next() * w, 3 + next() * 5];
      // What goes over an edge comes in from the other side
      for (const dx of [0, -w, w]) for (const dy of [0, -w, w]) {
        if (cx + dx < -9 || cx + dx > w + 9 || cy + dy < -9 || cy + dy > w + 9) continue;
        const f = g.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, r);
        f.addColorStop(0, 'rgba(255,255,255,.55)');
        f.addColorStop(0.7, 'rgba(150,150,150,.3)');
        f.addColorStop(1, 'rgba(0,0,0,.28)');
        g.fillStyle = f;
        g.beginPath();
        g.arc(cx + dx, cy + dy, r, 0, TAU);
        g.fill();
      }
    }
  });
  return new THREE.MeshPhysicalMaterial({
    color: '#0D0F18', roughness: 0.46, bumpMap: grain, bumpScale: 1.1, clearcoat: 0.35, clearcoatRoughness: 0.42, envMapIntensity: 1.1, side: THREE.DoubleSide,
  });
}

// Velvet is dark when looked at from above and glows at the edges
export function velvet(map: THREE.Texture) {
  const weave = repeated(128, 26, 26, (g, w) => {
    const next = dice(7);
    for (let y = 0; y < w; y += 2) for (let x = 0; x < w; x += 2) {
      const v = Math.floor(90 + next() * 120);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 2, 2);
    }
  });
  return new THREE.MeshPhysicalMaterial({
    map, roughness: 1, bumpMap: weave, bumpScale: 0.5, sheen: 0.22, sheenColor: new THREE.Color('#5E86FF'), sheenRoughness: 0.42, envMapIntensity: 0.12,
  });
}

// ---------- Painting on porcelain ----------
// Waves of overlapping bowls, seen from the side. They fill the area that the pen has been clipped to.
export function waves(g: Pen, w: number, h: number, size: number, color: string, thin = 0.07) {
  g.strokeStyle = color;
  g.lineWidth = size * thin;
  for (let row = Math.ceil(h / (size / 2)) + 1; row >= -1; row--) {
    for (let x = (row % 2) * size - size; x < w + size; x += size * 2) {
      const y = row * (size / 2) + size / 2;
      // The nearer row covers the lower half of the one behind it
      for (const r of [0.94, 0.68, 0.42, 0.18]) {
        g.beginPath();
        g.arc(x, y, size * r, Math.PI * (r > 0.8 ? 1.165 : 1.0), Math.PI * (r > 0.8 ? 1.835 : 2.0));
        g.stroke();
      }
    }
  }
}

// A leaf of the painted border
function leaf(g: Pen, long: number, turn: number) {
  saved(g, () => {
    g.rotate(turn);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(long * 0.25, -long * 0.34, long * 0.75, -long * 0.26, long, 0);
    g.bezierCurveTo(long * 0.7, long * 0.12, long * 0.3, long * 0.12, 0, 0);
    g.fill();
  });
}

// A climbing plant along a line: a stem in waves, leaves on both sides and a flower on every top
export function vine(g: Pen, from: number, to: number, y: number, high: number, color: string) {
  const step = high * 2.1;
  const turns = Math.max(1, Math.round((to - from) / step));
  const wide = (to - from) / turns;
  g.strokeStyle = g.fillStyle = color;
  g.lineCap = 'round';
  for (let i = 0; i < turns; i++) {
    const x = from + i * wide;
    const up = i % 2 ? 1 : -1;
    const top = y + up * high * 0.24;
    g.lineWidth = high * 0.045;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + wide * 0.25, y + up * high * 0.42, x + wide * 0.75, y + up * high * 0.42, x + wide, y);
    g.stroke();
    saved(g, () => { g.translate(x + wide * 0.16, y + up * high * 0.16); leaf(g, high * 0.42, up * -1.25); });
    saved(g, () => { g.translate(x + wide * 0.84, y + up * high * 0.16); g.scale(-1, 1); leaf(g, high * 0.42, up * -1.25); });
    // The flower: five petals around a white eye
    saved(g, () => {
      g.translate(x + wide / 2, top - up * high * 0.3);
      for (let p = 0; p < 5; p++) {
        g.beginPath();
        g.ellipse(Math.sin((p * TAU) / 5) * high * 0.1, -Math.cos((p * TAU) / 5) * high * 0.1, high * 0.075, high * 0.1, (p * TAU) / 5, 0, TAU);
        g.fill();
      }
      g.fillStyle = IVORY;
      g.beginPath();
      g.arc(0, 0, high * 0.05, 0, TAU);
      g.fill();
    });
  }
}

export const goldPaint = (g: Pen, x0: number, y0: number, x1: number, y1: number) =>
  linear(g, [x0, y0], [x1, y1], ['#B9852F', '#F7DE9B', '#D9A64A', '#FFF0BF', '#B98430']);
