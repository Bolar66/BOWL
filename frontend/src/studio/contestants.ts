import * as THREE from 'three';
import type { Frame } from './cue';
import { beam, blob, BONE, china, drawing, fit, font, glow, halo, INK, LIME, mat, mesh, random, roundPatch, toward, type Drawing } from './parts';
import { colorOfPerson, drawFace, type Person } from './screen';

// The other players: game pieces in their own colours, each with their own face, behind their podiums

const HEAD = 0.37;
export const PAWN = [[0.001, 0], [0.34, 0], [0.36, 0.08], [0.3, 0.16], [0.2, 0.42], [0.15, 0.66], [0.2, 0.74], [0.001, 0.78]].map(([x, y]) => new THREE.Vector2(x, y));

// Where they stand: an arch around the host, higher towards the middle, so that nobody is behind anybody. With few
// players everyone is bigger. [side, height, depth, turn]
type Seat = [number, number, number, number];
const SEATS: Record<string, Seat> = {
  mid: [0, 1.78, -4.7, 0], inL: [-2.02, 0.8, -3.2, 0.26], inR: [2.02, 0.8, -3.2, -0.26], outL: [-3.02, 0.2, -1.55, 0.5], outR: [3.02, 0.2, -1.55, -0.5],
};
const PLACES: string[][] = [[], ['mid'], ['inL', 'inR'], ['inL', 'mid', 'inR'], ['outL', 'inL', 'inR', 'outR'], ['outL', 'inL', 'mid', 'inR', 'outR']];

export interface Contestant {
  who: Person;
  group: THREE.Group;
  pawn: THREE.Group;
  head: THREE.Mesh;
  lamp: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  shine: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  // Shows the score, or for a moment what the question gave
  plate: Drawing<[number, string?]>;
  face: Drawing<[]>;
  // The place on the stage, and the height of the platform
  home: number;
  // Jumping: height, speed and until when it goes on
  y: number;
  v: number;
  joy: number;
  // Leaning forwards (glad) or back (disappointed), and spinning around
  lean: number;
  spin: number;
  // How far the podium has risen from the floor
  rise: number;
  up: number;
  phase: number;
}

// A podium that is narrower at the foot
function podiumShape() {
  const s = new THREE.Shape();
  const [T, B, H, c] = [0.53, 0.37, 1.12, 0.13];
  s.moveTo(-B + c, 0);
  s.lineTo(B - c, 0);
  s.quadraticCurveTo(B, 0, B + 0.02, c);
  s.lineTo(T, H - c);
  s.quadraticCurveTo(T + 0.01, H, T - c, H);
  s.lineTo(-T + c, H);
  s.quadraticCurveTo(-T - 0.01, H, -T, H - c);
  s.lineTo(-B - 0.02, c);
  s.quadraticCurveTo(-B, 0, -B + c, 0);
  const geometry = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 8 });
  geometry.translate(0, 0, -0.15);
  return geometry;
}

function throwAway(object: THREE.Object3D) {
  object.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    const material = o.material as THREE.MeshBasicMaterial;
    // The soft light is shared by the whole studio
    if (material.map && material.blending !== THREE.AdditiveBlending) material.map.dispose();
    material.dispose();
  });
}

