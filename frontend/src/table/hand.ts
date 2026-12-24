import * as THREE from 'three';
import { BONES, gloveShape, toGlove } from './glove';

// The hand of the other player: the glove, and an arm that reaches it from beside the table

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const FOREARM = 1.7;
const WHITE = '#F6F5EC';

// How much every joint of a finger bends, and how much the finger turns to the side
type FingerPose = readonly [number, number, number, number];
const OPEN: readonly FingerPose[] = [[0.06, 0.16, 0.1, 0.24], [0.02, 0.14, 0.1, 0.1], [0.05, 0.17, 0.12, -0.05], [0.1, 0.2, 0.14, -0.18], [-0.05, 0.08, 0.06, 0.12]];
const GRIP: readonly FingerPose[] = [[0.21, 0.41, 0.3, 0.45], [0.3, 0.3, 0.2, 0.07], [0.33, 0.26, 0.16, -0.31], [0.79, 0.12, 0.08, -0.4], [0.55, 0.16, 0.09, -0.4]];

export function createHand() {
  const root = new THREE.Group();
  const bones = [new THREE.Bone()];
  BONES.forEach((b, i) => {
    const bone = new THREE.Bone();
    const first = b.part === 0;
    bone.position.copy(first ? b.from : b.from.clone().sub(BONES[i - 1]!.from));
    (first ? bones[0]! : bones[i]!).add(bone);
    bones.push(bone);
  });
  const skin = new THREE.MeshPhysicalMaterial({
    color: WHITE, vertexColors: true, roughness: 0.62, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color('#ffffff'), envMapIntensity: 0.75,
  });
  const glove = new THREE.SkinnedMesh(gloveShape(), skin);
  glove.castShadow = glove.receiveShadow = true;
  glove.frustumCulled = false;
  glove.add(bones[0]!);
  glove.bind(new THREE.Skeleton(bones));
  root.add(glove);

  // Three seams on the back of the hand, in the colour of the player
  const thread = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  for (const [x1, x2] of [[-0.122, -0.075], [0.004, 0.005], [0.128, 0.08]] as const) {
    const line = Array.from({ length: 7 }, (_, i) => {
      const p = v(x1 + ((x2 - x1) * i) / 6, 0.3, -0.33 + (0.17 * i) / 6);
      // Down to the glove
      for (let n = 0; n < 24; n++) p.y -= toGlove(p) * 0.8;
      return p;
    });
    root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 14, 0.0105, 8), thread));
    for (const p of [line[0]!, line[6]!]) {
      const end = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 8), thread);
      end.position.copy(p);
      root.add(end);
    }
  }

  // The arm: a rolled cuff, a sleeve with a few folds and two stripes like on a team shirt, an elbow and an upper arm
  const arm = new THREE.Group();
  const upper = new THREE.Group();
  arm.position.set(0, 0, 0.1);
  upper.position.y = FOREARM;
  arm.add(upper);
  root.add(arm);
  const white = new THREE.MeshPhysicalMaterial({ color: WHITE, roughness: 0.62, sheen: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  const cloth = new THREE.MeshPhysicalMaterial({ roughness: 0.72, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), envMapIntensity: 0.6 });
  const wide = (y: number) => {
    const fade = Math.exp(-y * 0.9);
    return 0.168 + y * 0.024 + Math.sin(y * 21) * 0.011 * fade + Math.sin(y * 8.5 + 1) * 0.012 * fade;
  };
  const turned = (points: [number, number][], material: THREE.Material, to: THREE.Group = arm) => {
    const part = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 40), material);
    part.castShadow = part.receiveShadow = true;
    to.add(part);
  };
  const sleeve = Array.from({ length: 61 }, (_, i): [number, number] => { const y = 0.1 + (i / 60) * (FOREARM - 0.1); return [wide(y), y]; });
  turned([[0.118, -0.03], [0.15, -0.045], [0.172, -0.02], [0.176, 0.02], [0.165, 0.055], [0.15, 0.07]], white);
  turned([[0.12, 0.03], [0.16, 0.036], [0.179, 0.05], [0.187, 0.072], ...sleeve], cloth);
  for (const from of [0.5, 0.68]) {
    turned(Array.from({ length: 7 }, (_, i): [number, number] => { const y = from + i * 0.016; return [wide(y) + (i % 6 ? 0.004 : -0.002), y]; }), white);
  }
  const joint = new THREE.Mesh(new THREE.SphereGeometry(wide(FOREARM), 40, 24), cloth);
  joint.castShadow = joint.receiveShadow = true;
  upper.add(joint);
  turned([[wide(FOREARM), 0], [wide(FOREARM) + 0.05, 1.4], [wide(FOREARM) + 0.1, 6]], cloth, upper);

  const up = v(0, 1, 0);
  const turn = new THREE.Quaternion();
  const [way, wrist, out, elbow] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
  return {
    root,
    paint(color: string) { thread.color.set(color); cloth.color.set(color); },
    // From open (0) to a grip (1). lifts raises one finger after another, like someone who thinks.
    pose(k: number, lifts: readonly number[] | null) {
      BONES.forEach((b, i) => {
        const [open, grip] = [OPEN[b.finger]!, GRIP[b.finger]!];
        const bend = open[b.part]! + (grip[b.part]! - open[b.part]!) * k - (b.part === 0 ? lifts?.[b.finger] ?? 0 : 0);
        const bone = bones[i + 1]!;
        bone.quaternion.setFromAxisAngle(b.axis, bend);
        if (b.part === 0) bone.quaternion.premultiply(turn.setFromAxisAngle(up, -(open[3] + (grip[3] - open[3]) * k)));
      });
    },
    // The arm goes from the wrist to a shoulder in the world. The elbow bends outwards as much as there is slack.
    reach(shoulder: THREE.Vector3, length: number) {
      root.updateMatrixWorld();
      arm.getWorldPosition(wrist);
      way.copy(shoulder).sub(wrist);
      const d = way.length();
      way.divideScalar(d);
      const c = Math.min(1, (FOREARM * FOREARM + d * d - length * length) / (2 * FOREARM * d));
      out.set(1, 0.3, 0.1);
      out.addScaledVector(way, -out.dot(way)).normalize();
      elbow.copy(wrist).addScaledVector(way, FOREARM * c).addScaledVector(out, FOREARM * Math.sqrt(1 - c * c));
      way.copy(elbow).sub(wrist).normalize().applyQuaternion(root.getWorldQuaternion(turn).invert());
      arm.quaternion.setFromUnitVectors(up, way);
      arm.updateMatrixWorld();
      way.copy(shoulder).sub(elbow).normalize().applyQuaternion(arm.getWorldQuaternion(turn).invert());
      upper.quaternion.setFromUnitVectors(up, way);
    },
  };
}
