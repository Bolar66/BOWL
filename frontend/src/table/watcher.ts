import * as THREE from 'three';
import { toward } from '../studio/parts';
import { between, clamp, FAR, RIM } from './places';

// The bowl of the app watches the game from a bar stool behind the far end of the table

export type Feeling = 'happy' | 'joy' | 'wow' | 'sad' | 'sly';
// What everybody who watches needs to know. look: the weight that moves, tense: 0–1.
export interface Watching { dt: number; now: number; look: THREE.Vector3 | null; tense: number; calm: boolean }

const [BONE, LIME, INK] = ['#F3F5EA', '#D4FF3A', '#14170F'];
const SIZE = 1.25;
const STOOL = -0.62;
const PLACE = FAR - 1.7;
const radiusAt = (y: number) => 1.06 * (1 - (1 - Math.min(1, y)) ** 2.7) ** (1 / 2.7);

function mesh<M extends THREE.Material>(shape: THREE.BufferGeometry, material: M, parent: THREE.Object3D, at: [number, number, number] = [0, 0, 0], shadow = true) {
  const object = new THREE.Mesh(shape, material);
  object.position.set(...at);
  object.castShadow = shadow;
  parent.add(object);
  return object;
}
const skin = (color: string, roughness = 0.4, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });

function createBody(scene: THREE.Scene) {
  const all = new THREE.Group();
  all.position.set(0, STOOL, PLACE);
  all.scale.setScalar(SIZE);
  scene.add(all);
  mesh(new THREE.CylinderGeometry(0.84, 0.78, 0.26, 56), skin('#2E3A22', 0.55), all, [0, -0.13, 0]);
  mesh(new THREE.TorusGeometry(0.845, 0.03, 10, 64), new THREE.MeshBasicMaterial({ color: '#9FC42A' }), all, [0, -0.05, 0], false).rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.09, 0.09, 5, 18), skin('#AEB6B2', 0.3, { metalness: 0.9 }), all, [0, -2.75, 0], false);

  const bowl = new THREE.Group();
  all.add(bowl);
  const profile = [[0.001, 0.02], [0.42, 0.02], [0.45, 0.1], [0.4, 0.16]];
  for (let i = 1; i <= 22; i++) {
    const y = 0.03 + (i / 22) * 0.97;
    profile.push([Math.max(0.4, radiusAt(y)), 0.12 + y]);
  }
  profile.push([1.1, 1.15], [1.09, 1.19], [1.01, 1.19], [0.96, 1.1], [0.8, 0.55], [0.4, 0.32], [0.001, 0.3]);
  mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 64), new THREE.MeshPhysicalMaterial({
    color: BONE, roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 0.8, emissive: BONE, emissiveIntensity: 0.17, side: THREE.DoubleSide,
  }), bowl);

  const face = new THREE.Group();
  face.position.y = 0.12;
  bowl.add(face);
  const onFace = <T extends THREE.Object3D>(object: T, x: number, y: number, out = 0.01) => {
    const r = radiusAt(y) + out;
    const a = Math.asin(x / r);
    object.position.set(x, y, Math.cos(a) * r);
    object.rotation.y = a;
    face.add(object);
    return object;
  };
  const black = skin(INK, 0.25);
  const eyes = [-0.31, 0.31].map(x => {
    const eye = onFace(new THREE.Group(), x, 0.68);
    return {
      side: Math.sign(x), size: 1, lift: 0, tilt: 0,
      ball: mesh(new THREE.SphereGeometry(0.135, 24, 18), black, eye, [0, 0, 0], false),
      shine: mesh(new THREE.SphereGeometry(0.036, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff' }), eye, [0.035, 0.07, 0.046], false),
      brow: mesh(new THREE.CapsuleGeometry(0.026, 0.17, 4, 10), black, eye, [0, 0.235, 0.02], false),
    };
  });
  const cheeks = [-0.56, 0.56].map(x => onFace(new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), skin('#FFB2A3', 0.9)), x, 0.5, 0.012));
  const smile = onFace(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 10, 30, Math.PI), black), 0, 0.5, 0.005);
  const mouth = onFace(new THREE.Group(), 0, 0.42, 0);
  mesh(new THREE.SphereGeometry(0.17, 24, 16), black, mouth, [0, 0, 0], false).scale.set(1, 0.8, 0.2);
  mesh(new THREE.SphereGeometry(0.1, 16, 12), skin('#FF6B5E', 0.5), mouth, [0, -0.06, 0.022], false).scale.set(1, 0.55, 0.2);

  const hands = [-1, 1].map(side => {
    const hand = new THREE.Group();
    all.add(hand);
    mesh(new THREE.SphereGeometry(0.17, 20, 16), skin(LIME, 0.55), hand).scale.set(1, 0.9, 0.95);
    for (const k of [-1, 0, 1]) mesh(new THREE.CapsuleGeometry(0.05, 0.1, 4, 8), skin(LIME, 0.55), hand, [k * 0.095, -0.03, 0.15]).rotation.x = 1.1;
    return { hand, side };
  });
  return { bowl, eyes, cheeks, smile, mouth, hands };
}

