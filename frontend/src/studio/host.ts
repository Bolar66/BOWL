import * as THREE from 'three';
import type { Frame } from './cue';
import { BONE, china, glow, LIME, mat, mesh, random, RED, toward } from './parts';
import { studioFx, voiceLevel } from './sound';

// The host of the show: the bowl of the app itself, with a face, a bow tie and two hands without arms

export type Feeling = 'happy' | 'joy' | 'wow' | 'sad' | 'sly';

const STAGE_Y = 0.8;
export const HOST_PLACE = new THREE.Vector3(0, STAGE_Y, -1.4);
export const IN_BOWL = new THREE.Vector3(0, 2.05, -1.4);

const radiusAt = (y: number) => 1.06 * (1 - (1 - Math.min(1, y)) ** 2.7) ** (1 / 2.7);

function bowlProfile() {
  const profile = [[0.001, 0.02], [0.42, 0.02], [0.45, 0.1], [0.4, 0.16]];
  for (let i = 1; i <= 22; i++) {
    const y = 0.03 + (i / 22) * 0.97;
    profile.push([Math.max(0.4, radiusAt(y)), 0.12 + y]);
  }
  profile.push([1.1, 1.15], [1.09, 1.19], [1.01, 1.19], [0.96, 1.1], [0.8, 0.55], [0.4, 0.32], [0.001, 0.3]);
  return profile.map(([x, y]) => new THREE.Vector2(x, y));
}

// Small balls that stay in the bowl: [x, z, colour]
const CONTENTS: [number, number, string][] = [
  [-0.45, -0.2, '#6BB8FF'], [0.4, -0.3, '#FF8A5C'], [0, 0.15, LIME], [0.1, -0.5, '#C79BFF'], [-0.2, 0.45, '#FFC94D'], [0.5, 0.25, '#7ADB8F'],
];

