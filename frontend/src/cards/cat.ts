import * as THREE from 'three';
import { mesh, toward } from '../studio/parts';
import { ball, join, roll, sculpt } from './sculpt';

// A ginger cat asleep on the kitchen table, curled up around its own tail. When it gets exciting, it opens its eyes for a
// moment.

const HEAD = [-0.17, 0.2, 0.235] as const;
const round = (degrees: number, r: number, y: number) => {
  const a = (degrees * Math.PI) / 180;
  return [Math.sin(a) * r, y, -Math.cos(a) * r * 0.86] as const;
};
// From the shoulders behind the head, along the back to the hips. 0 is away from the player.
const BACK = Array.from({ length: 11 }, (_, i) => {
  const k = i / 10;
  return { at: round(-84 + k * 228, 0.275, 0.128 + Math.sin(k * Math.PI) * 0.03), r: 0.13 + Math.sin(k * Math.PI * 0.9) * 0.052 };
});
const TAIL = Array.from({ length: 11 }, (_, i) => ({ at: round(120 + i * 11, 0.435 - i * 0.003, 0.056 + (i > 8 ? (i - 8) * 0.014 : 0)), r: 0.06 - i * 0.0014 }));

function body(x: number, y: number, z: number) {
  let d = 9;
  for (const { at, r } of BACK) d = join(d, ball(x, y, z, at, r, 0.95), 0.045);
  // The belly in the middle, lower than the back, and the hip with the hind leg
  d = join(d, ball(x, y, z, [0.02, 0.09, 0.05], 0.2, 0.75), 0.09);
  d = join(d, ball(x, y, z, [0.23, 0.125, 0.15], 0.155, 0.95), 0.03);
  let tail = 9;
  for (let i = 1; i < TAIL.length; i++) tail = Math.min(tail, roll(x, y, z, TAIL[i - 1]!.at, TAIL[i]!.at, TAIL[i - 1]!.r, TAIL[i]!.r));
  d = join(d, tail, 0.02);
  // The front paws under the chin
  d = join(d, roll(x, y, z, [-0.28, 0.06, 0.14], [-0.245, 0.045, 0.42], 0.06, 0.047), 0.03);
  return Math.max(d, -y);
}
function headClay(x: number, y: number, z: number) {
  let d = ball(x, y, z, [0, 0.004, 0], 0.15, 0.88);
  for (const s of [-1, 1]) {
    d = join(d, ball(x, y, z, [s * 0.07, -0.032, 0.062], 0.076), 0.07);
    d = join(d, ball(x, y, z, [s * 0.03, -0.05, 0.13], 0.037), 0.03);
    // An ear: a wide foot and a narrow tip, hollow in front
    const ear = roll(x, y, z * 1.6, [s * 0.08, 0.07, -0.02], [s * 0.112, 0.19, -0.045], 0.06, 0.006);
    d = join(d, Math.max(ear, 0.034 - Math.hypot((x - s * 0.094) / 0.8, (y - 0.115) / 1.5, (z - 0.036) * 1.2)), 0.018);
  }
  return join(d, ball(x, y, z, [0, -0.068, 0.108], 0.04), 0.04);
}
// The face is drawn on the surface of the head
function onFace(x: number, y: number) {
  let z = 0.24;
  while (z > 0 && headClay(x, y, z) > 0.0005) z -= Math.max(0.0008, headClay(x, y, z) * 0.7);
  return z;
}

const [GINGER, STRIPE, CREAM, INNER] = ['#E8893A', '#B4551A', '#FFF1DC', '#F0A590'].map(c => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color];
const between = (v: number, a: number, b: number) => THREE.MathUtils.smoothstep(v, a, b);

function paintBody(x: number, y: number, z: number, out: THREE.Color) {
  const angle = Math.atan2(x, -z / 0.86);
  const far = Math.hypot(x, z / 0.86);
  // The stripes go over the back and end before the middle, and the tail has rings
  const onTail = far > 0.372 && y < 0.115 && z > 0;
  const stripes = onTail ? Math.sin(angle * 20) : Math.sin(angle * 12 + Math.sin(far * 19) * 0.7);
  const strong = onTail ? 1 : between(far, 0.17, 0.25) * between(y, 0.03, 0.12);
  out.copy(GINGER).lerp(STRIPE, between(stripes, 0.3, 0.85) * strong * 0.8);
  // A dark line along the spine
  out.lerp(STRIPE, onTail ? 0 : (1 - between(Math.abs(far - 0.29), 0.008, 0.03)) * between(y, 0.2, 0.26) * 0.6);
  // The paws and the tip of the tail are white
  const paw = between(z, 0.27, 0.33) * between(-x, 0.15, 0.19) * between(0.12 - y, 0, 0.03);
  const tip = between(angle, 3.6 - Math.PI * 2, 3.75 - Math.PI * 2) * between(far, 0.33, 0.36) * between(0.13 - y, 0, 0.03) * (angle < -2 ? 1 : 0);
  out.lerp(CREAM, Math.max(paw, tip));
}
function paintHead(x: number, y: number, z: number, out: THREE.Color) {
  const side = Math.abs(x);
  // Three lines on the forehead and two on the cheeks
  const brow = between(y, 0.03, 0.07) * between(Math.cos(x * 105), 0.25, 0.75) * between(0.065 - side, 0, 0.012) * between(z, -0.06, 0.02);
  const cheek = between(side, 0.1, 0.13) * between(Math.sin(y * 85 + 0.6), 0.3, 0.8) * between(0.05 - y, 0, 0.02);
  out.copy(GINGER).lerp(STRIPE, Math.max(brow, cheek * 0.8));
  const ear = Math.hypot((side - 0.094) / 0.8, (y - 0.115) / 1.5, (z - 0.036) * 1.2);
  out.lerp(INNER, (1 - between(ear, 0.036, 0.044)) * 0.9);
  const muzzle = 1 - between(Math.hypot(x / 1.35, y + 0.066, (z - 0.13) / 1.5), 0.05, 0.075);
  out.lerp(CREAM, muzzle);
}

