import * as THREE from 'three';
import { drawing, hazeTexture, mesh, toward } from '../studio/parts';
import { createConfetti, createRig, createScreens, createStands } from './arenaHall';
import { addTable } from './arenaTable';
import { groundOf, type Ground } from './clearance';
import { FLOOR, type Places } from './places';

// The hall of the BOWL Open: a table of porcelain, velvet and gold under the lamps, a curved wall of light with the pictures
// of the sponsors, and the audience in the dark

export interface Turn { angle: number; left: number }
export interface Place {
  // Light on the edge of the table in front of the one whose turn it is. left: how much of the time is left.
  setTurn: (turn: Turn | null) => void;
  // During the player's own turn nothing moves in the hall
  setStill: (still: boolean) => void;
  setNews: (line: string) => void;
  // How high the table is at a place. Without it the table is flat.
  ground?: Ground;
  cheer: () => void;
  resize?: (pixels: number) => void;
  // Something that has a shadow has changed
  readonly moving?: boolean;
  update: (t: number, dt: number) => void;
  dispose: () => void;
}

// What the shiny things reflect: a long lamp above the table, the wall of light behind it, and a cold and a warm side
function reflections(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#04050d');
  const lamps: [string, number, [number, number, number], number, number][] = [
    ['#fff1d6', 16, [0, 6, 0.6], 5.5, 0.7], ['#fff1d6', 9, [0, 5.6, 3.4], 3.4, 0.5], ['#86a8ff', 5, [0, 2, -8], 11, 2.2],
    ['#4d7dff', 6, [-7.5, 2.4, 0], 1, 4.4], ['#ffb46a', 4.5, [7.5, 2.4, 0], 1, 4.4], ['#ffffff', 7, [-3.6, 4.4, -4.6], 0.5, 0.5], ['#ffffff', 7, [3.6, 4.4, -4.6], 0.5, 0.5],
  ];
  for (const [color, strength, at, w, h] of lamps) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }));
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    room.add(lamp);
  }
  const maker = new THREE.PMREMGenerator(renderer);
  const { texture } = maker.fromScene(room, 0.012);
  maker.dispose();
  return texture;
}

function addLights(root: THREE.Object3D, { board, tall, table, screen }: Places) {
  root.add(new THREE.HemisphereLight('#AFC0FF', '#0A0A18', 0.16));
  // The lamp above the table. Outside its light the table is dark.
  const lamp = new THREE.SpotLight('#FFEBC8', 60, 22, tall ? 0.44 : 0.5, 0.85, 1.8);
  lamp.position.set(-0.7, 7.4, 2.6);
  lamp.target.position.set(0, 0, board.z - 0.35);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.012;
  lamp.shadow.radius = 6;
  // From behind, so that everybody has a bright edge against the dark hall. It does not reach the near edge of the table, which
  // would throw it straight into the player's eyes.
  const back = new THREE.SpotLight('#A9C1FF', 46, 18, 0.43, 0.7, 1.6);
  back.position.set(0, screen.y + 3.6, screen.z + 1.2);
  back.target.position.set(0, 0, table.z - table.rz - 0.5);
  // The wall lights the players in the colour of its picture
  const wall = new THREE.PointLight('#3B64FF', 9, 12, 1.7);
  wall.position.set(0, screen.y + 0.3, screen.z + 1.8);
  root.add(lamp, lamp.target, back, back.target, wall);
  for (const [color, x, power] of [['#3E6CFF', -5, 6], ['#FF9A4D', 5, 5]] as const) {
    const side = new THREE.PointLight(color, power, 11, 1.8);
    side.position.set(x, 2.2, 0.6);
    root.add(side);
  }
  return wall;
}

export function createArena(scene: THREE.Scene, renderer: THREE.WebGLRenderer, places: Places, calm: boolean): Place {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color('#03040A');
  scene.fog = new THREE.Fog('#03040A', 14, 30);
  scene.environment = reflections(renderer);
  scene.environmentIntensity = 0.42;
  const wall = addLights(root, places);

  const floor = drawing(256, 256, (g, w) => {
    const f = g.createRadialGradient(w / 2, w * 0.45, 4, w / 2, w * 0.45, w / 2);
    f.addColorStop(0, '#0D1230');
    f.addColorStop(0.5, '#070917');
    f.addColorStop(1, '#03040A');
    g.fillStyle = f;
    g.fillRect(0, 0, w, w);
  });
  floor.redraw();
  mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: floor.texture, fog: false }), root, [0, FLOOR, -0.5], false);

  const { ring, edge } = addTable(root, places);
  const screens = createScreens(root, places, calm);
  const stands = createStands(root, places);
  const rig = createRig(root, places, screens.top, screens.wide);
  const confetti = createConfetti(root, places);

  let still = false;
  let joy = 0;
  const tint = new THREE.Color();
  const white = new THREE.Color('#FFFFFF');
  return {
    setTurn(turn) {
      ring.uniforms.on.value = turn ? 1 : 0;
      if (!turn) return;
      ring.uniforms.at.value = edge.at(turn.angle);
      ring.uniforms.wide.value = (Math.max(0.02, turn.left) * 0.62) / edge.long;
    },
    setStill(on) { still = on; screens.setStill(on); },
    setNews: screens.setNews,
    ground: groundOf(places.table),
    cheer() {
      if (joy > 0) return;
      joy = 1;
      stands.cheer();
      if (!calm) confetti.start();
    },
    resize: stands.resize,
    update(t, dt) {
      joy = Math.max(0, joy - dt * 0.16);
      screens.update(dt);
      stands.update(t, dt, still, calm);
      rig.update(t, dt, still, calm, Math.min(1, joy * 1.6));
      confetti.update(dt);
      wall.color.lerp(tint.set(screens.color).lerp(white, 0.3), 1 - Math.exp(-3 * dt));
      wall.intensity = toward(wall.intensity, still ? 5 : 9, 4, dt);
      stands.rim.copy(wall.color);
      screens.light.material.color.copy(wall.color);
      screens.wash.material.color.copy(wall.color);
      screens.light.material.opacity = toward(screens.light.material.opacity, still ? 0.05 : 0.1, 4, dt);
    },
    dispose() {
      scene.remove(root);
      root.traverse(o => {
        const { geometry, material } = o as Partial<THREE.Mesh>;
        geometry?.dispose();
        for (const m of Array.isArray(material) ? material : material ? [material] : []) {
          const { map, bumpMap } = m as THREE.MeshStandardMaterial;
          if (map !== hazeTexture()) map?.dispose();
          bumpMap?.dispose();
          ((m as THREE.ShaderMaterial).uniforms?.map?.value as THREE.Texture | undefined)?.dispose();
          m.dispose();
        }
      });
      scene.environment?.dispose();
    },
  };
}
