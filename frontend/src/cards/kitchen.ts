import * as THREE from 'three';
import type { Colour } from '../../../shared/lastCard';
import { hazeTexture } from '../studio/parts';
import type { Place } from './arena';
import { createCat, type Cat } from './cat';
import { addKitchenTable, contact, type Setting } from './kitchenTable';
import { addRoom } from './kitchenRoom';
import type { Places } from './places';

// The kitchen of the friends' games: a big wooden table under a warm lamp, and a cat that sleeps through most of it

// What the game tells about the table. It is read in every picture, so a new kitchen after turning the phone knows it too.
export interface Mood {
  colour: Colour;
  direction: 1 | -1;
  // How many times something exciting has happened: then the cat looks up
  thrills: number;
  // The number of the latest change of the direction
  turns: number;
}

// What the glaze reflects: the lamp, the blue window and the warm walls
function reflections(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#3B2112');
  const lamps: [string, number, [number, number, number], number, number][] = [
    ['#FFE2AE', 17, [0, 5.4, -0.6], 1.5, 1.5], ['#FFD9A0', 5, [-2.6, 5, 3], 2.6, 0.7], ['#9CB8FF', 3.4, [0, 2, -7], 3.6, 3],
    ['#E9A765', 1.6, [-7, 2, 0], 1, 6], ['#E9A765', 1.6, [7, 2, 0], 1, 6], ['#D9955A', 0.9, [0, 3, 8], 8, 4],
  ];
  for (const [color, strength, at, w, h] of lamps) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    room.add(lamp);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const { texture } = maker.fromScene(room, 0.02);
  maker.dispose();
  return texture;
}

function addLights(root: THREE.Object3D, { board, tall }: Places, lampAt: THREE.Vector3) {
  root.add(new THREE.HemisphereLight('#FFE9CC', '#5A3218', 0.8));
  const lamp = new THREE.SpotLight('#FFDCA0', 46, 20, tall ? 0.72 : 0.8, 0.8, 1.75);
  lamp.position.set(-0.9, 6.4, 1.5);
  lamp.target.position.set(0, 0, board.z - 0.1);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.012;
  lamp.shadow.radius = 7;
  // On everything that is turned towards the player. It is in front of the own cards, so it does not shine on them.
  const fill = new THREE.SpotLight('#FFE6C4', 5.5, 12, 1.15, 1, 1);
  fill.position.set(0.6, 2.5, 2.9);
  fill.target.position.set(0, 0.4, -1.5);
  const bulb = new THREE.PointLight('#FFC477', 6, 9, 1.6);
  bulb.position.copy(lampAt).y -= 0.15;
  // The blue of the evening comes in from behind the players
  const dusk = new THREE.SpotLight('#9DB6FF', 2.5, 14, 0.8, 0.9, 1.5);
  dusk.position.set(0, 2.6, -4.3);
  dusk.target.position.set(0, 0, 0.6);
  root.add(lamp, lamp.target, fill, fill.target, bulb, dusk, dusk.target);
  for (const x of [-4.2, 4.2]) {
    const side = new THREE.PointLight('#FFB46A', 5, 9, 1.7);
    side.position.set(x, 2.5, -1.6);
    root.add(side);
  }
}

const THRILL_S = 5;

export function createKitchen(scene: THREE.Scene, renderer: THREE.WebGLRenderer, places: Places, calm: boolean, mood: Mood, set: Setting = 'colours'): Place {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color('#1C0F07');
  scene.fog = null;
  scene.environment = reflections(renderer);
  scene.environmentIntensity = 0.5;
  const { ring, edge, signs, steam } = addKitchenTable(root, places, calm, set);
  const room = addRoom(root, places, calm);
  addLights(root, places, room.lamp);
  signs?.arrows.show(mood.colour);

  // The cat takes a moment to make, so it comes after the first picture
  let cat: Cat | null = null;
  let seen = mood.thrills;
  const coming = window.setTimeout(() => {
    cat = createCat(root, calm);
    const [x, z, size] = places.tall ? [0.7, 2.08, 0.74] : set === 'pack' ? [1.86, 1.24, 0.95] : [1.86, -0.1, 1];
    cat.group.position.set(x, 0.02, z);
    cat.group.rotation.y = -0.25;
    cat.group.scale.setScalar(size);
    contact(root, x, z, 0.62 * size);
    fresh = 4;
  }, 60);

  let fresh = 0;
  let still = false;
  let turns = mood.turns;
  let joy = 0;
  return {
    get moving() { if (fresh > 0) fresh -= 1; return fresh > 0; },
    setTurn(turn) {
      ring.uniforms.on.value = turn ? 1 : 0;
      if (!turn) return;
      ring.uniforms.at.value = edge.at(turn.angle);
      ring.uniforms.wide.value = (Math.max(0.02, turn.left) * 0.62) / edge.long;
    },
    setStill(on) { still = on; },
    setNews() {},
    cheer() { if (joy === 0) cat?.wake(THRILL_S * 2); joy = 1; },
    update(t, dt) {
      joy = Math.max(0, joy - dt * 0.2);
      if (signs) {
        if (mood.turns > turns) { signs.arrows.flash(); signs.inlay.flash(); }
        turns = mood.turns;
        signs.arrows.show(mood.colour);
        signs.arrows.update(dt, mood.direction, still);
        signs.inlay.update(dt, mood.direction);
      }
      if (mood.thrills > seen) cat?.wake(THRILL_S);
      seen = mood.thrills;
      cat?.update(t, dt);
      steam(t);
      room.update(t);
    },
    dispose() {
      window.clearTimeout(coming);
      scene.remove(root);
      root.traverse(o => {
        const { geometry, material } = o as Partial<THREE.Mesh>;
        geometry?.dispose();
        for (const m of Array.isArray(material) ? material : material ? [material] : []) {
          const { map, bumpMap } = m as THREE.MeshStandardMaterial;
          if (map !== hazeTexture()) map?.dispose();
          bumpMap?.dispose();
          m.dispose();
        }
      });
      scene.environment?.dispose();
    },
  };
}
