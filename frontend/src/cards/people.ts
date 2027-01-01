import * as THREE from 'three';
import { writeLook } from '../../../shared/puppet';
import type { AvatarData } from '../components/Avatar';
import { createActor, type Actor, type Feeling, type Gesture, type Sight } from '../puppet/acting';
import { lookOf } from '../puppet/cast';
import { makeModel, makePuppet, type Puppet } from '../puppet/puppet';
import { inGame } from '../puppet/sewing';
import { mesh, toward } from '../studio/parts';
import { atEdge, RAIL, type Oval } from './places';
import { gold, leather } from './surfaces';

// The other players: their puppets, in chairs behind the edge of the table

const SCALE = 0.55;
const BASE = -0.2;
// The name of a player floats this much above the hat
const ABOVE = 0.2;
// They look a little up at the camera even when they look straight ahead
const TILT = 0.16;

export interface Seated {
  who: AvatarData;
  // Degrees from the far end of the table
  angle: number;
  // out: has given up this hand; away: the connection is lost; won: jumps
  state: 'in' | 'out' | 'away' | 'won';
  acting: boolean;
  // In the shade, so that the one whose turn it is stands out
  aside?: boolean;
  // What the player did last. A new key is a new thing, and it is shown once.
  did?: { key: string; gesture: Gesture; wait?: number } | null;
  // How the player feels. The winner is glad without it.
  feels?: Feeling;
}

// Whom the puppets look at: the angle of the seat whose turn it is, 180 is the player's own seat, and null is nobody
export type Watched = number | null;

interface Sitting {
  puppet: Puppet;
  actor: Actor;
  chair: THREE.Group;
  seat: Seated;
  // Which puppet this is
  made: string;
  lean: number;
  light: number;
  phase: number;
  // Which way it is turned when it does nothing
  turn: number;
  // What it may look at for a moment
  sights: Sight[];
}

// The back of a chair: a round shield that bends around the player, with a golden cord along its edge
function chairShapes() {
  const outline = new THREE.Shape();
  outline.moveTo(-0.5, -0.9);
  outline.bezierCurveTo(-0.62, 0.1, -0.6, 0.66, 0, 0.72);
  outline.bezierCurveTo(0.6, 0.66, 0.62, 0.1, 0.5, -0.9);
  const bend = (x: number) => 0.42 * x * x;
  const pad = new THREE.ExtrudeGeometry(outline, { depth: 0.06, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 5, curveSegments: 28 });
  const { position } = pad.attributes;
  for (let i = 0; i < position!.count; i++) position!.setZ(i, position!.getZ(i) + bend(position!.getX(i)));
  pad.computeVertexNormals();
  const points = outline.getSpacedPoints(48).filter(p => p.y > -0.88);
  const cord = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.x * 1.02, p.y * 1.02, bend(p.x) + 0.1))), 80, 0.016, 8);
  return { pad, cord };
}

// A kitchen chair: two posts, a wide top rail and thin spindles
function woodenBack() {
  const parts: THREE.BufferGeometry[] = [];
  const bend = (x: number) => 0.3 * x * x;
  const rail = new THREE.Shape();
  rail.moveTo(-0.5, 0.34);
  rail.quadraticCurveTo(0, 0.42, 0.5, 0.34);
  rail.quadraticCurveTo(0.58, 0.46, 0.5, 0.58);
  rail.quadraticCurveTo(0, 0.74, -0.5, 0.58);
  rail.quadraticCurveTo(-0.58, 0.46, -0.5, 0.34);
  const top = new THREE.ExtrudeGeometry(rail, { depth: 0.035, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 20 });
  const { position } = top.attributes;
  for (let i = 0; i < position!.count; i++) position!.setZ(i, position!.getZ(i) + bend(position!.getX(i)));
  top.computeVertexNormals();
  parts.push(top);
  for (const [x, r] of [[-0.45, 0.034], [-0.24, 0.018], [-0.08, 0.018], [0.08, 0.018], [0.24, 0.018], [0.45, 0.034]] as const) {
    parts.push(new THREE.CylinderGeometry(r, r * 1.1, 1.34, 12).translate(x, -0.27, bend(x) + 0.018));
  }
  return parts;
}
export type Chairs = 'leather' | 'wood';