export function createHost(scene: THREE.Scene) {
  const host = new THREE.Group();
  host.position.copy(HOST_PLACE);
  scene.add(host);
  mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.68, 56), mat('#20251A', 0.3), scene, [0, 0.34, -1.4]);
  mesh(new THREE.CylinderGeometry(0.76, 0.7, 0.07, 56), mat('#3a4130', 0.3), scene, [0, 0.71, -1.4]);
  mesh(new THREE.TorusGeometry(0.925, 0.025, 8, 60), glow(LIME), scene, [0, 0.04, -1.4], false).rotation.x = Math.PI / 2;

  const bowl = new THREE.Group();
  host.add(bowl);
  mesh(new THREE.LatheGeometry(bowlProfile(), 64), china(BONE), bowl);
  const contents = CONTENTS.map(([x, z, color]) => ({ ball: mesh(new THREE.SphereGeometry(0.27, 24, 16), china(color), bowl, [x, 1.02, z]), y: 0, v: 0 }));

  // The parts of the face follow the curve of the bowl
  const face = new THREE.Group();
  face.position.y = 0.12;
  bowl.add(face);
  const onFace = <T extends THREE.Object3D>(object: T, x: number, y: number, out = 0.01): T => {
    const r = radiusAt(y) + out;
    const a = Math.asin(x / r);
    object.position.set(x, y, Math.cos(a) * r);
    object.rotation.y = a;
    face.add(object);
    return object;
  };
  const black = mat('#14170F', 0.25);
  const eyes = [-0.31, 0.31].map(x => {
    const eye = onFace(new THREE.Group(), x, 0.68);
    const ball = mesh(new THREE.SphereGeometry(0.135, 24, 18), black, eye, [0, 0, 0], false);
    const shine = mesh(new THREE.SphereGeometry(0.036, 10, 8), glow('#fff'), eye, [0.035, 0.07, 0.046], false);
    const brow = mesh(new THREE.CapsuleGeometry(0.026, 0.17, 4, 10), black, eye, [0, 0.235, 0.02], false);
    return { ball, shine, brow, side: Math.sign(x), size: 1, lift: 0, tilt: 0 };
  });
  const cheeks = [-0.56, 0.56].map(x => onFace(new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), mat('#FFB2A3', 0.9)), x, 0.5, 0.012));
  const smile = onFace(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.028, 10, 30, Math.PI), black), 0, 0.5, 0.005);
  const mouth = onFace(new THREE.Group(), 0, 0.42, 0);
  mesh(new THREE.SphereGeometry(0.17, 24, 16), black, mouth, [0, 0, 0], false).scale.set(1, 0.8, 0.2);
  mesh(new THREE.SphereGeometry(0.1, 16, 12), mat(RED, 0.5), mouth, [0, -0.06, 0.022], false).scale.set(1, 0.55, 0.2);

  // A bow tie at the foot of the bowl
  const tie = new THREE.Group();
  tie.position.set(0, 0.12, 0.54);
  bowl.add(tie);
  for (const side of [-1, 1]) {
    const half = mesh(new THREE.ConeGeometry(0.13, 0.24, 4), mat(LIME, 0.5), tie, [side * 0.13, 0, 0]);
    half.rotation.z = (side * Math.PI) / 2;
    half.scale.z = 0.55;
  }
  mesh(new THREE.SphereGeometry(0.06, 14, 10), mat('#A9CC2A', 0.5), tie, [0, 0, 0.03]);

  // The right hand has a microphone
  const hands = [-1, 1].map(side => {
    const hand = new THREE.Group();
    host.add(hand);
    mesh(new THREE.SphereGeometry(0.17, 20, 16), mat(LIME, 0.55), hand).scale.set(1, 1.05, 0.8);
    const thumb = mesh(new THREE.CapsuleGeometry(0.055, 0.1, 4, 10), mat(LIME, 0.55), hand, [-side * 0.14, 0.08, 0.06]);
    thumb.rotation.z = side * 0.8;
    if (side === 1) {
      const microphone = new THREE.Group();
      microphone.position.set(0, 0.06, 0.13);
      microphone.rotation.set(-0.35, 0, 0.3);
      hand.add(microphone);
      mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.38, 12), mat('#14170F', 0.4), microphone);
      mesh(new THREE.SphereGeometry(0.085, 16, 12), mat('#8b9180', 0.35, { metalness: 0.5 }), microphone, [0, 0.23, 0]);
    }
    return { hand, side };
  });

  // The host has weight: it jumps, lands, and is squeezed like something soft
  const body = { y: 0, v: 0, squash: 0, squashV: 0, yaw: 0, tip: 0, open: 0 };
  let feeling: Feeling = 'happy';
  let feelingUntil = 0;
  let blink = 0;
  const leap = (v: number) => {
    if (body.y > 0.001) return;
    body.v = v;
    body.squashV += v * 0.55;
  };

  function move({ dt, now, calm, cue }: Frame) {
    if (body.y > 0 || body.v > 0) {
      body.v -= 21 * dt;
      body.y += body.v * dt;
      if (body.y > 0) return;
      const hit = -body.v;
      body.y = 0;
      body.squashV -= hit * 0.75;
      body.v = hit > 3.5 ? hit * 0.28 : 0;
      contents.forEach(c => { c.v = hit * random(0.25, 0.6); });
      if (hit > 6) { studioFx.land(); cue.shake = 0.7; }
    } else if ((feeling === 'joy' || feeling === 'wow') && feelingUntil - now > 500 && !calm) leap(2.9);
  }

  function showFace(t: number, dt: number, talking: boolean) {
    if (t > blink) blink = t + random(1.8, 4.5);
    const shut = blink - t < 0.13 ? 0.1 : 1;
    for (const e of eyes) {
      e.size = toward(e.size, feeling === 'wow' ? 1.28 : 1, 14, dt);
      e.ball.scale.set(0.82 * e.size, 1.2 * e.size * shut * (feeling === 'joy' ? 0.55 : 1), 0.35);
      e.shine.visible = shut === 1;
      e.shine.position.x = 0.035 + Math.sin(t * 0.9) * 0.012;
      e.lift = toward(e.lift, feeling === 'wow' ? 0.1 : feeling === 'joy' ? 0.05 : 0, 14, dt);
      e.tilt = toward(e.tilt, e.side * (feeling === 'sad' ? -0.38 : feeling === 'sly' ? (e.side > 0 ? 0.4 : -0.05) : 0.1), 14, dt);
      e.brow.position.y = 0.235 + e.lift;
      e.brow.rotation.z = Math.PI / 2 + e.tilt;
    }
    // The mouth follows the recorded voice, or moves by itself when only the bubble is seen
    const level = voiceLevel();
    const words = level === null ? 0.35 + Math.abs(Math.sin(t * 13) * Math.sin(t * 7.3)) * 0.75 : Math.min(1.05, level * 5.5);
    body.open = toward(body.open, talking ? words : feeling === 'wow' ? 0.95 : feeling === 'joy' ? 0.8 : 0, 24, dt);
    mouth.visible = body.open > 0.08;
    mouth.scale.set(feeling === 'wow' ? 0.72 : 1.12, Math.max(0.05, body.open), 1);
    smile.visible = !mouth.visible;
    smile.rotation.z = feeling === 'sad' ? 0 : Math.PI;
    smile.position.y = feeling === 'sad' ? 0.33 : 0.5;
    cheeks.forEach(c => { c.visible = feeling !== 'sad'; });
  }

  function moveHands({ t, dt, pulse, cue }: Frame, juggling: boolean) {
    const { gaze, talking, view } = cue;
    for (const { hand, side } of hands) {
      let [x, y, z] = [side * 1.32, 0.62 + Math.sin(t * 2 + side) * 0.05 + pulse * 0.05, 0.55];
      if (juggling) [x, y, z] = [side * 1.12, 1.25 + Math.sin(t * 5 + (side > 0 ? 0 : Math.PI)) * 0.18, 0.75];
      else if (feeling === 'joy' || feeling === 'wow') [x, y] = [side * 1.28, 1.5 + Math.abs(Math.sin(t * 9 + side)) * 0.3];
      // Out of the way of a close-up
      else if (view === 'player') [x, y, z] = [side * 0.6, 0.5, 1.2];
      // Points at the one it talks about
      else if (gaze && side === Math.sign(gaze.x || -1)) [x, y, z] = [side * 1.55, 0.95, gaze.z < -1.4 ? -0.1 : 0.5];
      else if (talking && side === 1) [x, y, z] = [0.74, 0.5, 1.22];
      else if (talking) [x, y, z] = [-1.34 + Math.sin(t * 3) * 0.15, 0.8 + Math.sin(t * 4.1) * 0.18, 0.8];
      else if (feeling === 'sad') y = 0.25;
      const at = hand.position;
      at.set(toward(at.x, x, 9, dt), toward(at.y, y - body.y * 0.12, 9, dt), toward(at.z, z, 9, dt));
      hand.rotation.z = Math.sin(t * 3 + side) * 0.1;
    }
  }

  return {
    bowl,
    contents,
    feel(wanted: Feeling, ms = 2500) {
      feeling = wanted;
      feelingUntil = performance.now() + ms;
      if (wanted === 'wow') leap(5.2);
      if (wanted === 'joy') leap(4.2);
    },
    // The bowl gives in a little when something leaves it or falls into it
    squeeze(amount: number) { body.squashV += amount; },
    hide() { host.visible = false; },
    // The host is on the stage, or drops there from the roof
    enter(drop: boolean) {
      host.visible = true;
      Object.assign(body, drop ? { y: 5.5, v: -1 } : { y: 0, v: 0 });
    },
    update(frame: Frame, juggling: boolean) {
      const { now, t, dt, pulse, cue } = frame;
      const { gaze, view, talking } = cue;
      if (now > feelingUntil) feeling = 'happy';
      move(frame);
      body.squashV += (-body.squash * 210 - body.squashV * 13) * dt;
      body.squash = THREE.MathUtils.clamp(body.squash + body.squashV * dt, -0.3, 0.3);
      const squash = body.squash + Math.sin(t * 2.4) * 0.007 + pulse * 0.022;
      bowl.scale.set(1 - squash * 0.55, 1 + squash, 1 - squash * 0.55);
      // Turns towards what it looks at, and tips over to let the players see into the bowl
      const wanted = gaze
        ? THREE.MathUtils.clamp(Math.atan2(gaze.x - host.position.x, gaze.z - host.position.z), -1.15, 1.15) * (gaze.z < -1.4 ? 0.75 : 1)
        : Math.sin(t * 0.7) * 0.11;
      body.yaw = toward(body.yaw, view === 'peek' ? 0 : wanted, 6, dt);
      body.tip = toward(body.tip, view === 'peek' ? 0.9 : 0, 6, dt);
      host.position.y = STAGE_Y + body.y + body.tip * 0.35;
      const nod = talking ? Math.sin(t * 9) * 0.025 : 0;
      bowl.rotation.set(
        body.tip - 0.2 + Math.sin(t * 1.7) * 0.02 + nod + (feeling === 'sad' ? 0.17 : 0) - body.v * 0.012,
        body.yaw,
        Math.sin(t * 2.1) * 0.02 + (feeling === 'sly' ? 0.09 : 0),
      );
      for (const c of contents) {
        c.v -= 13 * dt;
        c.y += c.v * dt;
        if (c.y < 0) { c.y = 0; c.v = c.v < -0.8 ? -c.v * 0.35 : 0; }
        c.ball.position.y = 1.02 + c.y;
      }
      showFace(t, dt, talking);
      moveHands(frame, juggling);
    },
  };
}

export type Host = ReturnType<typeof createHost>;
