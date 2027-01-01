import * as THREE from 'three';
import { DEFAULT_LOOK, type Look } from '../../../shared/puppet';
import { addBeard } from './beard';
import { addShirt, type ArmJoints, type Pose } from './body';
import { makeCloth } from './cloth';
import { addBrows, addEyes, type EyeJoints } from './eyes';
import { figureOf, HEADS } from './figure';
import { addGlasses } from './glasses';
import { addHair } from './hair';
import { addHat } from './hats';
import { knit } from './knitting';
import { addLap, addLegs } from './legs';
import { addHead, addMouth, aroundMouth, cornersOf, lipsOf, mouthOf } from './mouth';
import { addNose } from './nose';
import { Bag, mix, inGame, NEAR, type Joint, type Quality } from './sewing';
import { TOP } from './shapes';

// A hand puppet of felt and wool. The feet are at height 0, and it is about 2.3 high. It looks towards +z.

export interface Puppet {
  group: THREE.Group;
  head: THREE.Group;
  body: THREE.Group;
  // How high the top is with the hat, and where the chest is
  tall: number;
  chest: number;
  joints: { eyes: EyeJoints[]; brows: Joint[]; lips: Joint; corners: Joint[]; arms: ArmJoints[] };
  // Is the mouth the kind that is bent down?
  gloomy: boolean;
  // How much the mouth can be opened before it goes through the chin
  most: number;
  // How bright it is: 1 is in the light, and 0 in the dark
  light: (much: number) => void;
  dispose: () => void;
}

// How much the lids cover of an eye that is at ease. Without them it would stare.
export const AT_EASE = { shut: 0.12, low: 0.1 };

export function makePuppet(look: Look, { pose = 'wave', quality = NEAR }: { pose?: Pose; quality?: Quality } = {}): Puppet {
  const size = 1 + look.headSize * 0.045;
  const bend = HEADS[look.head];
  // Where a point of the oval head is after it has been bent
  const bent = (x: number, y: number) => { const p = new THREE.Vector3(x, y, 0); bend?.(p); return p.multiplyScalar(size); };

  const headBag = new Bag(quality);
  headBag.bend = bend;
  const mouth = mouthOf(look);
  const lips = lipsOf(headBag);
  const corners = cornersOf(headBag);
  headBag.tie = aroundMouth(lips, corners);
  addHead(headBag, look, mouth);
  addMouth(headBag, look, mouth);
  for (const side of [-1, 1]) {
    headBag.ball(0.095, { color: look.skin, at: [side * 0.545, -0.015, 0], size: [0.45, 1, 0.8], fur: 0.012 });
    headBag.ball(0.055, { color: mix(look.skin, '#F0445C', 0.42), at: [side * 0.572, -0.018, 0.03], size: [0.4, 1, 0.8] });
  }
  const eyes = addEyes(headBag, look);
  const brows = addBrows(headBag, look);
  addNose(headBag, look);
  addHair(headBag, look);
  addBeard(headBag, look, mouth);
  addGlasses(headBag, look);
  addHat(headBag, look);

  // At a table only the upper half shows
  const seated = pose === 'cards';
  const figure = figureOf(look, seated);
  const bodyBag = new Bag(quality);
  const arms = addShirt(bodyBag, look, figure, pose, bent(0.56, 0).x);
  if (seated) addLap(bodyBag, look, figure);
  else addLegs(bodyBag, look, figure);

  const { pattern, ...cloths } = makeCloth(knit(look), quality);
  const head = headBag.sew(cloths);
  head.scale.setScalar(size);
  head.position.y = figure.y(1.27) - bent(0, -TOP).y;
  const body = bodyBag.sew(cloths);
  const group = new THREE.Group().add(body, head);
  const tall = new THREE.Box3().setFromObject(head).max.y;
  const materials = Object.values(cloths);
  for (const { lids } of eyes) lids?.draw(AT_EASE.shut, AT_EASE.low);
  return {
    group, head, body, tall, chest: figure.y(0.98), joints: { eyes, brows, lips, corners, arms }, gloomy: look.mouth === 'frown', most: mouth && mouth.deep > 0.15 ? 1.08 : 1.5,
    light(much) { for (const { color } of materials) color.setScalar(much); },
    dispose() {
      group.traverse(part => { if (part instanceof THREE.SkinnedMesh) { part.geometry.dispose(); part.skeleton.dispose(); } });
      for (const thing of [...materials, pattern]) thing.dispose();
    },
  };
}

// Wears every kind of cloth. A picture prepares the graphics card with this before the game begins, and keeps it: the programs
// of the cloths are forgotten with the last puppet.
export function makeModel() {
  const model = makePuppet({ ...DEFAULT_LOOK, glasses: 'round' }, { pose: 'cards', quality: inGame() });
  // It is drawn also when it is behind something or outside the picture
  model.group.traverse(part => { part.frustumCulled = false; });
  return model;
}
