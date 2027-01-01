import * as THREE from 'three';
import { toward } from '../studio/parts';
import { between, clamp, EDGE, FAR, RIM } from './places';
import type { Watching } from './watcher';

// Small balls sit on the edges of the table. They look at the weight, hop when something happens and gasp when it is close.

const COLORS = ['#6BB8FF', '#FF8A5C', '#D4FF3A', '#C79BFF', '#FFC94D', '#7ADB8F', '#F3F5EA'];
// The picture from above shows only the table, so they are on a layer of their own
export const CROWD_LAYER = 1;

// Each has a place across the table and along it, and a size
// The puppets of the players are between the bowl and these (fans.ts)
const BEHIND = [[-2.84, 0.27], [2.86, 0.24]] as const;
const LEFT = [[-27.7, 0.24], [-26.75, 0.3], [-25.6, 0.22], [-24.75, 0.28], [-23.3, 0.25], [-21.9, 0.3]] as const;
const RIGHT = [[-27.8, 0.29], [-26.8, 0.22], [-26.05, 0.27], [-24.6, 0.24], [-23.7, 0.3], [-22, 0.23]] as const;
const PLACES = [
  ...BEHIND.map(([x, r]) => ({ x, z: FAR, r })),
  ...LEFT.map(([z, r]) => ({ x: -EDGE - 0.03, z, r })),
  ...RIGHT.map(([z, r]) => ({ x: EDGE + 0.03, z, r })),
];

export function createCrowd(scene: THREE.Scene) {
  const round = new THREE.SphereGeometry(1, 28, 20);
  const small = new THREE.SphereGeometry(1, 12, 10);
  const bodies = new THREE.InstancedMesh(round, new THREE.MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 0.7 }), PLACES.length);
  const eyes = new THREE.InstancedMesh(small, new THREE.MeshStandardMaterial({ color: '#14170F', roughness: 0.25 }), PLACES.length * 2);
  const shines = new THREE.InstancedMesh(small, new THREE.MeshBasicMaterial({ color: '#fff' }), PLACES.length * 2);
  const parts = [bodies, eyes, shines];
  bodies.castShadow = true;
  for (const m of parts) {
    m.frustumCulled = false;
    m.layers.set(CROWD_LAYER);
    scene.add(m);
  }
  const balls = PLACES.map((place, i) => {
    bodies.setColorAt(i, new THREE.Color(COLORS[(i * 3 + (i >> 2)) % COLORS.length]!));
    return { ...place, up: 0, v: 0, squash: 0, squashV: 0, yaw: 0, tip: 0, wide: 0, phase: Math.random() * 6, blinkAt: Math.random() * 4, wait: -1, power: 0 };
  });
  type Ball = (typeof balls)[number];
  const holder = new THREE.Object3D();
  const part = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  let [clock, partyUntil, fearUntil] = [0, 0, 0];

  function hopOn(b: Ball, dt: number, partying: boolean, calm: boolean) {
    if (b.wait >= 0) {
      b.wait -= dt;
      if (b.wait < 0 && b.up < 0.01 && !calm) { b.v = b.power; b.squashV += b.power * 0.6; }
    }
    if (partying && b.up <= 0 && b.v <= 0 && Math.random() < dt * 5 && !calm) { b.v = between(1.6, 3.4); b.squashV += 1.4; }
    if (b.up > 0 || b.v > 0) {
      b.v -= 17 * dt;
      b.up += b.v * dt;
      if (b.up <= 0) { b.up = 0; b.squashV += b.v * 0.8; b.v = 0; }
    }
    b.squashV += (-b.squash * 260 - b.squashV * 13) * dt;
    b.squash = clamp(b.squash + b.squashV * dt, -0.35, 0.35);
  }

  return {
    // A wave of hops that starts from the place where something happened
    hop(power: number, x = 0, y = 28) {
      for (const b of balls) {
        b.wait = Math.hypot(b.x - x, b.z + y) * 0.035 + Math.random() * 0.08;
        b.power = power * between(0.75, 1.2);
      }
    },
    party(ms: number) { partyUntil = clock + ms; },
    gasp(ms: number) { fearUntil = clock + ms; },
    still() {
      partyUntil = fearUntil = 0;
      for (const b of balls) { b.up = b.v = b.squash = b.squashV = 0; b.wait = -1; }
    },
    update({ dt, now, look, tense, calm }: Watching, eye: THREE.Vector3) {
      const t = now / 1000;
      clock = now;
      const scared = now < fearUntil || tense > 0.4;
      balls.forEach((b, i) => {
        hopOn(b, dt, now < partyUntil, calm);
        const dx = look ? look.x - b.x : -b.x * 0.4;
        const dz = look ? look.z - b.z : 9;
        b.yaw = toward(b.yaw, clamp(Math.atan2(dx, dz), -1.9, 1.9), 8, dt);
        b.tip = toward(b.tip, look ? 0.22 : 0, 6, dt);
        b.wide = toward(b.wide, scared ? 1 : 0, 12, dt);
        if (t > b.blinkAt) b.blinkAt = t + between(1.6, 5);
        const shut = b.blinkAt - t < 0.12 && !scared;
        const s = b.squash + Math.sin(t * 2.6 + b.phase) * 0.015 - b.wide * 0.05;
        holder.position.set(b.x, RIM + b.up + b.r * (1 + s) * 0.96, b.z);
        holder.rotation.set(b.tip, b.yaw, Math.sin(t * 1.9 + b.phase) * 0.05, 'YXZ');
        // One that would sit right in front of the camera steps aside
        const size = b.r * THREE.MathUtils.smoothstep(Math.hypot(eye.x - b.x, eye.y - RIM, eye.z - b.z), 1, 1.5);
        holder.scale.set(size * (1 - s * 0.5), size * (1 + s), size * (1 - s * 0.5));
        holder.updateMatrix();
        bodies.setMatrixAt(i, holder.matrix);
        [-1, 1].forEach((side, k) => {
          const big = 1 + b.wide * 0.35;
          part.position.set(side * 0.34, 0.2, 0.9);
          part.rotation.set(0, side * 0.36, 0);
          part.scale.set(0.135 * big, (shut ? 0.03 : 0.215) * big, 0.08);
          part.updateMatrix();
          eyes.setMatrixAt(i * 2 + k, matrix.multiplyMatrices(holder.matrix, part.matrix));
          part.position.set(side * 0.34 + 0.045, 0.29, 0.965);
          part.scale.setScalar(shut ? 0 : 0.045);
          part.updateMatrix();
          shines.setMatrixAt(i * 2 + k, matrix.multiplyMatrices(holder.matrix, part.matrix));
        });
      });
      for (const m of parts) m.instanceMatrix.needsUpdate = true;
    },
  };
}
