import * as THREE from 'three';
import { PHYSICS, TABLE, WEIGHTS, type Team } from '../../../shared/shuffleboard';
import { GUTTER, TEAM_COLORS } from './places';
import { boardPicture, capPicture, floorPicture, walnut } from './wood';

// The table and its light, and the weights

const WALL = 0.55;
const MIDDLE = -TABLE.end / 2;

// Lamps that are seen only in the shine of the wood and the steel
function reflections(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#14130f');
  const lamps: { color: string; strength: number; at: [number, number, number]; size: [number, number] }[] = [
    { color: '#fff0d2', strength: 11, at: [0, 6, -4], size: [1.7, 6] },
    { color: '#D4FF3A', strength: 1.8, at: [-8, 2.5, 0], size: [1.4, 6] },
    { color: '#9CC8FF', strength: 2.4, at: [8, 3, 2], size: [1.8, 6] },
    { color: '#ffffff', strength: 2, at: [0, 3, -9], size: [8, 1] },
  ];
  for (const { color, strength, at, size } of lamps) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    room.add(lamp);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const { texture } = maker.fromScene(room, 0.03);
  maker.dispose();
  room.traverse(o => { if (o instanceof THREE.Mesh) { (o.geometry as THREE.BufferGeometry).dispose(); (o.material as THREE.Material).dispose(); } });
  return texture;
}

function light(scene: THREE.Scene) {
  const sun = new THREE.DirectionalLight('#FFF3DE', 2.2);
  sun.position.set(-3, 11, MIDDLE);
  sun.target.position.set(0, 0, MIDDLE);
  sun.castShadow = true;
  sun.shadow.camera.up.set(1, 0, 0);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 4.2, bottom: -4.2, near: 2, far: 20 });
  sun.shadow.mapSize.set(4096, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.01;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#F1EFDF', '#2a1c10', 0.7));
  for (const [z, strength] of [[-24.6, 150], [-12, 70]] as const) {
    const lamp = new THREE.SpotLight('#FFE6BC', strength, 24, 0.5, 0.95, 1.8);
    lamp.position.set(0, 9, z + 5.5);
    lamp.target.position.set(0, 0, z);
    scene.add(lamp, lamp.target);
  }
}

export function createTable(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  scene.environment = reflections(renderer);
  scene.environmentIntensity = 0.6;
  const box = ([w, h, d]: [number, number, number], at: [number, number, number], skin: THREE.Material | THREE.Material[], shadow = true) => {
    const object = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), skin);
    object.position.set(...at);
    object.castShadow = shadow;
    object.receiveShadow = true;
    scene.add(object);
  };
  const wood = new THREE.MeshPhysicalMaterial({ map: boardPicture(), roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.22, envMapIntensity: 0.55 });
  const side = new THREE.MeshStandardMaterial({ color: '#B98A4E', roughness: 0.5 });
  box([2 * TABLE.side, 0.5, TABLE.end], [0, -0.25, MIDDLE], [side, side, wood, side, side, side]);

  const width = 2 * (TABLE.side + GUTTER.wide);
  const long = TABLE.end + 2 * GUTTER.end;
  box([width + 0.4, 0.2, long + 0.4], [0, GUTTER.deep - 0.1, MIDDLE], new THREE.MeshStandardMaterial({ color: '#1E2B18', roughness: 0.95 }), false);
  const nut = new THREE.MeshPhysicalMaterial({ map: walnut(), roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  // The grain of the short walls goes across the table
  const across = nut.clone();
  across.map = nut.map!.clone();
  across.map.center.set(0.5, 0.5);
  across.map.rotation = Math.PI / 2;
  across.map.repeat.set(0.3, 1.2);
  const strip = new THREE.MeshBasicMaterial({ color: '#9FC42A' });
  for (const k of [-1, 1]) {
    box([WALL, 1.5, long + 2 * WALL], [k * (width / 2 + WALL / 2), -0.53, MIDDLE], nut);
    box([0.05, 0.02, long], [k * (width / 2 + 0.12), 0.225, MIDDLE], strip, false);
    box([width, 1.5, WALL], [0, -0.53, MIDDLE + k * (long / 2 + WALL / 2)], across);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 90).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: floorPicture(), fog: false, toneMapped: false }));
  floor.position.set(0, -7, MIDDLE - 6);
  scene.add(floor);
  light(scene);
}

// ---------- The weights: steel, with a cap in the colour of the side ----------
const S = PHYSICS.size;
const lathe = (points: [number, number][], parts: number) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), parts);

export function createWeights(scene: THREE.Scene) {
  const steelShape = lathe([
    [0, 0.004], [S * 0.9, 0.004], [S, 0.02], [S, 0.062], [S * 0.955, 0.072], [S * 0.955, 0.084], [S, 0.094], [S, 0.138], [S * 0.95, 0.152], [S * 0.82, 0.156],
  ], 64);
  const sideShape = lathe([[S * 0.82, 0.15], [S * 0.82, 0.185], [S * 0.77, 0.2]], 56);
  const topShape = new THREE.CircleGeometry(S * 0.77, 56).rotateX(-Math.PI / 2);
  const steel = new THREE.MeshStandardMaterial({ color: '#D5DADD', metalness: 0.95, roughness: 0.24, envMapIntensity: 1.9 });
  const caps = TEAM_COLORS.map(color => ({
    side: new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
    top: new THREE.MeshPhysicalMaterial({ map: capPicture(color), roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 0.4 }),
  }));

  // Rings around the weights that count
  const halos = Array.from({ length: WEIGHTS }, () => {
    const halo = new THREE.Group();
    for (const [inner, outer, color, y] of [[1.12, 1.6, '#14170F', 0.006], [1.2, 1.52, '#D4FF3A', 0.009]] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(S * inner, S * outer, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color }));
      ring.position.y = y;
      halo.add(ring);
    }
    halo.visible = false;
    scene.add(halo);
    return halo;
  });

  return {
    make(team: Team) {
      const weight = new THREE.Group();
      const { side, top } = caps[team]!;
      for (const [shape, skin, y] of [[steelShape, steel, 0], [sideShape, side, 0], [topShape, top, 0.2]] as const) {
        const part = new THREE.Mesh(shape, skin);
        part.position.y = y;
        part.castShadow = true;
        part.receiveShadow = shape === steelShape;
        weight.add(part);
      }
      scene.add(weight);
      return weight;
    },
    showCounting(stones: readonly { x: number; y: number }[]) {
      halos.forEach((halo, i) => {
        const s = stones[i];
        halo.visible = !!s;
        if (s) halo.position.set(s.x, 0, -s.y);
      });
    },
  };
}