export function createWatcher(scene: THREE.Scene) {
  const { bowl, eyes, cheeks, smile, mouth, hands } = createBody(scene);
  const body = { y: 0, v: 0, squash: 0, squashV: 0, yaw: 0, tip: 0, open: 0, up: 0 };
  let feeling: Feeling = 'happy';
  let until = 0;
  let blinkAt = 0;
  let [tense, clock] = [0, 0];
  const leap = (v: number) => {
    if (body.y > 0.001) return;
    body.v = v;
    body.squashV += v * 0.55;
  };

  function bounce(dt: number, now: number, calm: boolean) {
    if (body.y > 0 || body.v > 0) {
      body.v -= 19 * dt;
      body.y += body.v * dt;
      if (body.y <= 0) {
        const land = -body.v;
        body.y = 0;
        body.squashV -= land * 0.75;
        body.v = land > 3.5 ? land * 0.28 : 0;
      }
    } else if ((feeling === 'joy' || feeling === 'wow') && until - now > 500 && !calm) leap(2.8);
    body.squashV += (-body.squash * 210 - body.squashV * 13) * dt;
    body.squash = clamp(body.squash + body.squashV * dt, -0.3, 0.3);
  }
  // Turns towards the weight, bends down when it comes near, and rises to see better when it is exciting
  function turn(dt: number, t: number, look: THREE.Vector3 | null, calm: boolean) {
    const near = look ? clamp(1 - (look.z - PLACE) / 26, 0, 1) : 0;
    const yaw = look ? clamp(Math.atan2(look.x, Math.max(1.6, look.z - PLACE)) * 1.25, -0.7, 0.7) : Math.sin(t * 0.6) * 0.14;
    body.yaw = toward(body.yaw, yaw, 7, dt);
    body.tip = toward(body.tip, look ? near ** 3 * 0.34 : feeling === 'sad' ? 0.2 : 0.02, 6, dt);
    body.up = toward(body.up, tense * 0.3 + (feeling === 'sad' ? -0.18 : 0), 6, dt);
    const shiver = calm ? 0 : tense * Math.sin(t * 46) * 0.012;
    bowl.position.set(shiver, body.y + body.up, tense * 0.12);
    bowl.rotation.set(body.tip - 0.16 + Math.sin(t * 1.7) * 0.02 - body.v * 0.012, body.yaw, Math.sin(t * 2.1) * 0.02 + (feeling === 'sly' ? 0.09 : 0));
  }
  function look(dt: number, t: number) {
    if (t > blinkAt) blinkAt = t + between(1.8, 4.5);
    const shut = blinkAt - t < 0.13 && tense < 0.3;
    const wide = feeling === 'wow' || tense > 0.4;
    for (const e of eyes) {
      const brow = feeling === 'sad' || tense > 0.4 ? -0.36 : feeling === 'sly' ? (e.side > 0 ? 0.4 : -0.05) : 0.1;
      e.size = toward(e.size, wide ? 1.3 : 1, 14, dt);
      e.ball.scale.set(0.82 * e.size, 1.2 * e.size * (shut ? 0.1 : 1) * (feeling === 'joy' ? 0.55 : 1), 0.35);
      e.shine.visible = !shut;
      e.lift = toward(e.lift, wide ? 0.1 : feeling === 'joy' ? 0.05 : 0, 14, dt);
      e.tilt = toward(e.tilt, e.side * brow, 14, dt);
      e.brow.position.y = 0.235 + e.lift;
      e.brow.rotation.z = Math.PI / 2 + e.tilt;
    }
    body.open = toward(body.open, feeling === 'wow' ? 0.95 : feeling === 'joy' ? 0.8 : tense > 0.4 ? 0.32 : 0, 20, dt);
    mouth.visible = body.open > 0.08;
    mouth.scale.set(wide ? 0.62 : 1.12, Math.max(0.05, body.open), 1);
    smile.visible = !mouth.visible;
    smile.rotation.z = feeling === 'sad' ? 0 : Math.PI;
    smile.position.y = feeling === 'sad' ? 0.33 : 0.5;
    for (const c of cheeks) c.visible = feeling !== 'sad';
  }
  // The hands hold the edge of the table, fly up, or go to the cheeks
  function moveHands(dt: number, t: number, calm: boolean) {
    for (const { hand, side } of hands) {
      let to: [number, number, number];
      if (feeling === 'joy' || feeling === 'wow') to = [side * 1.36, 1.55 + Math.abs(Math.sin(t * 9 + side)) * 0.3, 0.6];
      else if (tense > 0.4) {
        const [c, s] = [Math.cos(body.yaw), Math.sin(body.yaw)];
        to = [side * 0.88 * c + 0.86 * s, 0.4 + body.up, 0.86 * c - side * 0.88 * s];
      } else to = [side * 1.2, (RIM - STOOL) / SIZE + 0.13 + (calm ? 0 : Math.max(0, Math.sin(t * 5.2 + side)) * 0.03), (FAR + 0.03 - PLACE) / SIZE];
      const p = hand.position;
      p.set(toward(p.x, to[0], 9, dt), toward(p.y, to[1], 9, dt), toward(p.z, to[2], 9, dt));
      hand.rotation.z = Math.sin(t * 3 + side) * 0.08;
    }
  }

  return {
    feel(wanted: Feeling, ms: number) {
      feeling = wanted;
      until = clock + ms;
      if (wanted === 'wow') leap(4.6);
      if (wanted === 'joy') leap(4);
    },
    squeeze(amount: number) { body.squashV += amount; },
    still() {
      feeling = 'happy';
      until = 0;
      body.y = body.v = body.squash = body.squashV = body.open = 0;
    },
    // Where a weight lands when it flies into the bowl
    inside: () => new THREE.Vector3(between(-0.4, 0.4), STOOL + 0.75 * SIZE, PLACE + between(-0.35, 0.35)),
    update({ dt, now, look: at, tense: stress, calm }: Watching) {
      const t = now / 1000;
      clock = now;
      if (now > until) feeling = 'happy';
      tense = toward(tense, stress, 7, dt);
      bounce(dt, now, calm);
      const squash = body.squash + Math.sin(t * 2.4) * 0.008 - tense * 0.03;
      bowl.scale.set(1 - squash * 0.55, 1 + squash, 1 - squash * 0.55);
      turn(dt, t, at, calm);
      look(dt, t);
      moveHands(dt, t, calm);
    },
  };
}