export function createContestants(scene: THREE.Scene) {
  const cast = new Map<number, Contestant>();

  // The leader wears a crown
  const crown = new THREE.Group();
  const gold = mat('#FFC93D', 0.22, { metalness: 0.85, emissive: '#5a3d00', side: THREE.DoubleSide });
  mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.12, 20, 1, true), gold, crown, [0, 0.06, 0]);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    mesh(new THREE.ConeGeometry(0.066, 0.17, 4), gold, crown, [Math.sin(a) * 0.185, 0.19, Math.cos(a) * 0.185]);
    mesh(new THREE.SphereGeometry(0.032, 10, 8), glow('#FFF1B8'), crown, [Math.sin(a) * 0.185, 0.285, Math.cos(a) * 0.185], false);
  }

  function build(who: Person): Contestant {
    const color = colorOfPerson(who);
    const group = new THREE.Group();
    scene.add(group);
    // The light on the floor of the own stand
    halo(group, color, [2.6, 2.6], 0.16, [0, 0.02, -0.2], true);
    const pawn = new THREE.Group();
    pawn.position.set(0, 0.5, -0.45);
    group.add(pawn);
    mesh(new THREE.LatheGeometry(PAWN, 32), china(color), pawn);
    const head = mesh(new THREE.SphereGeometry(HEAD, 32, 22), china(color), pawn, [0, 1.03, 0]);
    const face = drawing(256, 256, g => drawFace(g, who, 128, 128, 122, BONE));
    face.redraw();
    const front = mesh(roundPatch(HEAD, 0.31), new THREE.MeshBasicMaterial({ map: face.texture, transparent: true }), head, [0, 0, 0], false);
    // The players look a little up, towards the camera
    front.rotation.x = -0.1;
    mesh(podiumShape(), mat('#262B1F', 0.4), group);
    const plate = drawing(400, 330, (g, w, h, score: number, note?: string) => {
      const good = note?.startsWith('+');
      blob(g, 0, 0, w, h, 44, good ? LIME : note ? '#4a211c' : '#0C0F08');
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = good ? INK : BONE;
      fit(g, who.username, w - 40, 68, 600);
      g.fillText(who.username, w / 2, 86);
      g.font = font(142);
      fit(g, note ?? String(score), w - 40, 142);
      g.fillText(note ?? String(score), w / 2, 218);
    });
    plate.redraw(who.score);
    mesh(new THREE.PlaneGeometry(0.82, 0.68), new THREE.MeshBasicMaterial({ map: plate.texture, transparent: true, fog: false }), group, [0, 0.69, 0.186], false);
    const lamp = mesh(new THREE.CapsuleGeometry(0.045, 0.7, 4, 12), glow('#2F3527'), group, [0, 1.17, 0.06], false);
    lamp.rotation.z = Math.PI / 2;
    const shine = halo(group, LIME, [2.1, 0.9], 0, [0, 1.17, 0.1]);
    return { who, group, pawn, head, lamp, shine, plate, face, home: 0, y: 0, v: 0, joy: 0, lean: 0, spin: 0, rise: 1, up: 1, phase: random(0, 6) };
  }

  const list = () => [...cast.values()];

  function setLamp(c: Contestant, on: boolean) { c.lamp.material.color.set(on ? LIME : '#2F3527'); }

  return {
    list,
    find: (userId: number | null) => (userId === null ? undefined : cast.get(userId)),
    // Everyone goes to their own place. A stand of the player's own reaches down to the floor.
    seat(people: readonly Person[]) {
      for (const c of cast.values()) { if (crown.parent === c.head) crown.removeFromParent(); scene.remove(c.group); throwAway(c.group); }
      cast.clear();
      const places = PLACES[Math.min(people.length, 5)]!;
      const size = people.length < 3 ? 1.24 : people.length === 3 ? 1.12 : 1;
      people.slice(0, 5).forEach((who, i) => {
        const c = build(who);
        const [x, y, z, turn] = SEATS[places[i]!]!;
        c.home = y;
        c.group.position.set(x * (people.length < 4 ? 1.12 : 1), y, z);
        c.group.rotation.y = turn;
        c.group.scale.setScalar(size);
        const height = Math.max(0.05, y / size);
        mesh(new THREE.CylinderGeometry(0.86, 0.86, height, 48), mat('#1B2015', 0.35), c.group, [0, -height / 2, -0.2]);
        const rim = mesh(new THREE.TorusGeometry(0.865, 0.022, 8, 60), glow(colorOfPerson(who)), c.group, [0, -0.02, -0.2], false);
        rim.rotation.x = Math.PI / 2;
        cast.set(who.userId, c);
      });
    },
    crownTo(c: Contestant | undefined) {
      if (c && crown.parent === c.head) return;
      crown.removeFromParent();
      if (!c) return;
      c.head.add(crown);
      crown.position.set(0, 0.33, -0.02);
      crown.rotation.set(-0.08, 0, -0.14);
      crown.scale.setScalar(0.001);
    },
    hop(c: Contestant, speed = 3) { if (c.y <= 0.001) c.v = speed; },
    // The lamp of the podium tells who has answered
    lock(c: Contestant, on: boolean) {
      c.who.locked = on;
      setLamp(c, on);
    },
    // From where a player throws something
    handOf: (c: Contestant) => c.group.position.clone().add(new THREE.Vector3(0, 1.7 * c.group.scale.x, 0.2)),
    // The podiums show the scores again
    rest() {
      for (const c of cast.values()) {
        c.plate.redraw(c.who.score);
        c.lean = 0;
        c.who.locked = false;
        setLamp(c, false);
      }
    },
    update({ now, t, dt, pulse, cue }: Frame) {
      for (const c of cast.values()) {
        c.rise = toward(c.rise, c.up, 5.5, dt);
        c.group.position.y = c.home - (1 - c.rise) * (c.home + 3.4);
        c.v -= 15 * dt;
        c.y += c.v * dt;
        if (c.y <= 0) { c.y = 0; c.v = now < c.joy ? random(2.2, 3.4) : 0; }
        c.spin = toward(c.spin, 0, 4, dt);
        c.pawn.position.y = 0.5 + c.y + pulse * 0.03;
        c.pawn.scale.y = 1 + THREE.MathUtils.clamp(c.v * 0.03, -0.1, 0.1) - pulse * 0.02;
        c.pawn.rotation.set(toward(c.pawn.rotation.x, c.lean, 6, dt), c.spin, Math.sin(t * 1.6 + c.phase) * 0.035);
        c.head.rotation.x = c.who.locked ? 0.08 : cue.answering ? Math.sin(t * 2.2 + c.phase) * 0.09 + 0.1 : 0;
        c.shine.material.opacity = toward(c.shine.material.opacity, c.who.locked ? 0.5 : 0, 8, dt);
      }
      if (crown.parent) {
        crown.scale.setScalar(toward(crown.scale.x, 1.15, 7, dt));
        crown.rotation.y = t * 0.6;
      }
    },
  };
}

// The light that follows the player whose turn it is
export function createSpotlight(scene: THREE.Scene) {
  const { cone, strength } = beam('#FFF7E0', 0, 1.15, 32);
  cone.position.set(0, 9, -2);
  scene.add(cone);
  const pool = halo(scene, '#FFF7E0', [3.4, 3.4], 0, [0, 0.05, -2], true);
  return ({ dt, cue: { lit } }: Frame) => {
    if (lit) {
      const { x, z } = lit.group.position;
      cone.position.set(toward(cone.position.x, x, 5, dt), lit.home + 8.4, toward(cone.position.z, z - 0.3, 5, dt));
    }
    strength.value = toward(strength.value, lit ? 0.3 : 0, 6, dt);
    pool.position.set(cone.position.x, cone.position.y - 8.37, cone.position.z + 0.1);
    pool.material.opacity = strength.value * 0.9;
  };
}
