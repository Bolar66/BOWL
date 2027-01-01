import * as THREE from 'three';
import type { Puppet } from './puppet';
import type { ArmJoints } from './body';
import { KIND } from './eyes';
import type { P3 } from './sewing';
import { ease } from './shapes';

// Makes a puppet act. It pays attention to one thing at a time, and not for long: eyes that never move would stare. Its face
// shows how it feels, its hands do what the player does, and in between it has small habits.

export type Feeling = 'plain' | 'glad' | 'sad' | 'tense' | 'asleep' | 'wow' | 'sly';

interface Face {
  // How much the lips are opened, how wide they are, and how much their corners rise
  open: number; wide: number; smile: number;
  // How much the brows rise, how much their inner ends do, and how much more only one of them
  brow: number; worry: number; quirk: number;
  // How far the upper lid is down, and how far the lower one is up
  lid: number; low: number;
}
const FACES: Record<Feeling, Face> = {
  plain: { open: 0.82, wide: 1.04, smile: 0.026, brow: 0.012, worry: 0.03, quirk: 0, lid: 0.12, low: 0.16 },
  glad: { open: 1.3, wide: 1.1, smile: 0.05, brow: 0.045, worry: 0.06, quirk: 0, lid: 0.06, low: 0.42 },
  sad: { open: 0.4, wide: 0.84, smile: -0.05, brow: 0.012, worry: 0.42, quirk: 0, lid: 0.34, low: 0.1 },
  tense: { open: 0.42, wide: 0.86, smile: -0.01, brow: -0.008, worry: -0.12, quirk: 0, lid: 0.24, low: 0.3 },
  asleep: { open: 0.34, wide: 0.74, smile: 0.01, brow: -0.01, worry: 0.1, quirk: 0, lid: 1, low: 0 },
  wow: { open: 1.3, wide: 0.78, smile: 0, brow: 0.07, worry: 0.12, quirk: 0, lid: 0, low: 0 },
  sly: { open: 0.5, wide: 1.06, smile: 0.042, brow: -0.006, worry: -0.1, quirk: 0.05, lid: 0.32, low: 0.34 },
};
const PARTS = ['open', 'wide', 'smile', 'brow', 'worry', 'quirk', 'lid', 'low'] as const;
// What crosses the face for a moment when it looks at something new
const MOODS: Partial<Face>[] = [
  {}, {}, {}, { open: 0.25, wide: 0.06, smile: 0.018, low: 0.18 }, { brow: 0.035, lid: -0.1 }, { quirk: 0.045, lid: 0.06, smile: 0.008 },
  { open: -0.35, wide: -0.06, smile: -0.014 }, { worry: 0.14, brow: 0.01 },
];
// When it meets the eyes of the player
const HELLO: Partial<Face> = { open: 0.3, wide: 0.07, smile: 0.024, brow: 0.035, low: 0.2, lid: -0.06 };

// What the hands do. Every step tells when it is reached, in seconds, and where the right hand is then; the left one does the
// same as a mirror, or stays where it is. A mere number is a height above the place of rest. nod: how much the head goes down, and
// lean: the body.
type Spot = P3 | number;
interface Step { at: number; right?: Spot; left?: Spot; nod?: number; lean?: number }
export type Gesture = 'slap' | 'throw' | 'take' | 'push' | 'knock' | 'fold' | 'buzz' | 'wave' | 'clap' | Habit;
// What it does when nothing happens
type Habit = 'think' | 'scratch' | 'drum' | 'shrug';
const CHIN: P3 = [0.24, 1.42, 0.64];
const [APART, TOGETHER]: [P3, P3] = [[0.3, 1.0, 0.72], [0.08, 1.02, 0.74]];
const taps = (from: number, many: number, each: number, a: Spot, b: Spot): Step[] =>
  Array.from({ length: many * 2 }, (_, i) => ({ at: from + i * each, right: i % 2 ? b : a }));
