import * as THREE from 'three';
import { drawing } from '../studio/parts';
import { CARD_PX, CARD_RATIO } from './faces';
import type { Pen } from './sponsors/pen';
import { BEND, clearance, THICK, type Ground } from './clearance';
import { MOVE_MS, poseOf, type Move } from './moves';

// The cards in the picture. The game says where every card is now, and this module moves each of them there: a new one comes
// from the deck, and one that is no longer told leaves the table.

export interface OnTable { x: number; y: number; z: number; yaw?: number; tilt?: number; roll?: number }
// A place in the player's hand, in pixels of the picture
// near: a card with a bigger number is in front of the others
export interface InHand { px: number; py: number; roll?: number; near?: number }
export interface CardSpot {
  key: string;
  // Null: the players see only the back
  face: string | null;
  // The width, in units of the table or in pixels
  size: number;
  at: OnTable | InHand;
  up: boolean;
  // Milliseconds before it begins to move
  wait?: number;
  // dim: cannot be thrown; under: covered by a newer card; aside: held by somebody whose turn it is not
  look?: 'plain' | 'dim' | 'lit' | 'under' | 'aside';
  // How the card gets there: a new one, and one that was already seen
  enter?: Move;
  move?: Move;
  // Which way it turns on its way: 1 or -1
  side?: number;
  // Where a new card comes from, if not from the deck
  start?: { at: OnTable; size: number };
}
const inHand = (at: CardSpot['at']): at is InHand => 'px' in at;

const HAND_FAR = 2.1;
const HAND_GAP = 0.011;
const LIGHT = { plain: 1, lit: 1, dim: 0.36, under: 0.34, aside: 0.55 };
const CORNER = 0.075;

// A card that is 1 wide, a little bent like a real one. The edge is made of thin strips, so the corners are round.
function cardShape(front: boolean) {
  const [w, h] = [0.5, CARD_RATIO / 2];
  const xs = [0, 0.1, 0.25, 0.5, 0.75, 1].map(k => -w + CORNER * k);
  for (let i = 1; i < 8; i++) xs.push(-w + CORNER + ((2 * w - 2 * CORNER) * i) / 8);
  xs.push(...[1, 0.75, 0.5, 0.25, 0.1, 0].map(k => w - CORNER * k));
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  xs.forEach((x, i) => {
    const inCorner = Math.max(0, Math.abs(x) - (w - CORNER));
    const top = h - CORNER + Math.sqrt(Math.max(0, CORNER ** 2 - inCorner ** 2));
    const z = -BEND * (x / w) ** 2 + (front ? THICK : -THICK);
    for (const y of [top, -top]) {
      positions.push(x, y, z);
      uvs.push(front ? x / (2 * w) + 0.5 : 0.5 - x / (2 * w), y / (2 * h) + 0.5);
    }
    if (i === 0) return;
    const [a, b, c, d] = [i * 2 - 2, i * 2 - 1, i * 2, i * 2 + 1];
    index.push(...(front ? [a, b, c, c, b, d] : [a, c, b, c, d, b]));
  });
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}

interface Card {
  mesh: THREE.Group;
  front: THREE.MeshPhysicalMaterial;
  back: THREE.MeshPhysicalMaterial;
  face: string | null;
  spot: CardSpot;
  // held: was it in the player's hand?
  from: { at: THREE.Vector3; turn: THREE.Quaternion; size: number; held: boolean };
  // Is it on its way from the pile?
  fromHome: boolean;
  began: number;
  move: Move;
  gone: boolean;
  light: number;
}

export interface CardPictures {
  face: (g: Pen, card: string) => void;
  back: (g: Pen) => void;
  // How bright the cards are on the table: white paper under a near lamp needs less than 1
  bright?: number;
  // How much light a lit card has of its own. White paper must not shine so much that its marks are lost.
  glow?: number;
}

const FLAT: Ground = () => 0;
// Half of the pile of cards, and a little more
const PILE = { x: 0.32, z: 0.45 };

