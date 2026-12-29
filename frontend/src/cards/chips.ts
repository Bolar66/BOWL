import * as THREE from 'three';
import { drawing } from '../studio/parts';
import { TAU, disc, grotesk, radial, ring, type Pen } from './sponsors/pen';
import { MARKERS, PUCKS, type Marker } from './pucks';
import { GOLD, gold, goldPaint, IVORY } from './surfaces';
import type { Spot } from './places';

// Stacks of chips. The game says how much lies where, and the chips move there. What is no longer told goes to the place that
// was given with it: a bet goes to the pot. from: where a new stack comes from, such as the pot that somebody has won.

export interface StackSpot { key: string; amount: number; at: Spot; to?: Spot; from?: Spot }

const PUCK = { r: 0.15, h: 0.045 };

const VALUES = [1000, 500, 100, 50, 10] as const;
const COLORS = [
  ['#7A4B08', '#D9951A', '#FFCF62'], ['#371878', '#6A35CF', '#9E72F2'], ['#07080E', '#1D2132', '#474E6B'], ['#05442F', '#0E8059', '#3FBE8F'], ['#6E0D16', '#C4202B', '#F0626A'],
] as const;
const SIZE = { r: 0.105, h: 0.03 };
const MOST = 260;
const HIGHEST = 10;
const SLIDE_MS = 520;

// The fewest chips for the amount
function chipsOf(amount: number): number[] {
  const list: number[] = [];
  let left = amount;
  VALUES.forEach((value, i) => { for (; left >= value; left -= value) list.push(i); });
  return list;
}

// Stacks stand side by side in a small triangle
const COLUMNS: [number, number][] = [[0, 0], [1.03, 0.18], [-1.0, 0.24], [0.08, 1.02], [1.1, 1.18], [-0.98, 1.24]];

// Ceramic chips: a painted edge, a golden line and the value in the middle
function skins(kind: number) {
  const [dark, color, light] = COLORS[kind]!;
  const value = VALUES[kind]!;
  const spot = (g: Pen, c: number, from: number, wide: number, r0: number, r1: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(c, c, r1, from, from + wide);
    g.arc(c, c, r0, from + wide, from, true);
    g.fill();
  };
  const top = drawing(256, 256, (g, w) => {
    const c = w / 2;
    disc(g, c, c, c, radial(g, c * 0.8, c * 0.7, c * 1.4, [light, color, dark]));
    for (let i = 0; i < 6; i++) {
      spot(g, c, (i * TAU) / 6, 0.44, c * 0.75, c, IVORY);
      spot(g, c, (i * TAU) / 6 + 0.16, 0.12, c * 0.75, c, color);
    }
    ring(g, c, c, c * 0.72, GOLD, 5);
    disc(g, c, c, c * 0.57, IVORY);
    for (let i = 0; i < 24; i++) disc(g, c + Math.sin((i * TAU) / 24) * c * 0.645, c + Math.cos((i * TAU) / 24) * c * 0.645, 3.6, IVORY);
    ring(g, c, c, c * 0.51, color, 3);
    g.fillStyle = dark;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = grotesk(value >= 1000 ? 58 : value >= 100 ? 66 : 80);
    g.letterSpacing = '-3px';
    g.fillText(value >= 1000 ? '1K' : String(value), c - 1, c + 5);
  });
  const side = drawing(768, 32, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = IVORY;
      g.fillRect((i * w) / 6, 0, (w * 0.44) / TAU, h);
      g.fillStyle = color;
      g.fillRect((i * w) / 6 + (w * 0.16) / TAU, 0, (w * 0.12) / TAU, h);
    }
    // The rounded edges are in the shade of the next chip
    const f = g.createLinearGradient(0, 0, 0, h);
    for (const [at, a] of [[0, 0.62], [0.2, 0.08], [0.78, 0.05], [1, 0.72]] as const) f.addColorStop(at, `rgba(4,5,14,${a})`);
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
  });
  top.redraw();
  side.redraw();
  const skin = (map: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.18, envMapIntensity: 0.7 });
  return [skin(side.texture), skin(top.texture), skin(top.texture)];
}

interface Stack { chips: number[]; amount: number; at: THREE.Vector3; from: THREE.Vector3; spot: StackSpot; began: number; gone: boolean }