const PUSH: P3 = [0.24, 0.84, 0.86];
const GESTURES: Record<Gesture, Step[]> = {
  throw: [{ at: 0.13, right: [0.42, 1.12, 0.42] }, { at: 0.3, right: [0.1, 0.82, 0.84], nod: 0.06, lean: 0.1 }, { at: 0.42, right: [0.1, 0.84, 0.82] }, { at: 0.8 }],
  slap: [{ at: 0.32, right: [0.62, 1.62, 0.4], nod: -0.12, lean: -0.08 }, { at: 0.44, right: [0.12, 0.62, 0.82], nod: 0.16, lean: 0.24 }, { at: 0.72, right: [0.12, 0.64, 0.8], lean: 0.18 }, { at: 1.15 }],
  take: [{ at: 0.24, right: [0.3, 0.84, 0.84], lean: 0.08 }, { at: 0.5, right: [0.3, 1.02, 0.62] }, { at: 0.8 }],
  push: [{ at: 0.2, right: [0.34, 0.82, 0.52], left: [0.34, 0.82, 0.52] }, { at: 0.5, right: PUSH, left: PUSH, nod: 0.05, lean: 0.16 }, { at: 0.72, right: PUSH, left: PUSH, lean: 0.14 }, { at: 1.1 }],
  // Twice on the table
  knock: [{ at: 0.14, right: [0.28, 0.98, 0.7] }, { at: 0.24, right: [0.28, 0.76, 0.76], nod: 0.05 }, { at: 0.36, right: [0.28, 0.96, 0.72] }, { at: 0.46, right: [0.28, 0.76, 0.76], nod: 0.05 }, { at: 0.8 }],
  fold: [{ at: 0.2, right: [0.2, 0.86, 0.56] }, { at: 0.46, right: [0.4, 0.84, 0.82], nod: 0.14 }, { at: 1.05, nod: 0.1 }],
  buzz: [{ at: 0.13, right: [0.24, 1.3, 0.62] }, { at: 0.24, right: [0.08, 0.5, 0.56], nod: 0.1 }, { at: 0.46, right: [0.08, 0.52, 0.56], nod: 0.04 }, { at: 0.85 }],
  wave: [{ at: 0.3, right: [0.74, 1.62, 0.2] }, { at: 0.46, right: [0.86, 1.52, 0.2] }, { at: 0.62, right: [0.7, 1.62, 0.2] }, { at: 0.78, right: [0.86, 1.52, 0.2] }, { at: 0.94, right: [0.72, 1.62, 0.2] }, { at: 1.4 }],
  clap: [...taps(0.3, 5, 0.13, APART, TOGETHER).map(step => ({ ...step, left: step.right!, nod: -0.05 })), { at: 2 }],
  think: [{ at: 0.45, right: CHIN, nod: 0.05 }, { at: 1.5, right: [0.26, 1.38, 0.64], nod: 0.02 }, { at: 1.8, right: CHIN, nod: 0.08 }, { at: 2.5, right: CHIN, nod: 0.05 }, { at: 3 }],
  scratch: [...taps(0.45, 4, 0.11, [0.62, 1.82, 0.16], [0.58, 1.74, 0.22]).map(step => ({ ...step, nod: 0.06 })), { at: 1.8 }],
  drum: [...taps(0.14, 6, 0.1, 0.075, 0), { at: 1.5 }],
  shrug: [{ at: 0.28, right: [0.66, 1.0, 0.4], left: [0.66, 1.0, 0.4], nod: -0.08 }, { at: 0.75, right: [0.68, 1.02, 0.4], left: [0.68, 1.02, 0.4], nod: -0.08 }, { at: 1.2 }],
};
const UP: P3 = [0.76, 1.58, 0.16];

// How far the eyes and the head turn, in radians
const MOST = { side: 0.62, up: 0.3, down: 0.42 };
// A lid falls faster than it rises
const BLINK = { down: 0.07, up: 0.14 };
const { clamp } = THREE.MathUtils;
const toward = (now: number, goal: number, rate: number, dt: number) => now + (goal - now) * (1 - Math.exp(-rate * dt));
const between = (min: number, max: number) => min + Math.random() * (max - min);