export function createDeck(scene: THREE.Scene, camera: THREE.PerspectiveCamera, pictures: CardPictures, calm = false) {
  const shapes = [cardShape(true), cardShape(false)] as const;
  const textures = new Map<string, THREE.Texture>();
  function picture(name: string, draw: (g: Pen) => void) {
    let texture = textures.get(name);
    if (!texture) {
      const made = drawing(CARD_PX.w, CARD_PX.h, g => draw(g));
      made.redraw();
      texture = made.texture;
      texture.anisotropy = 16;
      textures.set(name, texture);
    }
    return texture;
  }
  const backPicture = picture('back', pictures.back);
  const cards = new Map<string, Card>();
  let home: OnTable = { x: 0, y: 0, z: 0 };
  let away: OnTable = home;
  let size = { w: 1, h: 1 };
  let moving = true;

  const goal = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), size: 1 };
  const [turnY, turnX, turnZ] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const [X, Y, Z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  // Where the card should be now. A place in the hand moves with the camera.
  function aim({ at, size: wide, up }: CardSpot) {
    if (inHand(at)) {
      const far = HAND_FAR - (at.near ?? 0) * HAND_GAP;
      const unit = (2 * far * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / size.h;
      // The picture may have been moved up, but the hand stays where it is
      const lift = camera.view?.enabled ? camera.view.offsetY : 0;
      goal.at.set((at.px - size.w / 2) * unit, (size.h / 2 - at.py - lift) * unit, -far).applyMatrix4(camera.matrixWorld);
      goal.turn.copy(camera.quaternion).multiply(turnZ.setFromAxisAngle(Z, at.roll ?? 0));
      goal.size = wide * unit;
    } else {
      // The edges of a bent card are lower than its middle, and they must not sink into the table
      goal.at.set(at.x, at.y + wide * BEND, at.z);
      goal.turn.copy(turnY.setFromAxisAngle(Y, at.yaw ?? 0)).multiply(turnX.setFromAxisAngle(X, at.tilt ?? -Math.PI / 2)).multiply(turnZ.setFromAxisAngle(Z, at.roll ?? 0));
      goal.size = wide;
    }
    if (!up) goal.turn.multiply(turnY.setFromAxisAngle(Y, Math.PI));
    return goal;
  }

  const overPile = (ground: Ground): Ground => (x, z) => Math.max(ground(x, z), Math.abs(x - home.x) < PILE.x && Math.abs(z - home.z) < PILE.z ? home.y : 0);

  function make(spot: CardSpot, now: number): Card {
    const skin = () => new THREE.MeshPhysicalMaterial({ map: backPicture, roughness: 0.72, specularIntensity: 0.3, envMapIntensity: 0.25, emissive: '#ffffff', emissiveMap: backPicture, emissiveIntensity: 0.1 });
    const [front, back] = [skin(), skin()];
    const mesh = new THREE.Group();
    for (const [shape, material] of [[shapes[0], front], [shapes[1], back]] as const) {
      const side = new THREE.Mesh(shape, material);
      side.receiveShadow = true;
      mesh.add(side);
    }
    scene.add(mesh);
    const start = aim({ ...spot, at: spot.start?.at ?? home, up: false, size: spot.start?.size ?? (inHand(spot.at) ? 0.4 : spot.size) });
    return { mesh, front, back, face: null, spot, from: { at: start.at.clone(), turn: start.turn.clone(), size: start.size, held: false }, fromHome: !spot.start, began: now, move: spot.enter ?? 'hop', gone: false, light: 1 };
  }
  function show(card: Card, face: string | null) {
    if (face === card.face || !face) return;
    card.face = face;
    card.front.map = card.front.emissiveMap = picture(face, g => pictures.face(g, face));
    card.front.needsUpdate = true;
  }
  const same = (a: CardSpot, b: CardSpot) => JSON.stringify([a.at, a.size, a.up]) === JSON.stringify([b.at, b.size, b.up]);
  function send(card: Card, spot: CardSpot, now: number) {
    // A card that is still in the air goes on at once
    const flying = now - card.began - (card.spot.wait ?? 0) < MOVE_MS[card.move];
    card.from.at.copy(card.mesh.position);
    card.from.turn.copy(card.mesh.quaternion);
    card.from.size = card.mesh.scale.x;
    card.from.held = inHand(card.spot.at);
    card.fromHome = false;
    card.began = now;
    card.move = spot.move ?? 'hop';
    card.spot = flying ? { ...spot, wait: 0 } : spot;
  }
  function remove(key: string, card: Card) {
    scene.remove(card.mesh);
    card.front.dispose();
    card.back.dispose();
    cards.delete(key);
  }

  return {
    // One card for the first picture, so that everything the cards need is ready before they are dealt
    trial() {
      const card = make({ key: 'trial', face: null, size: 0.1, up: false, at: { x: 0, y: -1, z: 0 } }, 0);
      return () => { scene.remove(card.mesh); card.front.dispose(); card.back.dispose(); };
    },
    // from: where new cards come from; to: where the old ones go
    setHome(from: OnTable, to: OnTable) { home = from; away = to; },
    resize(w: number, h: number) { size = { w, h }; },
    // quiet: the cards that are not told any more just go, without flying away
    show(spots: readonly CardSpot[], now: number, atOnce = false, quiet = false) {
      const told = new Set(spots.map(s => s.key));
      for (const [key, card] of cards) {
        if (told.has(key) || card.gone) continue;
        if (atOnce || quiet) { remove(key, card); moving = true; continue; }
        send(card, { ...card.spot, at: away, up: false, size: 0.4, wait: 0, move: 'gather' }, now);
        card.gone = true;
      }
      for (const spot of spots) {
        let card = cards.get(spot.key);
        if (card?.gone) { remove(spot.key, card); card = undefined; }
        if (!card) {
          card = make(spot, now);
          cards.set(spot.key, card);
        } else if (!same(card.spot, spot)) send(card, spot, now);
        // A card that is already there does not wait again
        else card.spot = { ...spot, wait: card.spot.wait };
        show(card, spot.face);
        if (atOnce) card.began = -Infinity;
      }
    },
    update(now: number, dt: number, ground: Ground = FLAT) {
      moving = false;
      for (const [key, card] of cards) {
        const { spot, mesh, from } = card;
        const target = aim(spot);
        const k = Math.min(1, Math.max(0, (now - card.began - (spot.wait ?? 0)) / MOVE_MS[card.move]));
        if (k < 1) moving = true;
        if (k >= 1 && card.gone) { remove(key, card); moving = true; continue; }
        const { along: e, lift, spin, flip, grow } = poseOf(card.move, k, spot.side);
        mesh.position.lerpVectors(from.at, target.at, e);
        mesh.position.y += lift;
        // The face is up well before the card is over the others, so that its edge does not cut through them
        mesh.quaternion.slerpQuaternions(from.turn, target.turn, card.move === 'hop' ? e : 1 - (1 - e) ** 2.4);
        // A calm card goes the same way, but it does not whirl
        if (spin && !calm) mesh.quaternion.multiply(turnZ.setFromAxisAngle(Z, spin));
        if (flip && !calm) mesh.quaternion.multiply(turnY.setFromAxisAngle(Y, flip));
        mesh.scale.setScalar((from.size + (target.size - from.size) * e) * (calm ? 1 : 1 + grow));
        // A card that turns over beside its place stands on its edge for a moment, and the edge stays on the table
        mesh.position.y += clearance(mesh.position, mesh.quaternion, mesh.scale.x, card.fromHome && k > 0 && k < 1 ? overPile(ground) : ground);
        const held = inHand(spot.at);
        for (const side of mesh.children) side.castShadow = !held;
        const light = LIGHT[spot.look ?? 'plain'];
        card.light += (light - card.light) * (1 - Math.exp(-9 * dt));
        // The own cards are brighter than the ones on the table, and it changes on the way
        const near = held === from.held ? Number(held) : held ? e : 1 - e;
        const bright = THREE.MathUtils.lerp(pictures.bright ?? 1, 1, near);
        const glow = THREE.MathUtils.lerp(spot.look === 'lit' ? pictures.glow ?? 0.3 : 0.14, 0.6, near);
        for (const skin of [card.front, card.back]) {
          skin.color.setScalar(card.light * bright);
          skin.emissiveIntensity = glow * card.light * bright;
        }
      }
    },
    // Is any card on its way? Only then do the shadows change.
    get moving() { return moving; },
    dispose() {
      for (const [key, card] of cards) remove(key, card);
      for (const texture of textures.values()) texture.dispose();
      for (const shape of shapes) shape.dispose();
    },
  };
}
export type Deck = ReturnType<typeof createDeck>;