const madeOf = (who: AvatarData) => writeLook(lookOf(who));

export function createPeople(scene: THREE.Scene, calm: boolean, chairs: Chairs) {
  const all = new Map<number, Sitting>();
  const model = makeModel();
  let moving = true;
  const chair = chairs === 'leather' ? chairShapes() : null;
  const spindles = chairs === 'wood' ? woodenBack() : [];
  const oak = new THREE.MeshPhysicalMaterial({ color: '#9A5F34', roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.7 });
  const [hide, metal] = [leather(3, 3), gold()];
  hide.color.set('#1C2138');
  hide.envMapIntensity = 2;

  function build(seat: Seated): Sitting {
    const look = lookOf(seat.who);
    const puppet = makePuppet(look, { pose: 'cards', quality: inGame() });
    puppet.group.scale.setScalar(SCALE);
    const back = new THREE.Group();
    if (chair) {
      mesh(chair.pad, hide, back);
      mesh(chair.cord, metal, back, [0, 0, 0], false);
    }
    for (const part of spindles) mesh(part, oak, back);
    scene.add(puppet.group, back);
    const actor = createActor(puppet, { calm, tilt: TILT });
    return { puppet, actor, chair: back, seat, made: writeLook(look), lean: 0, light: 1, phase: Math.random() * 6, turn: 0, sights: [] };
  }
  function remove(id: number, { puppet, chair: back }: Sitting) {
    scene.remove(puppet.group, back);
    puppet.dispose();
    all.delete(id);
  }

  // Everybody looks mostly at the one whose turn it is, and that one at the cards on the table. Now and then they look at their
  // own cards, at each other, and at the player. To look at the player all the time would be staring.
  const ahead = new THREE.Vector3();
  const faceAt = ({ puppet: { group, head } }: Sitting) => new THREE.Vector3(group.position.x, BASE + head.position.y * SCALE, group.position.z);
  function watch(one: Sitting, watched: Watched, table: Oval, eye: THREE.Vector3) {
    const { seat, actor } = one;
    const own = one.puppet.group.position;
    const between = (share: number, y: number) => new THREE.Vector3(THREE.MathUtils.lerp(own.x, table.x, share), y, THREE.MathUtils.lerp(own.z, table.z, share));
    one.sights = [{ at: between(0.35, 0.25), kind: 'thing' }, { at: between(1, 0.1), kind: 'thing' }, { at: eye.clone(), kind: 'player' }];
    for (const other of all.values()) if (other !== one) one.sights.push({ at: faceAt(other), kind: 'puppet' });
    if (seat.state === 'won') actor.lookAt(eye, one.sights);
    else if (seat.acting) actor.lookAt(between(0.5, 0.35), one.sights);
    // In front of the player are the cards that everybody waits for
    else if (watched !== null) { const { x, z } = atEdge(table, watched, watched === 180 ? -0.5 : RAIL); actor.lookAt(ahead.set(x, watched === 180 ? 0.2 : 0.6, z), one.sights); }
    else actor.lookAt(between(1, 0.3), one.sights);
  }

  // What the others think about what somebody just did. Nobody does it at the same moment, and not everybody does anything.
  const BIG: Partial<Record<Gesture, number>> = { slap: 0.75, push: 0.3, wave: 0.5 };
  function react(to: Sitting, { gesture, wait = 0 }: NonNullable<Seated['did']>) {
    const after = wait / 1000;
    if (gesture === 'slap') to.actor.flash('sly', 1.8, after + 0.6);
    if (gesture === 'fold') to.actor.flash('sad', 1.5, after + 0.2);
    if (gesture === 'wave') to.actor.talk(1.1);
    for (const one of all.values()) {
      if (one === to || one.seat.state === 'away' || Math.random() > (BIG[gesture] ?? 0)) continue;
      one.actor.flash(gesture === 'wave' ? 'tense' : Math.random() < 0.7 ? 'wow' : 'sly', 1.2 + Math.random() * 0.6, after + 0.35 + Math.random() * 0.4);
    }
  }
  function applaud(winner: Sitting) {
    for (const one of all.values()) if (one !== winner && one.seat.state !== 'away' && Math.random() < 0.6) one.actor.play('clap', 1.2 + Math.random());
  }

  return {
    show(seats: readonly Seated[], table: Oval, eye: THREE.Vector3, watched: Watched = null) {
      const here = new Set(seats.map(s => s.who.userId));
      for (const [id, one] of all) if (!here.has(id)) remove(id, one);
      for (const seat of seats) {
        let one = all.get(seat.who.userId);
        if (one && one.seat.who.puppet !== seat.who.puppet && one.made !== madeOf(seat.who)) { remove(seat.who.userId, one); one = undefined; }
        const isNew = !one;
        if (!one) all.set(seat.who.userId, one = build(seat));
        // What was done before the player came to the table is not shown again
        const did = !isNew && seat.did && seat.did.key !== one.seat.did?.key ? seat.did : null;
        const wins = !isNew && seat.state === 'won' && one.seat.state !== 'won';
        one.seat = seat;
        if (did) { one.actor.play(did.gesture, (did.wait ?? 0) / 1000); react(one, did); }
        if (wins) applaud(one);
        const { x, z } = atEdge(table, seat.angle, RAIL + 0.2);
        const { group } = one.puppet;
        group.position.set(x, BASE, z);
        // They turn half to the middle of the table and half to the player
        one.turn = Math.atan2(eye.x - x, eye.z - z) * 0.5 + Math.atan2(table.x - x, table.z - z) * 0.5;
        const behind = atEdge(table, seat.angle, RAIL + 0.52);
        one.chair.position.set(behind.x, -0.1, behind.z);
        one.chair.rotation.y = Math.atan2(table.x - behind.x, table.z - behind.z);
        one.actor.feel(seat.state === 'away' ? 'asleep' : seat.state === 'won' ? 'glad' : seat.feels ?? 'plain');
        one.actor.cheer(seat.state === 'won');
        one.actor.ponder(seat.acting);
      }
      for (const one of all.values()) watch(one, watched, table, eye);
    },
    // Puts the model under the table for the first picture, which nobody sees
    trial() {
      model.group.scale.setScalar(0.2);
      model.group.position.y = -0.9;
      scene.add(model.group);
      return () => { scene.remove(model.group); };
    },
    // How high the name of a player is, above the hair or the hat
    nameHeight: (id: number) => { const one = all.get(id); return one ? BASE + one.puppet.tall * SCALE + ABOVE : null; },
    get moving() { return moving; },
    update(t: number, dt: number) {
      moving = false;
      for (const one of all.values()) {
        const { seat: { state, acting, aside }, actor, puppet } = one;
        const goal = state === 'out' || state === 'away' ? -0.16 : acting ? 0.12 : 0;
        if (Math.abs(goal - one.lean) > 0.004 || (state === 'won' && !calm) || actor.busy) moving = true;
        one.lean = toward(one.lean, goal, 6, dt);
        one.light = toward(one.light, state === 'out' ? 0.5 : state === 'away' ? 0.3 : aside ? 0.58 : 1, 6, dt);
        const hop = state === 'won' && !calm ? Math.abs(Math.sin(t * 6 + one.phase)) * 0.12 : 0;
        puppet.group.position.y = BASE + hop;
        actor.update(t, dt);
        puppet.group.rotation.set(one.lean + actor.lean, one.turn + actor.turn, actor.sway, 'YXZ');
        puppet.light(one.light);
      }
    },
    dispose() { model.dispose(); for (const [id, one] of all) remove(id, one); },
  };
}
export type People = ReturnType<typeof createPeople>;
