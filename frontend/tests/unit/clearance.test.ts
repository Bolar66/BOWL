import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BEND, clearance, groundOf, THICK } from '../../src/cards/clearance';
import { MOVE_MS, poseOf, type Move } from '../../src/cards/moves';
import { placesFor } from '../../src/cards/places';

const flat = () => 0;
const lying = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const backUp = lying.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));

// The lowest point of a bent card
function lowest(at: THREE.Vector3, turn: THREE.Quaternion, size: number) {
  let y = Infinity;
  for (let i = -10; i <= 10; i++) for (const side of [-0.7, 0.7]) for (const thick of [-THICK, THICK]) {
    y = Math.min(y, new THREE.Vector3(i / 20, side, thick - BEND * (i / 10) ** 2).multiplyScalar(size).applyQuaternion(turn).add(at).y);
  }
  return y;
}

describe('the cards stay above the table', () => {
  it('does not touch a card that lies on the cloth', () => {
    expect(clearance(new THREE.Vector3(0, 0.03, 0), lying, 0.6, flat)).toBe(0);
  });

  it.each(Object.keys(MOVE_MS) as Move[])('a card that turns over during "%s" never goes through the table', move => {
    for (let k = 0; k <= 1; k += 0.02) {
      const { along, lift } = poseOf(move, k);
      const at = new THREE.Vector3(0, 0.02 + lift, 0);
      const turn = backUp.clone().slerp(lying, 1 - (1 - along) ** 2.4);
      at.y += clearance(at, turn, 0.62, flat);
      expect(lowest(at, turn, 0.62)).toBeGreaterThan(-0.001);
    }
  });

  it('the rim of the arena table is higher than the cloth', () => {
    const { table } = placesFor(1440, 810);
    const ground = groundOf(table);
    expect(ground(table.x, table.z)).toBe(0);
    const heights = [-0.5, -0.3, -0.1, 0.02, 0.2].map(out => ground(table.x + table.rx + out, table.z));
    expect(heights[0]).toBe(0);
    expect([...heights].sort((a, b) => a - b)).toEqual(heights);
    // A card that reaches over the rim lies on it
    expect(clearance(new THREE.Vector3(table.x, 0.03, table.z - table.rz + 0.4), lying, 0.4, ground)).toBeGreaterThan(0);
  });
});