export function createChips(scene: THREE.Scene) {
  const shape = new THREE.CylinderGeometry(SIZE.r, SIZE.r, SIZE.h, 40);
  shape.translate(0, SIZE.h / 2, 0);
  const kinds = COLORS.map((_, value) => {
    const kind = new THREE.InstancedMesh(shape, skins(value), MOST);
    kind.castShadow = kind.receiveShadow = true;
    kind.frustumCulled = false;
    kind.count = 0;
    scene.add(kind);
    return kind;
  });
  const puck = new THREE.CylinderGeometry(PUCK.r, PUCK.r, PUCK.h, 48);
  const markers = MARKERS.map(name => {
    const mesh = new THREE.Mesh(puck, markerSkins(name));
    mesh.castShadow = true;
    mesh.visible = false;
    // The letters stand upright for the player
    mesh.rotation.y = Math.PI / 2;
    scene.add(mesh);
    return { name, mesh, goal: new THREE.Vector3() };
  });

  const stacks = new Map<string, Stack>();
  const matrix = new THREE.Matrix4();
  const start = new THREE.Vector3();
  let moving = true;
  return {
    show(spots: readonly StackSpot[], now: number, atOnce = false) {
      const told = new Set(spots.map(s => s.key));
      for (const [key, stack] of stacks) {
        if (told.has(key) || stack.gone) continue;
        if (atOnce || !stack.spot.to) { stacks.delete(key); continue; }
        stack.from.copy(stack.at);
        stack.spot = { ...stack.spot, at: stack.spot.to };
        stack.began = now;
        stack.gone = true;
      }
      for (const spot of spots) {
        const old = stacks.get(spot.key);
        if (old && !old.gone) {
          const { at } = old.spot;
          if (at.x !== spot.at.x || at.z !== spot.at.z) { old.from.copy(old.at); old.began = now; }
          old.spot = spot;
          if (old.amount !== spot.amount) { old.amount = spot.amount; old.chips = chipsOf(spot.amount); }
          continue;
        }
        // A bet comes from the edge of the table
        start.set(spot.at.x, 0, spot.at.z).multiplyScalar(atOnce ? 1 : 1.24);
        const from = spot.key.startsWith('bet') ? start.clone() : new THREE.Vector3((spot.from ?? spot.at).x, 0, (spot.from ?? spot.at).z);
        stacks.set(spot.key, { chips: chipsOf(spot.amount), amount: spot.amount, at: from.clone(), from, spot, began: atOnce ? -Infinity : now, gone: false });
      }
    },
    setMarkers(at: Partial<Record<Marker, Spot>>, atOnce = false) {
      for (const { name, mesh, goal } of markers) {
        const spot = at[name];
        if (spot) { goal.set(spot.x, PUCK.h / 2, spot.z); if (atOnce || !mesh.visible) mesh.position.copy(goal); }
        mesh.visible = !!spot;
      }
    },
    get moving() { return moving; },
    update(now: number, dt: number) {
      moving = false;
      for (const { mesh, goal } of markers) {
        if (mesh.position.distanceTo(goal) > 0.01) moving = true;
        mesh.position.lerp(goal, 1 - Math.exp(-4.5 * dt));
      }
      const counts = kinds.map(() => 0);
      for (const [key, stack] of stacks) {
        const k = Math.min(1, (now - stack.began) / SLIDE_MS);
        if (k < 1) moving = true;
        if (k === 1 && stack.gone) { stacks.delete(key); moving = true; continue; }
        const e = 1 - (1 - k) ** 3;
        stack.at.set(stack.spot.at.x, 0, stack.spot.at.z);
        stack.at.lerpVectors(stack.from, stack.at, e);
        let [column, high] = [0, 0];
        stack.chips.forEach((kind, i) => {
          if (high === HIGHEST || (i > 0 && kind !== stack.chips[i - 1] && high > 2)) { column = Math.min(COLUMNS.length - 1, column + 1); high = 0; }
          const [cx, cz] = COLUMNS[column]!;
          // No stack is quite straight
          const off = ((i * 7919) % 13) / 13 - 0.5;
          if (counts[kind]! >= MOST) return;
          matrix.makeRotationY(i * 2.4 + off).setPosition(stack.at.x + cx * SIZE.r * 2 + off * 0.012, high * SIZE.h, stack.at.z + cz * SIZE.r * 2 + off * 0.009);
          kinds[kind]!.setMatrixAt(counts[kind]!++, matrix);
          high += 1;
        });
      }
      kinds.forEach((kind, i) => { kind.count = counts[i]!; kind.instanceMatrix.needsUpdate = true; });
    },
  };
}
export type Chips = ReturnType<typeof createChips>;

function markerSkins(name: Marker) {
  const { letters, light, color, dark, ink } = PUCKS[name];
  const top = drawing(256, 256, (g, w) => {
    const c = w / 2;
    disc(g, c, c, c, goldPaint(g, 0, 0, w, w));
    disc(g, c, c, c * 0.88, radial(g, c * 0.8, c * 0.7, c * 1.3, [light, color, dark]));
    ring(g, c, c, c * 0.78, ink, 4);
    g.font = grotesk(letters.length > 1 ? 118 : 158);
    g.letterSpacing = letters.length > 1 ? '-7px' : '0px';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ink;
    g.fillText(letters, c - (letters.length > 1 ? 3 : -2), c + 9);
  });
  top.redraw();
  const face = new THREE.MeshPhysicalMaterial({ map: top.texture, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 0.6 });
  return [gold(), face, face];
}
