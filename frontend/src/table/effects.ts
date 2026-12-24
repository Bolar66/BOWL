import * as THREE from 'three';
import { TABLE } from '../../../shared/shuffleboard';
import { between } from './places';

// Dust of the wax, rings, trails, confetti and the light of the zones

const POINTS = 420;
const RINGS = 6;
const PAPERS = 170;
const PAPER_COLORS = ['#D4FF3A', '#F3F5EA', '#FF7A0F', '#1E86F5', '#FFC94D'];
const TRAIL_LENGTH = 320;
const TRAIL_STEP = 0.1;
const TRAIL_WIDTH = 0.17;

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; full: number; drag: number; r: number; g: number; b: number }
interface Paper { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; a: number; b: number; turn: number }

const flat = (shape: THREE.BufferGeometry) => shape.rotateX(-Math.PI / 2);

function softDot() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.5, '#fff');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

// The path that a weight sweeps into the wax: bright in the colour of its owner behind the weight, and later only a mark
export interface Trail { mesh: THREE.Mesh; add: (x: number, y: number) => void; paint: (dt: number) => void }

function createTrail(scene: THREE.Scene, skin: THREE.Material, hue: string): Trail {
  const position = new Float32Array(TRAIL_LENGTH * 6);
  const tones = new Float32Array(TRAIL_LENGTH * 8);
  const run = new Float32Array(TRAIL_LENGTH);
  const index: number[] = [];
  for (let i = 0; i < TRAIL_LENGTH - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const shape = new THREE.BufferGeometry();
  const places = new THREE.BufferAttribute(position, 3);
  const colors = new THREE.BufferAttribute(tones, 4);
  shape.setAttribute('position', places);
  shape.setAttribute('color', colors);
  shape.setIndex(index);
  shape.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(shape, skin);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);

  const bright = new THREE.Color(hue);
  const mark = new THREE.Color('#6B4316');
  let last: { x: number; y: number } | null = null;
  let [count, far, age, glow] = [0, 0, 0, 1];
  return {
    mesh,
    add(x, y) {
      if (!last) { last = { x, y }; return; }
      const dx = x - last.x;
      const dy = y - last.y;
      const d = Math.hypot(dx, dy);
      if (d < TRAIL_STEP || count >= TRAIL_LENGTH) return;
      const nx = (-dy / d) * TRAIL_WIDTH;
      const ny = (dx / d) * TRAIL_WIDTH;
      position.set([x + nx, 0.0025, -(y + ny), x - nx, 0.0025, -(y - ny)], count * 6);
      far += d;
      run[count++] = far;
      last = { x, y };
      age = 0;
      glow = 1;
      places.needsUpdate = true;
      shape.setDrawRange(0, (count - 1) * 6);
    },
    paint(dt) {
      if (glow === 0) return;
      age += dt;
      glow = age < 0.15 ? 1 : Math.max(0, 1 - (age - 0.15) / 1.2);
      for (let i = 0; i < count; i++) {
        const k = Math.exp((run[i]! - far) / 3.2) * glow;
        const r = mark.r + (bright.r - mark.r) * k;
        const g = mark.g + (bright.g - mark.g) * k;
        const b = mark.b + (bright.b - mark.b) * k;
        const a = 0.1 + 0.6 * k;
        tones.set([r, g, b, a, r, g, b, a], i * 8);
      }
      colors.needsUpdate = true;
    },
  };
}

