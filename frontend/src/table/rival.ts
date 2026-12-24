import * as THREE from 'three';
import { createHand } from './hand';
import { clamp, soft, START } from './places';
import { sound } from './sound';

// The other player has a hand, so that the weights do not move by themselves. It comes from beside the table, holds the
// weight from its side, so that the weight stays in sight, pushes it and goes back the way it came.

const TURNED = 0.95;
const WRIST = new THREE.Vector3(0.04, 0.31, 0.67);
const BENT = new THREE.Vector3(0.2, -0.05, 0);
// Where the shoulder is beside the table, and the length of the upper arm, on a tall and on a wide screen
const SHOULDER = { tall: [3.2, 1.9, 3.1, 3.3], wide: [3.1, 2.7, 4, 3.9] } as const;
// One round of drumming fingers
export const ROLL_MS = 560;

export function createRival(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const hand = createHand();
  const holder = new THREE.Group();
  holder.add(hand.root);
  holder.visible = false;
  scene.add(holder);

  // away: 0 = on the weight, 1 = out of the picture. since: how long ago it let go.
  let [on, away, hold, x, y, since] = [false, 1, 0, 0, START, 9];
  let drumsAt: number | null = null;
  const shoulder = new THREE.Vector3();
  const outside = new THREE.Vector3();

  const lifted = (now: number) => {
    if (drumsAt === null) return null;
    const k = (now - drumsAt) / ROLL_MS;
    return [3, 2, 1, 0].map(finger => 0.62 * Math.sin(Math.PI * clamp((k - finger * 0.15) / 0.32, 0, 1)));
  };
  return {
    paint: hand.paint,
    come() { on = true; },
    letGo() { on = false; drumsAt = null; },
    vanish() { on = false; away = 1; drumsAt = null; holder.visible = false; },
    drum(now: number) {
      drumsAt = now;
      for (let i = 0; i < 4; i++) sound.tap(i, (ROLL_MS * (i * 0.15 + 0.32)) / 1000);
    },
    stopDrumming() { drumsAt = null; },
    update(now: number, dt: number, weight: { x: number; y: number } | null, tall: boolean) {
      if (on && weight) {
        ({ x, y } = weight);
        since = 0;
      } else since += dt;
      if (on) away = Math.max(0, away - dt * 2.4);
      else if (since > 0.24) away = Math.min(1, away + dt * 1.9);
      hold += ((on && away < 0.25 ? 1 : 0) - hold) * (1 - Math.exp(-dt * (on ? 11 : 24)));
      holder.visible = away < 1;
      if (!holder.visible) return;

      // After the push the hand still follows the weight a little, with its fingers up. It leaves over the edge of the screen.
      const gone = soft(away);
      const after = on ? 0 : (1 - Math.exp(-since * 13)) * (1 - gone);
      outside.set(1.5, -0.55, 0.5).unproject(camera).sub(camera.position);
      outside.multiplyScalar((0.9 - camera.position.y) / outside.y).add(camera.position);
      holder.position.set(x, after * 0.1, -y - after * 0.6);
      const [far, high, back, length] = SHOULDER[tall ? 'tall' : 'wide'];
      shoulder.set(far + x * 0.5, high, back - y * 0.75);
      holder.position.lerp(outside, gone);
      holder.position.y += Math.sin(gone * Math.PI) * 0.3;
      shoulder.lerp(outside, gone * 0.6);
      shoulder.x += gone * 3;
      holder.rotation.y = TURNED - after * 0.25;
      hand.root.position.copy(WRIST);
      hand.root.rotation.set(BENT.x + after * 0.3 + gone * 0.1, BENT.y, BENT.z - gone * 0.2);
      hand.pose(hold, lifted(now));
      hand.reach(shoulder, length);
    },
  };
}