// Bends an arm so that its hand gets to a place, as near as it can
function armTo({ shoulder, elbow, hand }: ArmJoints) {
  const [s, e, h] = [shoulder.rest, elbow.rest, hand.rest];
  const upper = e.clone().sub(s);
  const lower = h.clone().sub(e);
  const [a, b] = [upper.length(), lower.length()];
  // The elbow stays on the side where it is at rest
  const straight = h.clone().sub(s).normalize();
  const outside = upper.clone().addScaledVector(straight, -upper.dot(straight)).normalize();
  upper.normalize();
  lower.normalize();
  const [way, side, bent, turn] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
  return (to: THREE.Vector3) => {
    way.copy(to).sub(s);
    const far = clamp(way.length(), Math.abs(a - b) + 0.05, (a + b) * 0.996);
    way.normalize();
    side.copy(outside).addScaledVector(way, -outside.dot(way)).normalize();
    const along = (a * a - b * b + far * far) / (2 * far);
    bent.copy(s).addScaledVector(way, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
    hand.bone.position.copy(s).addScaledVector(way, far);
    elbow.bone.position.copy(bent);
    shoulder.bone.quaternion.setFromUnitVectors(upper, side.copy(bent).sub(s).normalize());
    turn.setFromUnitVectors(lower, side.copy(hand.bone.position).sub(bent).normalize());
    elbow.bone.quaternion.copy(turn);
    hand.bone.quaternion.copy(turn);
  };
}

// Something else that it may look at: a thing, another puppet, or the player, whom it only meets with its eyes for a moment
export interface Sight { at: THREE.Vector3; kind: 'thing' | 'puppet' | 'player' }

export interface Actor {
  // How it feels from now on. The strongest part of a feeling passes soon.
  feel: (feeling: Feeling) => void;
  // For a moment, which may begin later. After that it feels as before.
  flash: (feeling: Feeling, seconds: number, wait?: number) => void;
  play: (gesture: Gesture, wait?: number) => void;
  // Moves its mouth as if it said something
  talk: (seconds: number) => void;
  // Both hands up
  cheer: (on: boolean) => void;
  // It has something to think about
  ponder: (on: boolean) => void;
  // The place in the world that it mostly looks at, and what else there is to see. Null is straight ahead.
  lookAt: (at: THREE.Vector3 | null, around?: readonly Sight[]) => void;
  // How much the body leans forward because of the hands, leans to a side and turns, in radians
  readonly lean: number;
  readonly sway: number;
  readonly turn: number;
  // The hands are moving, so the shadows change
  readonly busy: boolean;
  update: (t: number, dt: number) => void;
}

// calm: the player does not want movement. The eyes and the face still live, because a face that never moves would stare, but
// the body and the hands stay where they are. tilt: how much the head is turned up already, because the puppet sits lower than
// what it looks at. rest: where the right hand is when it does nothing. habits: whether its hands do something of their own now and then.
export function createActor(puppet: Puppet, { calm, tilt = 0, rest, habits = true }: { calm: boolean; tilt?: number; rest?: P3; habits?: boolean }): Actor {
  const { head, body, joints: { eyes, brows, lips, corners, arms } } = puppet;
  const limbs = arms.map(arm => ({ arm, bend: armTo(arm), at: arm.hand.rest.clone(), to: new THREE.Vector3() }));
  const neck = head.position.y;
  const phase = Math.random() * 6;
  // Everybody is a little different: how heavy the lids are, and how often something happens
  const [heavy, lively] = [between(-0.05, 0.05), between(0.8, 1.25)];
  const face: Face = { ...FACES.plain };
  let feeling: Feeling = 'plain';
  let feltAt = 0;
  let flashed: { feeling: Feeling; from: number; until: number } | null = null;
  let mood: Partial<Face> = {};
  let gesture: { steps: Step[]; from: number } | null = null;
  let next: { gesture: Gesture; at: number } | null = null;
  let habitAt = between(2, 9);
  let talks = 0;
  let cheers = false;
  let ponders = false;
  let raised = 0;
  let now = 0;
  let lean = 0;
  let nod = 0;
  let busy = false;
  let blinkAt = between(0.5, 4);

  // What it mostly looks at, and what it looks at just now. side and up: how far past that, in radians.
  const target = new THREE.Vector3();
  let looks = false;
  // There is something new to look at
  let called = false;
  let around: readonly Sight[] = [];
  const attention = { sight: null as Sight | null, side: 0, up: 0, until: 0, share: 0.7, roll: 0 };
  // The head starts slowly, and the eyes at once
  const start = { side: 0, up: 0 };
  const gaze = { side: 0, up: 0 };
  const eye = { side: 0, up: 0 };
  const posture = { roll: 0, sway: 0, turn: 0 };
  const point = new THREE.Vector3();
  // Heights are told for a middle-sized body, so the hands follow the shoulders of this one
  const lift = arms[0]!.shoulder.rest.y - 1.14;

  function placeOf(step: Spot | undefined, { arm: { hand, side } }: (typeof limbs)[number], out: THREE.Vector3) {
    const at = typeof step === 'object' ? step : rest;
    if (at) out.set(at[0] * side, at[1] + lift, at[2]);
    else out.copy(hand.rest);
    if (typeof step === 'number') out.y += step;
    return out;
  }

  // Where the hand is at this moment of the gesture
  const [before, after] = [new THREE.Vector3(), new THREE.Vector3()];
  function duringGesture(time: number, limb: (typeof limbs)[number], out: THREE.Vector3) {
    const { steps } = gesture!;
    const key = limb.arm.side > 0 ? 'right' : 'left';
    const i = steps.findIndex(step => time < step.at);
    const [last, following] = [steps[i - 1], steps[i]!];
    const k = ease(time, last?.at ?? 0, following.at);
    return out.lerpVectors(placeOf(last?.[key], limb, before), placeOf(following[key], limb, after), k);
  }
  function ofGesture(time: number, key: 'nod' | 'lean') {
    const { steps } = gesture!;
    const i = steps.findIndex(step => time < step.at);
    return THREE.MathUtils.lerp(steps[i - 1]?.[key] ?? 0, steps[i]![key] ?? 0, ease(time, steps[i - 1]?.at ?? 0, steps[i]!.at));
  }

  function begin(name: Gesture) {
    gesture = { steps: GESTURES[name], from: now };
    // Somebody who thinks looks up into the air, and somebody who shrugs raises the brows
    if (name === 'think' || name === 'scratch') attend({ side: between(0.16, 0.34) * (Math.random() < 0.5 ? -1 : 1), up: 0.24, mood: { quirk: 0.04, open: -0.2 }, seconds: 1.5 });
    if (name === 'shrug') mood = { brow: 0.06, open: -0.25, worry: 0.12 };
  }

  function moveHands(dt: number) {
    if (next && now >= next.at) { begin(next.gesture); next = null; }
    if (gesture && now - gesture.from >= gesture.steps.at(-1)!.at) { gesture = null; habitAt = Math.max(habitAt, now + 3); }
    if (!calm && habits && now > habitAt) {
      habitAt = now + between(6, 15) / lively;
      if (!gesture && !next && !cheers && feeling !== 'asleep') {
        const wanted: Habit[] = ponders ? ['think', 'think', 'scratch', 'drum'] : feeling === 'tense' ? ['drum', 'scratch'] : ['drum', 'scratch', 'shrug', 'think'];
        begin(wanted[Math.floor(Math.random() * wanted.length)]!);
      }
    }
    const time = gesture ? now - gesture.from : 0;
    raised = calm ? Number(cheers) : toward(raised, Number(cheers), 9, dt);
    busy = !!gesture || (cheers && !calm) || Math.abs(raised - Number(cheers)) > 0.01;
    for (const limb of limbs) {
      const { arm, bend, at, to } = limb;
      const { side } = arm;
      if (gesture) duringGesture(time, limb, to);
      else {
        placeOf(undefined, limb, to);
        // Breathing
        if (!calm) to.y += Math.sin(now * 1.5 + phase) * 0.008;
        // A hand that is up waves now and then
        if (!calm && !rest && arm.hand.rest.y > arm.shoulder.rest.y) to.x += Math.sin(now * 9) * 0.08 * Math.max(0, Math.sin(now * 0.9)) ** 2;
      }
      if (raised > 0.001) {
        const shake = calm ? 0 : Math.sin(now * 9 + phase + side) * 0.07;
        to.lerp(point.set((UP[0] + shake) * side, UP[1] + lift - Math.abs(shake) * 0.5, UP[2]), raised);
      }
      if (calm) at.copy(to);
      else at.lerp(to, 1 - Math.exp(-(gesture ? 34 : 14) * dt));
      bend(at);
    }
    lean = toward(lean, gesture ? ofGesture(time, 'lean') : 0, 20, dt);
    nod = toward(nod, gesture ? ofGesture(time, 'nod') : 0, 20, dt);
  }

  // Turns the attention to something
  function attend({ sight = null, side = 0, up = 0, seconds, mood: crossing = {} }: { sight?: Sight | null; side?: number; up?: number; seconds: number; mood?: Partial<Face> }) {
    Object.assign(attention, { sight, side, up, until: now + seconds, share: between(0.5, 0.85), roll: between(-0.13, 0.13) });
    mood = crossing;
    // People often blink when they look at something else
    if (Math.random() < 0.55) blinkAt = Math.min(blinkAt, now + 0.04);
  }
  function lookElsewhere() {
    const crossing = MOODS[Math.floor(Math.random() * MOODS.length)]!;
    // The longer look is at what matters, and there are short ones between
    const wanders = !called && !attention.sight && Math.random() < (ponders ? 0.45 : 0.62);
    called = false;
    if (!wanders) return attend({ side: between(-0.05, 0.05), up: between(-0.04, 0.04), seconds: between(1.1, 3) / lively, mood: crossing });
    const sight = around[Math.floor(Math.random() * around.length)];
    if (!sight) return attend({ side: between(-0.3, 0.3), up: between(-0.14, 0.16), seconds: between(0.5, 1.4), mood: crossing });
    if (sight.kind === 'puppet' && Math.random() < 0.3) talks = now + between(0.5, 1.3);
    return attend({ sight, seconds: between(0.6, 1.4), mood: sight.kind === 'player' ? HELLO : crossing });
  }

  function moveHead(t: number, dt: number) {
    const asleep = feeling === 'asleep';
    if (now > attention.until) lookElsewhere();
    const at = attention.sight?.at ?? (looks ? target : null);
    let [side, up] = [0, tilt];
    if (at && !asleep) {
      // Seen from the neck, whichever way the head is turned now
      head.parent!.worldToLocal(point.copy(at)).sub(head.position);
      side = clamp(Math.atan2(point.x, Math.max(0.01, point.z)), -MOST.side * 1.6, MOST.side * 1.6);
      up = clamp(Math.atan2(point.y, Math.hypot(point.x, point.z)), -MOST.down, MOST.up + tilt);
    }
    if (!asleep) { side += attention.side; up += attention.up; }
    // The eyes go first, and the head follows a part of the way
    const share = calm ? 0.55 : attention.share;
    start.side = toward(start.side, clamp(side * share, -MOST.side, MOST.side), 11, dt);
    start.up = toward(start.up, asleep ? -0.3 : up * (0.3 + share * 0.6), 11, dt);
    gaze.side = toward(gaze.side, start.side, 9, dt);
    gaze.up = toward(gaze.up, start.up, 9, dt);
    eye.side = toward(eye.side, clamp((side - gaze.side) * 0.14, -0.04, 0.04), 32, dt);
    eye.up = toward(eye.up, clamp((up - gaze.up) * 0.12, -0.03, 0.028), 32, dt);
    const wave = (speed: number, far: number) => (calm ? 0 : Math.sin(t * speed + phase) * far);
    const talking = now < talks ? Math.sin(now * 13) * 0.02 : 0;
    posture.roll = toward(posture.roll, calm ? 0.03 : asleep ? 0.2 : 0.02 + attention.roll, 4, dt);
    // The body follows the head, much less and later
    posture.turn = toward(posture.turn, calm ? 0 : gaze.side * 0.22, 2.2, dt);
    posture.sway = toward(posture.sway, calm ? 0 : -posture.roll * 0.35 + wave(0.43, 0.018), 2.2, dt);
    head.rotation.set(-gaze.up + nod + talking + wave(1.3, 0.01), gaze.side - posture.turn, posture.roll + wave(0.9, 0.012), 'YXZ');
    // Breathing lifts the chest, and the head on it. It is slower in sleep.
    const breath = calm ? 0 : Math.sin(now * (asleep ? 1.1 : 1.7) + phase) * (asleep ? 0.016 : 0.009);
    body.scale.set(1 - breath * 0.3, 1 + breath, 1 + breath * 0.8);
    head.position.y = neck * (1 + breath);
    for (const { pupil } of eyes) pupil?.bone.position.copy(point.set(eye.side, eye.up, 0).applyQuaternion(pupil.turn)).add(pupil.rest);
  }

  function moveFace(dt: number) {
    if (flashed && now > flashed.until) flashed = null;
    const sudden = flashed && now >= flashed.from ? flashed.feeling : null;
    const goal = FACES[sudden ?? feeling];
    const strong = sudden || feeling === 'asleep' || cheers ? 1 : THREE.MathUtils.lerp(1, 0.6, ease(now - feltAt, 1.5, 4));
    // A strong feeling leaves no room for a passing mood
    const room = sudden || feeling === 'asleep' || cheers ? 0 : feeling === 'plain' ? 1 : 0.45;
    for (const key of PARTS) {
      const to = THREE.MathUtils.lerp(FACES.plain[key], goal[key], strong) + (mood[key] ?? 0) * room;
      face[key] = toward(face[key], to, sudden ? 18 : 10, dt);
    }
    const speech = now < talks && !sudden ? Math.abs(Math.sin(now * 12 + phase) * Math.sin(now * 5.3)) * 0.75 : 0;
    const open = clamp(face.open + speech, 0.22, puppet.most);
    // A mouth that is already sad gets flatter, not sadder, from joy
    lips.bone.scale.set(face.wide, puppet.gloomy ? clamp(1.82 - open, 0.5, 1.5) : open, 1);
    // Somebody sly smiles more on one side
    corners.forEach(({ bone, rest: place }, i) => {
      bone.position.copy(place).x += (i ? 1 : -1) * (face.wide - 1) * 0.2;
      bone.position.y += (puppet.gloomy ? Math.min(0.02, face.smile) : face.smile) + (i ? face.quirk : -face.quirk) * 0.3;
    });
    brows.forEach(({ bone, rest: place }, i) => {
      bone.position.copy(place).y += face.brow + speech * 0.02 + (brows.length > 1 && i ? face.quirk : -face.quirk * 0.3);
      bone.rotation.z = brows.length > 1 ? face.worry * (i ? -1 : 1) : 0;
    });
    // The lid follows the eye up and down
    let shut = face.lid >= 0.95 ? 1 : clamp(face.lid + heavy - eye.up * 3, 0, 0.7);
    const k = now - blinkAt;
    if (k > 0) {
      shut = Math.max(shut, k < BLINK.down ? k / BLINK.down : 1 - ease(k, BLINK.down, BLINK.down + BLINK.up));
      // Now and then twice
      if (k >= BLINK.down + BLINK.up) blinkAt = now + (Math.random() < 0.16 ? 0.1 : between(1.6, 5) / lively);
    }
    for (const { lids } of eyes) lids?.draw(shut, clamp(face.low, 0, 1), KIND + face.worry * 0.6);
  }

  return {
    feel(felt) { if (felt !== feeling) { feeling = felt; feltAt = now; } },
    flash(sudden, seconds, wait = 0) { flashed = { feeling: sudden, from: now + wait, until: now + wait + seconds }; },
    play(name, wait = 0) { if (!calm) next = { gesture: name, at: now + wait }; },
    talk(seconds) { talks = now + seconds; },
    cheer(on) { cheers = on; },
    ponder(on) { if (on && !ponders) habitAt = Math.min(habitAt, now + between(0.7, 2.2)); ponders = on; },
    lookAt(at, others = []) {
      // Nobody notices at the same moment as the others
      if (at && (!looks || at.distanceTo(target) > 0.25)) { attention.until = Math.min(attention.until, now + between(0.05, 0.4)); called = true; }
      looks = !!at;
      if (at) target.copy(at);
      around = others;
    },
    get lean() { return lean; },
    get sway() { return posture.sway; },
    get turn() { return posture.turn; },
    get busy() { return busy; },
    update(t, dt) {
      now += dt;
      moveHands(dt);
      moveHead(t, dt);
      moveFace(dt);
    },
  };
}
