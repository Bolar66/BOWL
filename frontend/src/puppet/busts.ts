import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { writeLook } from '../../../shared/puppet';
import type { AvatarData } from '../components/Avatar';
import { toward } from '../studio/parts';
import { drawnByProcessor } from '../studio/sharpness';
import { createActor, type Actor, type Sight } from './acting';
import { lookOf } from './cast';
import { makePuppet, type Puppet } from './puppet';
import { inGame } from './sewing';

// The puppets on the name plates of rock-paper-scissors. The game itself is an ordinary page, so every puppet has a small canvas
// of its own, and one graphics context draws them all side by side.

// The size of the canvas on the page before the plate is scaled
export const BUST = { w: 124, h: 96 };
// How many pixels one unit of the puppet is, and where the middle of the round picture is, from the bottom of the canvas
const UNIT = 51;
const DISC = { r: 24, y: 24 };
const FOV = 16;
const FAR_AWAY = BUST.h / UNIT / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
// The puppets stand this far from each other, so that their shadows do not meet
const APART = 5;
const MOST = 4;
// The game is light, and so are the puppets
const FRAME_MS = 32;

export type Doing = 'waiting' | 'thinking' | 'picked' | 'showing' | 'won' | 'lost' | 'draw' | 'out' | 'away';
export interface Bust {
  who: AvatarData;
  canvas: HTMLCanvasElement;
  doing: Doing;
  // There is not much time left
  hurry: boolean;
  // Where things are on the page, seen from this puppet, in pixels
  looks: { x: number; y: number };
  others: readonly { x: number; y: number }[];
  scale: number;
}
interface Sitting { bust: Bust; code: string; puppet: Puppet; actor: Actor; low: number; glad: number; phase: number; slot: number }

export interface Busts {
  show: (busts: readonly Bust[]) => void;
  dispose: () => void;
}

