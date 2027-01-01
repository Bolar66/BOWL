import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { writeLook, type Look } from '../../../shared/puppet';
import { drawnByProcessor } from '../studio/sharpness';
import { createActor, type Actor } from './acting';
import { makePuppet, type Puppet } from './puppet';
import { NEAR, SMALL, TABLE } from './sewing';

// Where the pictures of a puppet are taken: the big one of the editor that waves and can be turned, the small ones of the
// choices, and the profile picture. One graphics context draws them all, and every picture is copied to its own canvas.

// What a picture shows
export type View = 'full' | 'head' | 'top' | 'shirt' | 'legs';

// The heights that the picture reaches, on this very puppet
function reach({ head: { position: { y: head } }, tall, chest }: Puppet, view: View): [low: number, high: number] {
  switch (view) {
    case 'full': return [-0.2, Math.max(2.5, tall + 0.16)];
    case 'head': return [head - 0.72, head + 0.72];
    // With the hat
    case 'top': return [head - 0.66, Math.max(head + 0.84, tall + 0.08)];
    case 'shirt': return [chest - 0.62, chest + 0.56];
    case 'legs': return [-0.06, chest - 0.2];
  }
}
const WIDTH: Record<View, number> = { full: 1.95, head: 1.6, top: 1.42, shirt: 1.42, legs: 1.42 };

// The profile picture. The photos that players upload are smaller, so the size tells which one a picture is.
export const PICTURE_SIZE = 256;
const KEPT_PICTURES = 120;
const FRAME_MS = 32;
const HOP_MS = 320;

export interface Workshop {
  // rough: made quickly, while a slider moves. hop: the puppet jumps for joy.
  show: (look: Look, how?: { rough?: boolean; hop?: boolean }) => void;
  // Turns the puppet, in radians
  turn: (angle: number) => void;
  resize: () => void;
  // The small picture of a choice
  small: (look: Look, view: View, size: number) => HTMLCanvasElement;
  // The profile picture as a JPEG
  picture: (look: Look) => string;
  dispose: () => void;
}

// Throws an error if the device cannot show 3D graphics
export function createWorkshop(stage: HTMLCanvasElement, onRestored: () => void): Workshop {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Without a graphics card the puppet stands still, so that the page has time to answer the player
  const still = drawnByProcessor(renderer.getContext());
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sharpness = Math.min(2, window.devicePixelRatio || 1);

  const scene = new THREE.Scene();
  const reflections = new THREE.PMREMGenerator(renderer);
  scene.environment = reflections.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.5;
  reflections.dispose();
  const lamp = new THREE.DirectionalLight('#FFF1DC', 2.3);
  lamp.position.set(-2.4, 4.6, 4);
  lamp.target.position.set(0, 1, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.radius = 5;
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.bias = -0.001;
  Object.assign(lamp.shadow.camera, { left: -1.8, right: 1.8, top: 2.6, bottom: -1.8, near: 1, far: 12 });
  const rim = new THREE.DirectionalLight('#CFE0FF', 1.5);
  rim.position.set(3, 2.6, -2.6);
  const ground = new THREE.MeshStandardMaterial({ roughness: 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(lamp, lamp.target, rim, floor);
  // The floor goes into the wall without an edge
  const wall = new THREE.Color();
  const mist = new THREE.Fog(wall, 1, 10);
  scene.background = wall;
  scene.fog = mist;
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 30);

  // sharp: how many times finer the picture is drawn before it is copied
  function shoot(puppet: Puppet, background: string, to: HTMLCanvasElement, view: View, angle: number, sharp: number) {
    const { width, height } = to;
    if (!width || !height) return;
    const [low, high] = reach(puppet, view);
    const middle = (low + high) / 2;
    camera.aspect = width / height;
    const far = Math.max(high - low, WIDTH[view] / camera.aspect) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) + 0.35;
    camera.position.set(0, middle + far * 0.07, far);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    mist.near = far - 1;
    mist.far = far + 3;
    wall.set(background);
    mist.color.set(background);
    ground.color.set(background);
    puppet.group.rotation.y = angle;
    scene.add(puppet.group);
    renderer.setSize(Math.round(width * sharp), Math.round(height * sharp), false);
    renderer.render(scene, camera);
    scene.remove(puppet.group);
    const g = to.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(renderer.domElement, 0, 0, width, height);
  }

  let look: Look | null = null;
  let puppet: Puppet | null = null;
  let actor: Actor | null = null;
  let angle = -0.25;
  let hop = 0;
  let last = 0;
  let frame = 0;

  function draw() {
    if (!puppet || !look) return;
    puppet.group.position.y = Math.sin(hop * Math.PI) * 0.09;
    shoot(puppet, look.background, stage, 'full', angle, sharpness > 1 ? 1 : 1.5);
  }
  function loop(ms: number) {
    frame = requestAnimationFrame(loop);
    if (document.hidden || ms - last < FRAME_MS) return;
    hop = Math.max(0, hop - (ms - last) / HOP_MS);
    // It looks at the player, if it is not turned away
    actor?.lookAt(Math.abs(Math.sin(angle / 2)) < 0.6 ? camera.position : null);
    actor?.update(ms / 1000, Math.min(0.1, (ms - last) / 1000));
    last = ms;
    draw();
  }
  if (!still) frame = requestAnimationFrame(loop);

  const pictures = new Map<string, HTMLCanvasElement>();
  const canvasOf = (size: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return canvas;
  };
  // The lights that reflect from the puppet were lost with the graphics, so everything is made again
  renderer.domElement.addEventListener('webglcontextrestored', onRestored);

  return {
    show(next, { rough = false, hop: hops = false } = {}) {
      const old = puppet;
      look = next;
      puppet = makePuppet(next, { quality: rough ? TABLE : NEAR });
      actor = createActor(puppet, { calm: calm || still, habits: false });
      actor.update(0, 0.2);
      old?.dispose();
      if (hops && !still) {
        if (!calm) hop = 1;
        actor.flash('glad', 1.2);
      }
      draw();
    },
    turn(by) { angle += by; draw(); },
    resize() {
      const { clientWidth, clientHeight } = stage;
      stage.width = Math.round(clientWidth * sharpness);
      stage.height = Math.round(clientHeight * sharpness);
      draw();
    },
    small(wanted, view, size) {
      const key = `${view} ${size} ${writeLook(wanted)}`;
      const made = pictures.get(key);
      if (made) return made;
      const canvas = canvasOf(Math.round(size * sharpness));
      const model = makePuppet(wanted, { pose: 'rest', quality: SMALL });
      shoot(model, wanted.background, canvas, view, -0.22, 1.6);
      model.dispose();
      pictures.set(key, canvas);
      if (pictures.size > KEPT_PICTURES) pictures.delete(pictures.keys().next().value!);
      return canvas;
    },
    picture(wanted) {
      const canvas = canvasOf(PICTURE_SIZE);
      const model = makePuppet(wanted, { pose: 'rest' });
      model.head.rotation.z = 0.04;
      shoot(model, wanted.background, canvas, 'top', -0.12, 2);
      model.dispose();
      return canvas.toDataURL('image/jpeg', 0.88);
    },
    dispose() {
      cancelAnimationFrame(frame);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      puppet?.dispose();
      floor.geometry.dispose();
      ground.dispose();
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
