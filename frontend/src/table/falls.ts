import type { Group, Vector3 } from 'three';
import { PHYSICS, TABLE } from '../../../shared/shuffleboard';
import type { Effects } from './effects';
import { between, GUTTER, type Piece } from './places';
import { sound } from './sound';

// The weights that leave the board: over the edge into the gutter, and into the bowl when the round is over

const S = PHYSICS.size;
const GRAVITY = 26;
// After this long a weight lies still in the gutter
const LIES_AFTER = 1.6;
const FLIGHT = 0.52;
const FLIGHT_GAP = 0.085;

interface Fall { mesh: Group; t: number; vx: number; vy: number; up: number; told: boolean }
interface Flight { mesh: Group; from: Vector3; to: Vector3; t: number; turn: number; nth: number }

export function createFalls({ effects, landed, atWall, inBowl }: {
  effects: Effects;
  landed: () => void;
  atWall: () => void;
  inBowl: () => void;
}) {
  let falls: Fall[] = [];
  let flights: Flight[] = [];

  function moveFall(f: Fall, dt: number, heard: boolean) {
    const p = f.mesh.position;
    const turn = f.mesh.rotation;
    f.t += dt;
    f.up -= GRAVITY * dt;
    p.y += f.up * dt;
    p.x += f.vx * dt;
    p.z -= f.vy * dt;
    const inAir = p.y > GUTTER.deep + 0.02;
    if (p.y < GUTTER.deep) {
      p.y = GUTTER.deep;
      if (f.up < -3 && heard) {
        sound.thud();
        effects.puff(p, 14, '#C9B98F');
        landed();
      }
      const slower = 1 - Math.min(1, 5 * dt);
      f.up *= -0.3;
      f.vx *= slower;
      f.vy *= slower;
    }
    const side = TABLE.side + GUTTER.wide - S;
    const end = TABLE.end + GUTTER.end - S;
    if (Math.abs(p.x) > side) { p.x = Math.sign(p.x) * side; f.vx *= -0.3; }
    if (-p.z > end) {
      p.z = -end;
      if (f.vy > 2 && !f.told && heard) { f.told = true; sound.thud(); atWall(); }
      f.vy *= -0.3;
    }
    // Not into the side of the board
    const [besideX, besideY] = [TABLE.side + S, TABLE.end + S];
    if (p.y < -0.15 && Math.abs(p.x) < besideX && -p.z < besideY) {
      if (besideY + p.z < besideX - Math.abs(p.x)) p.z = -besideY;
      else p.x = Math.sign(p.x) * besideX;
    }
    const over = Math.min(1, f.t * 3.2) * 0.9;
    const back = 1 - Math.min(1, 14 * dt);
    const sideways = Math.abs(p.x) > TABLE.side;
    turn.z = inAir && sideways ? -Math.sign(p.x) * over : turn.z * back;
    turn.x = inAir && !sideways ? -over : turn.x * back;
    if (f.t > LIES_AFTER) { turn.x = turn.z = 0; p.y = GUTTER.deep; }
  }
  function moveFalls(dt: number, heard = true) {
    for (const f of falls) moveFall(f, dt, heard);
    falls = falls.filter(f => f.t <= LIES_AFTER);
  }

  return {
    add({ mesh, vx, vy }: Piece) { falls.push({ mesh, t: 0, vx, vy, up: 0, told: false }); },
    // Is somebody still watching a weight that falls?
    get busy() { return falls.some(f => f.t < 0.6); },
    // Before the weights are moved for something else, those that still fall are let down at once
    finish() { while (falls.length) moveFalls(1 / 60, false); },
    // The weights fly into the bowl one after another. Returns how long it takes in milliseconds.
    tidy(meshes: readonly Group[], inside: () => Vector3): number {
      flights = meshes.map((mesh, nth) => ({ mesh, from: mesh.position.clone(), to: inside(), t: -nth * FLIGHT_GAP, turn: between(5, 11), nth }));
      return flights.length ? 560 + flights.length * FLIGHT_GAP * 1000 : 0;
    },
    clear() { falls = []; flights = []; },
    update(dt: number, real: number) {
      moveFalls(dt);
      for (const f of flights) {
        f.t += real;
        if (f.t < 0) continue;
        const k = Math.min(1, f.t / FLIGHT);
        f.mesh.position.lerpVectors(f.from, f.to, k);
        f.mesh.position.y += Math.sin(k * Math.PI) * 2.3;
        f.mesh.rotation.x = k * f.turn;
        f.mesh.rotation.z = k * 2;
        if (k === 1) { sound.plop(f.nth); inBowl(); }
      }
      flights = flights.filter(f => f.t < FLIGHT);
    },
  };
}