export function createCat(parent: THREE.Object3D, calm: boolean) {
  const cat = new THREE.Group();
  parent.add(cat);
  const fur = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.95, sheen: 0.7, sheenColor: new THREE.Color('#FFC58A'), sheenRoughness: 0.55, envMapIntensity: 0.35 });
  const trunk = mesh(sculpt(body, [-0.54, -0.02, -0.5], [0.54, 0.44, 0.52], 0.021, paintBody), fur, cat);
  const head = new THREE.Group();
  head.position.set(...HEAD);
  head.rotation.set(-0.3, -0.24, 0.13);
  cat.add(head);
  mesh(sculpt(headClay, [-0.21, -0.17, -0.18], [0.21, 0.23, 0.21], 0.0135, paintHead), fur, head);

  const dark = new THREE.MeshStandardMaterial({ color: '#3A1C0C', roughness: 0.6 });
  mesh(new THREE.SphereGeometry(0.0155, 14, 10).scale(1.25, 0.8, 0.8), new THREE.MeshStandardMaterial({ color: '#D9727A', roughness: 0.4 }), head, [0, -0.026, onFace(0, -0.026) + 0.004], false);
  const white = new THREE.MeshBasicMaterial({ color: '#FFF6E6' });
  // A sleeping eye is a line, and an open one is green with a dark slit
  const closed = new THREE.Group();
  const open = new THREE.Group();
  const [iris, slit] = [new THREE.MeshPhysicalMaterial({ color: '#B9D63A', roughness: 0.15, clearcoat: 1, emissive: '#8FB01E', emissiveIntensity: 0.25 }), new THREE.MeshBasicMaterial({ color: '#0A0C04' })];
  for (const s of [-1, 1]) {
    const z = onFace(s * 0.062, 0.018);
    const turn = s * 0.5;
    const line = mesh(new THREE.TorusGeometry(0.03, 0.0058, 8, 20, Math.PI * 0.84), dark, closed, [s * 0.062, 0.032, z + 0.004], false);
    line.rotation.set(-0.1, turn, Math.PI + 0.25 - s * 0.12);
    const eye = mesh(new THREE.SphereGeometry(0.031, 20, 14).scale(1, 0.9, 0.42), iris, open, [s * 0.062, 0.02, z], false);
    eye.rotation.y = turn;
    mesh(new THREE.SphereGeometry(0.021, 12, 10).scale(0.34, 1, 0.42), slit, eye, [0, 0, 0.0062], false);
    mesh(new THREE.TorusGeometry(0.0165, 0.0042, 8, 14, Math.PI * 0.8), dark, head, [s * 0.0155, -0.042, onFace(s * 0.0155, -0.05) + 0.002], false).rotation.set(0.35, 0, Math.PI + 0.3);
    for (const k of [-1, 0, 1]) {
      const whisker = mesh(new THREE.CylinderGeometry(0.001, 0.002, 0.13, 5).translate(0, 0.065, 0), white, head, [s * 0.05, -0.05 + k * 0.006, onFace(s * 0.05, -0.05)], false);
      whisker.rotation.set(0.35, 0, -s * (1.5 - k * 0.17));
    }
  }
  open.visible = false;
  head.add(closed, open);

  let awake = 0;
  return {
    group: cat,
    // Something is happening: the eyes are open for this many seconds
    wake(seconds: number) { awake = Math.max(awake, seconds); },
    update(t: number, dt: number) {
      awake = Math.max(0, awake - dt);
      closed.visible = awake === 0;
      open.visible = awake > 0;
      head.rotation.x = toward(head.rotation.x, awake > 0 ? -0.46 : -0.3, 5, dt);
      if (calm) return;
      const breath = Math.sin(t * 1.5);
      trunk.scale.set(1 + breath * 0.006, 1 + breath * 0.022, 1 + breath * 0.006);
      head.position.y = HEAD[1] + breath * 0.0035;
    },
  };
}
export type Cat = ReturnType<typeof createCat>;