// Throws an error if the device cannot show 3D graphics, or shows them without a graphics card
export function createBusts(drawn: () => void, lost: () => void): Busts {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const end = () => { renderer.dispose(); renderer.forceContextLoss(); };
  if (drawnByProcessor(renderer.getContext())) {
    end();
    throw new Error('no graphics card');
  }
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setScissorTest(true);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dots = Math.min(2, window.devicePixelRatio || 1);

  const scene = new THREE.Scene();
  const reflections = new THREE.PMREMGenerator(renderer);
  scene.environment = reflections.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.5;
  reflections.dispose();
  const middle = ((MOST - 1) * APART) / 2;
  const lamp = new THREE.DirectionalLight('#FFF1DC', 2.3);
  lamp.position.set(middle - 2.4, 4.6, 4);
  lamp.target.position.set(middle, 1, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 512);
  lamp.shadow.normalBias = 0.03;
  lamp.shadow.bias = -0.001;
  Object.assign(lamp.shadow.camera, { left: -middle - 2, right: middle + 2, top: 2.6, bottom: -1.8, near: -6, far: 18 });
  const rim = new THREE.DirectionalLight('#CFE0FF', 1.5);
  rim.position.set(3, 2.6, -2.6);
  scene.add(lamp, lamp.target, rim);
  const camera = new THREE.PerspectiveCamera(FOV, BUST.w / BUST.h, 1, 30);

  const all = new Map<number, Sitting>();
  const free = Array.from({ length: MOST }, (_, i) => i);
  function remove(id: number, { puppet, slot }: Sitting) {
    scene.remove(puppet.group);
    puppet.dispose();
    free.push(slot);
    all.delete(id);
  }
  function add(bust: Bust, code: string) {
    const slot = free.shift();
    if (slot === undefined) return null;
    const puppet = makePuppet(lookOf(bust.who), { pose: 'cards', quality: inGame() });
    const actor = createActor(puppet, { calm });
    actor.update(0, 0.2);
    puppet.group.position.x = slot * APART;
    scene.add(puppet.group);
    // The top of the head or the hat is a little below the edge of the canvas, but the face of a short one stays above the plate
    const top = BUST.h / UNIT;
    const low = THREE.MathUtils.clamp(puppet.tall + 0.12 - top, 0.66, 1.02);
    const sitting = { bust, code, puppet, actor, low, glad: 0, phase: Math.random() * 6, slot };
    all.set(bust.who.userId, sitting);
    return sitting;
  }

  const AHEAD = 3;
  const place = ({ puppet: { group, head } }: Sitting, { x, y }: { x: number; y: number }, near = AHEAD) =>
    new THREE.Vector3(group.position.x + THREE.MathUtils.clamp(x / 75, -3, 3), head.position.y - THREE.MathUtils.clamp(y / 90, -1.6, 1.6), near);

  // What a puppet does when something happens in the game
  function react(sitting: Sitting, before: Doing | null, { doing, hurry }: Bust) {
    const { actor } = sitting;
    actor.ponder(doing === 'thinking');
    actor.cheer(doing === 'won');
    actor.feel(doing === 'won' ? 'glad' : doing === 'lost' ? 'sad' : doing === 'out' || doing === 'away' ? 'asleep' : hurry && doing === 'thinking' ? 'tense' : 'plain');
    if (before === doing || before === null) return;
    if (doing === 'picked') { actor.play('knock'); actor.flash(Math.random() < 0.5 ? 'sly' : 'glad', 1.1, 0.1); }
    if (doing === 'showing') { actor.play('throw'); actor.flash('tense', 0.9); }
    if (doing === 'lost' && Math.random() < 0.6) actor.play('shrug', 0.5);
    if (doing === 'draw') actor.flash('wow', 1.1);
  }

  let last = 0;
  let request = 0;
  let size = { w: 0, h: 0 };
  function draw(t: number, dt: number) {
    const shown = [...all.values()];
    if (!shown.length) return;
    const scale = Math.max(...shown.map(({ bust }) => bust.scale)) * dots;
    const [w, h] = [Math.round(BUST.w * scale), Math.round(BUST.h * scale)];
    if (size.w !== w || size.h !== h) {
      size = { w, h };
      renderer.setSize(w * MOST, h, false);
    }
    for (const sitting of shown) {
      const { puppet: { group }, actor, bust: { doing } } = sitting;
      const hop = doing === 'won' && !calm ? Math.abs(Math.sin(t * 7 + sitting.phase)) * 0.1 : 0;
      actor.update(t, dt);
      const sunk = doing === 'out' || doing === 'away' ? 0.14 : 0;
      group.position.y = toward(group.position.y, hop - sunk, calm ? 1000 : 16, dt);
      group.rotation.set(actor.lean, actor.turn, actor.sway, 'YXZ');
    }
    renderer.shadowMap.needsUpdate = true;
    for (const { slot, low } of shown) {
      const y = low + BUST.h / UNIT / 2;
      camera.position.set(slot * APART, y, FAR_AWAY);
      camera.lookAt(slot * APART, y, 0);
      renderer.setViewport(slot * w, 0, w, h);
      renderer.setScissor(slot * w, 0, w, h);
      renderer.render(scene, camera);
    }
    const k = w / BUST.w;
    for (const { slot, bust: { canvas } } of shown) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const g = canvas.getContext('2d')!;
      // Below the middle of the round picture it stays inside the circle, and above it comes out
      g.globalCompositeOperation = 'copy';
      g.drawImage(renderer.domElement, slot * w, 0, w, h, 0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      g.beginPath();
      g.rect(0, 0, w, h - DISC.y * k);
      g.arc(w / 2, h - DISC.y * k, DISC.r * k, 0, Math.PI);
      g.fill();
    }
  }
  function loop(ms: number) {
    request = requestAnimationFrame(loop);
    if (ms - last < FRAME_MS) return;
    const dt = Math.min(0.1, Math.max(0, ms - last) / 1000);
    last = ms;
    draw(ms / 1000, dt);
  }
  renderer.domElement.addEventListener('webglcontextlost', lost);

  return {
    show(busts) {
      const here = new Set(busts.map(({ who }) => who.userId));
      for (const [id, sitting] of all) if (!here.has(id)) remove(id, sitting);
      for (const bust of busts) {
        const code = writeLook(lookOf(bust.who));
        let sitting = all.get(bust.who.userId) ?? null;
        if (sitting && sitting.code !== code) { remove(bust.who.userId, sitting); sitting = null; }
        const before = sitting?.bust.doing ?? null;
        sitting ??= add(bust, code);
        if (!sitting) continue;
        sitting.bust = bust;
        react(sitting, before, bust);
        const sights: Sight[] = bust.others.map(at => ({ at: place(sitting, at), kind: 'puppet' }));
        sights.push({ at: new THREE.Vector3(sitting.puppet.group.position.x, sitting.low + 1.2, FAR_AWAY), kind: 'player' });
        // Somebody who has won looks at the player
        sitting.actor.lookAt(bust.doing === 'won' ? sights.at(-1)!.at : place(sitting, bust.looks), sights);
      }
      if (!all.size) { cancelAnimationFrame(request); request = 0; }
      else if (!request) {
        last = performance.now();
        draw(last / 1000, 0);
        request = requestAnimationFrame(loop);
        drawn();
      }
    },
    dispose() {
      cancelAnimationFrame(request);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      for (const [id, sitting] of all) remove(id, sitting);
      scene.environment?.dispose();
      end();
    },
  };
}