export function createEffects(scene: THREE.Scene) {
  // Dust and sparks are points. Each has a colour that fades out.
  const at = new Float32Array(POINTS * 3);
  const color = new Float32Array(POINTS * 4);
  const bits: Bit[] = Array.from({ length: POINTS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, full: 1, drag: 1, r: 0, g: 0, b: 0 }));
  const cloud = new THREE.BufferGeometry();
  const places = new THREE.BufferAttribute(at, 3);
  const colors = new THREE.BufferAttribute(color, 4);
  cloud.setAttribute('position', places);
  cloud.setAttribute('color', colors);
  const points = new THREE.Points(cloud, new THREE.PointsMaterial({
    size: 0.1, map: softDot(), vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
  }));
  points.frustumCulled = false;
  scene.add(points);
  const tint = new THREE.Color();
  let nextBit = 0;
  function bit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, hue: string, drag = 2.2) {
    tint.set(hue);
    Object.assign(bits[nextBit]!, { x, y, z, vx, vy, vz, life, full: life, drag, r: tint.r, g: tint.g, b: tint.b });
    nextBit = (nextBit + 1) % POINTS;
  }

  const rings = Array.from({ length: RINGS }, () => {
    const mesh = new THREE.Mesh(flat(new THREE.RingGeometry(0.8, 1, 48)), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, t: 1, size: 1 };
  });
  let nextRing = 0;

  const zones = [[TABLE.one, TABLE.two], [TABLE.two, TABLE.three], [TABLE.three, TABLE.end]] as const;
  const lights = zones.map(([from, to]) => {
    const skin = new THREE.MeshBasicMaterial({ color: '#D4FF3A', transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(flat(new THREE.PlaneGeometry(4, to - from)), skin);
    mesh.position.set(0, 0.004, -(from + to) / 2);
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  });

  const papers: Paper[] = Array.from({ length: PAPERS }, () => ({ x: 0, y: -20, z: 0, vx: 0, vy: 0, vz: 0, life: 0, a: 0, b: 0, turn: 0 }));
  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.2), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), PAPERS);
  paper.frustumCulled = false;
  paper.visible = false;
  scene.add(paper);
  for (let i = 0; i < PAPERS; i++) paper.setColorAt(i, tint.set(PAPER_COLORS[i % PAPER_COLORS.length]!));
  const holder = new THREE.Object3D();
  function flyPapers(dt: number) {
    let alive = false;
    papers.forEach((p, i) => {
      if (p.life > 0) {
        alive = true;
        p.life -= dt;
        const k = 1 - Math.min(1, 1.5 * dt);
        p.vx *= k;
        p.vz *= k;
        p.vy = Math.max(-1.7, p.vy - 9 * dt);
        p.x += (p.vx + Math.sin(p.a) * 0.5) * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.a += p.turn * dt;
        p.b += p.turn * 0.7 * dt;
        if (p.y < 0.03 && Math.abs(p.x) < TABLE.side && p.z > -TABLE.end) { p.y = 0.03; p.turn = 0; }
      }
      holder.position.set(p.x, p.y, p.z);
      holder.rotation.set(p.a, p.b, 0);
      holder.scale.setScalar(p.life > 0 ? Math.min(1, p.life * 2) : 0);
      holder.updateMatrix();
      paper.setMatrixAt(i, holder.matrix);
    });
    paper.instanceMatrix.needsUpdate = true;
    paper.visible = alive;
  }

  // All trails have the same skin. A hidden one keeps its shader ready, so that the first throw does not stutter.
  const wax = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  createTrail(scene, wax, '#000000').mesh.visible = false;
  const trails: Trail[] = [];

  return {
    dust(x: number, y: number, count: number, power: number, hue = '#FFF3D0') {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * 6.283;
        const v = between(0.25, 1) * power;
        bit(x + Math.cos(a) * 0.2, 0.05, -y + Math.sin(a) * 0.2, Math.cos(a) * v, between(0.3, 1) * power * 0.55, Math.sin(a) * v, between(0.3, 0.75), hue);
      }
    },
    // Behind a weight that slides
    spray(x: number, y: number, vx: number, vy: number) {
      bit(x + between(-0.16, 0.16), 0.03, -y + 0.2, vx * 0.12 + between(-0.5, 0.5), between(0.2, 0.7), vy * -0.1 + between(-0.2, 0.4), between(0.25, 0.5), '#FFF6DC');
    },
    puff({ x, y, z }: THREE.Vector3, count: number, hue: string) {
      for (let i = 0; i < count; i++) bit(x, y + 0.1, z, between(-1.4, 1.4), between(0.8, 2.6), between(-1.2, 1.2), between(0.35, 0.8), hue, 2.6);
    },
    ring(x: number, y: number, size: number, hue = '#FFFFFF') {
      const ring = rings[nextRing]!;
      nextRing = (nextRing + 1) % RINGS;
      ring.t = 0;
      ring.size = size;
      ring.mesh.position.set(x, 0.02, -y);
      ring.mesh.material.color.set(hue);
    },
    glow(zone: number, strength = 0.55) {
      const light = lights[zone - 1];
      if (light) light.material.opacity = strength;
    },
    confetti(x: number, y: number, z: number, count: number, power: number) {
      paper.visible = true;
      for (const p of papers.filter(p => p.life <= 0).slice(0, count)) {
        const a = Math.random() * 6.283;
        const v = Math.random() * power * 0.42;
        Object.assign(p, {
          x, y, z, vx: Math.cos(a) * v, vy: between(0.6, 1) * power, vz: Math.sin(a) * v,
          life: between(2.2, 3.8), a: Math.random() * 6, b: Math.random() * 6, turn: between(3, 11),
        });
      }
    },
    trail(hue: string) {
      const trail = createTrail(scene, wax, hue);
      trails.push(trail);
      return trail;
    },
    // The table is waxed for a new round
    wipe() {
      for (const { mesh } of trails.splice(0)) { scene.remove(mesh); mesh.geometry.dispose(); }
    },
    // Before a replay nothing of what has just happened is left in the air
    still() {
      for (const b of bits) b.life = 0;
      for (const p of papers) p.life = 0;
      for (const r of rings) r.t = 1;
      paper.visible = false;
    },
    update(dt: number) {
      bits.forEach((b, i) => {
        if (b.life <= 0) { color[i * 4 + 3] = 0; return; }
        b.life -= dt;
        const k = 1 - Math.min(1, b.drag * dt);
        b.vx *= k;
        b.vz *= k;
        b.vy -= 6 * dt;
        b.x += b.vx * dt;
        b.y = Math.max(b.y > -0.05 ? 0.01 : -0.6, b.y + b.vy * dt);
        b.z += b.vz * dt;
        at.set([b.x, b.y, b.z], i * 3);
        color.set([b.r, b.g, b.b, Math.max(0, b.life / b.full) * 0.9], i * 4);
      });
      places.needsUpdate = colors.needsUpdate = true;
      for (const r of rings) {
        r.t += dt * 2.6;
        r.mesh.visible = r.t < 1;
        if (!r.mesh.visible) continue;
        r.mesh.scale.setScalar(0.25 + (1 - (1 - r.t) ** 3) * r.size);
        r.mesh.material.opacity = (1 - r.t) * 0.8;
      }
      for (const l of lights) {
        l.material.opacity = Math.max(0, l.material.opacity - dt * 0.85);
        l.visible = l.material.opacity > 0;
      }
      for (const t of trails) t.paint(dt);
      if (paper.visible) flyPapers(dt);
    },
  };
}

export type Effects = ReturnType<typeof createEffects>;
