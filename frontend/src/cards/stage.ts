import * as THREE from 'three';
import { closePicture, forgetHaze, toward } from '../studio/parts';
import { createSharpness, drawnByProcessor } from '../studio/sharpness';
import type { Place, Turn } from './arena';
import { createChips, type StackSpot } from './chips';
import { CARD_RATIO } from './faces';
import { createDeck, type CardPictures, type CardSpot, type OnTable } from './deck';
import { createPeople, type Chairs, type Seated } from './people';
import { createPicture } from './picture';
import { atEdge, placesFor, type HeadSpot, type Places, type Spot } from './places';
import type { Marker } from './pucks';

// A card table in 3D, seen from the player's own chair, behind the own cards. The game tells what is on the table now, and
// the table moves everything from where it was.

export interface TableScene {
  others: Seated[];
  cards: CardSpot[];
  stacks: StackSpot[];
  // The dealer button and the markers of the blinds
  markers: Partial<Record<Marker, Spot>>;
  turn: Turn | null;
  // Nothing moves in the background while the player thinks
  still: boolean;
  news: string;
  // Where the texts of the page are on the table, by the name in their data-at
  labels: Record<string, Spot | HeadSpot>;
  // Where new cards come from, and where the old ones go
  from: OnTable;
  to: OnTable;
  // The angle of the seat that the player looks at, if they are not looking around themself. Null is the middle of the table.
  gaze: number | null;
  // A look that is not needed. A player who does not want movement is not turned for it.
  glance?: boolean;
  // How close the player leans, from 0 to 1: closer when it gets exciting
  close?: number;
  // How many pixels the table is moved up, to make room for something in front of it
  lift?: number;
  // The part of the picture that is free of the panels of the page, in pixels from the top
  free?: number;
  // How much higher the names wait that are not in the picture, as a part of its height
  namesUp?: number;
  party?: boolean;
  // The cards that are no longer told just go, without flying to where the old ones go
  quiet?: boolean;
}
export interface View { w: number; h: number }
export type Build = (places: Places, view: View) => TableScene;

export interface StageOptions {
  place: (scene: THREE.Scene, renderer: THREE.WebGLRenderer, places: Places, calm: boolean) => Place;
  pictures: CardPictures;
  chairs?: Chairs;
}

const EDGE_PX = 5;
// The room that the phone asks for is a little bigger than the camera itself
const CAMERA_FREE_PX = 8;
// How far the player can turn their head, in radians: up, down, and to the sides at least this much. Mostly the players who
// sit furthest on the sides decide.
const TURN = { side: 0.18, up: 0.2, down: 0.16 };
// After looking around the player is left in peace for this long
const PEACE_MS = 3500;
const TAG_GAP_PX = 6;
// A device without a graphics card draws only one picture of this many, so that the page has time to answer the player
const PLAIN_FRAMES = 3;

// Throws an error if the device cannot show 3D graphics
export function createStage({ area, labels }: { area: HTMLElement; labels: HTMLElement }, { place: makePlace, pictures, chairs = 'leather' }: StageOptions) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'cards-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  area.prepend(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 60);
  const picture = createPicture(renderer, scene, camera);
  const sharpness = createSharpness({ light: drawnByProcessor(renderer.getContext()) });
  const lighten = () => {
    picture.setGlow(sharpness.full);
    picture.setSmooth(!sharpness.plain);
  };
  lighten();

  // How near the edge of the screen a name may be. The camera of a phone on its side must not cover it (.lc-labels in LastCard.css).
  let margin = EDGE_PX;
  const view: View = { w: Math.max(1, area.clientWidth), h: Math.max(1, area.clientHeight) };
  let places = placesFor(view.w, view.h);
  let place = makePlace(scene, renderer, places, calm);
  const deck = createDeck(scene, camera, pictures, calm);
  const chips = createChips(scene);
  const people = createPeople(scene, calm, chairs);
  let build: Build | null = null;
  let shown: TableScene | null = null;

  // With a mouse, the head turns a little after the pointer
  const lean = { x: 0, y: 0, toX: 0, toY: 0 };
  // The first look comes from above, over the table, and lands in the player's chair
  const arrival = { k: calm ? 1 : 0 };
  let close = 0;
  let lift = 0;
  // Where the player looks: to the side and up, now and soon. A finger or the mouse turns it, and so does the game.
  const gaze = { side: 0, up: 0, toSide: 0, toUp: 0, speed: 0, held: false, freeAt: 0 };
  const seen = () => Math.atan(Math.tan(THREE.MathUtils.degToRad(places.camera.fov / 2)) * camera.aspect);
  // Where a seat is, seen from the player's own chair: 0 is straight ahead
  function sideOf(angle: number) {
    const seat = atEdge(places.table, angle, 0.45);
    return Math.atan2(seat.x - eye.x, eye.z - seat.z);
  }
  // asked: the player wants to look there
  function lookAtSeat(angle: number | null, asked = false) {
    if (gaze.held || performance.now() < gaze.freeAt) return;
    gaze.speed = gaze.toUp = gaze.toSide = 0;
    if (angle === null || (calm && shown?.glance && !asked)) return;
    const side = sideOf(angle);
    // No more than what is needed to see them
    const room = seen() * (places.tall ? 1.05 : 0.78);
    if (Math.abs(side) > room) gaze.toSide = side - Math.sign(side) * room;
  }
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  function moveCamera() {
    const { at, look: to, fov } = places.camera;
    eye.set(at.x, at.y, at.z);
    const far = (1 - arrival.k) ** 3;
    camera.position.set(at.x + lean.x * 0.34 + far * 2.6, at.y - lean.y * 0.16 + far * 1.5 - close * 0.16, at.z + far * 1.2 - close * 0.3);
    // The head turns around the player's own place, and moves a little away from what is looked at
    const [dx, dz] = [to.x + lean.x * 0.1 - at.x, to.z - at.z];
    const [s, c] = [Math.sin(gaze.side), Math.cos(gaze.side)];
    camera.position.x -= s * 0.5;
    look.set(at.x + dx * c - dz * s, to.y + far * 0.6 + Math.tan(gaze.up) * Math.abs(dz) * 1.4, at.z + dx * s + dz * c);
    camera.lookAt(look);
    camera.fov = fov * (1 - close * 0.035) + far * 7;
    camera.setViewOffset(view.w, view.h, 0, lift, view.w, view.h);
    camera.updateMatrixWorld();
  }
  const pointed = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || calm) return;
    lean.toX = (e.clientX / window.innerWidth) * 2 - 1;
    lean.toY = (e.clientY / window.innerHeight) * 2 - 1;
  };
  area.addEventListener('pointermove', pointed);

  // ---------- Looking around ----------
  let grip: { id: number; x: number; y: number; at: number } | null = null;
  let moved = 0;
  function clampSide(v: number) {
    const most = Math.max(TURN.side, ...(shown?.others ?? []).map(({ angle }) => Math.abs(sideOf(angle)) - seen() * 0.3));
    return Math.min(most, Math.max(-most, v));
  }
  const clampUp = (v: number) => Math.min(TURN.up, Math.max(-TURN.down, v));
  function grab(e: PointerEvent) {
    if (e.target !== canvas || grip || e.button > 0) return;
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp };
    canvas.setPointerCapture(e.pointerId);
    gaze.held = true;
    gaze.speed = 0;
    moved = 0;
  }
  function drag(e: PointerEvent) {
    if (!grip || e.pointerId !== grip.id) return;
    // The picture stays under the finger
    const unit = (2 * seen()) / view.w;
    const dx = (grip.x - e.clientX) * unit;
    gaze.toSide = gaze.side = clampSide(gaze.side + dx);
    gaze.toUp = gaze.up = clampUp(gaze.up + (e.clientY - grip.y) * unit);
    const ms = Math.max(1, e.timeStamp - grip.at);
    gaze.speed = gaze.speed * 0.6 + (dx / ms) * 400;
    grip = { id: grip.id, x: e.clientX, y: e.clientY, at: e.timeStamp };
    turned = true;
    moved += Math.abs(dx);
    if (Math.abs(gaze.side) > 0.05) area.classList.add('has-looked');
  }
  function release(e: PointerEvent) {
    if (!grip || e.pointerId !== grip.id) return;
    // The head goes on for a moment, if the finger was still moving
    const flick = !calm && e.timeStamp - grip.at < 60 ? gaze.speed * 0.35 : 0;
    grip = null;
    gaze.held = false;
    gaze.toSide = clampSide(gaze.side + flick);
    gaze.freeAt = performance.now() + PEACE_MS;
    // A tap without moving looks at the middle of the table again
    if (moved < 0.01) gaze.toSide = gaze.toUp = 0;
  }
  function byKey(e: KeyboardEvent) {
    const step = { ArrowLeft: -0.22, ArrowRight: 0.22 }[e.key];
    if (!step || (e.target instanceof Element && e.target.closest('input, textarea, select, [role=dialog]'))) return;
    gaze.toSide = clampSide(gaze.toSide + step);
    gaze.freeAt = performance.now() + PEACE_MS;
  }
  let turned = false;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', grab);
  canvas.addEventListener('pointermove', drag);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  document.addEventListener('keydown', byKey);

  // ---------- The texts of the page follow their places on the table ----------
  const point = new THREE.Vector3();
  interface Text { element: HTMLElement; at: Spot; half: number; high: number; tag: boolean }
  let texts: Text[] = [];
  function findTexts() {
    texts = [];
    for (const element of labels.querySelectorAll<HTMLElement>('[data-at]')) {
      const name = element.dataset.at!;
      let at: Spot | undefined = shown?.labels[name];
      if (at && 'head' in at) at = { ...at, y: people.nameHeight(Number(name.replace('seat', ''))) ?? at.y };
      if (at) texts.push({ element, at, half: element.offsetWidth / 2, high: element.offsetHeight, tag: 'seat' in element.dataset });
    }
    putTexts();
  }
  // The name of a player who is not in the picture waits at the edge on their side
  function putTexts() {
    const atSide: Record<string, { text: Text; x: number; y: number }[]> = { left: [], right: [] };
    const taken: { x: number; y: number; half: number; high: number }[] = [];
    for (const text of texts) {
      const { element, at, half, tag } = text;
      point.set(at.x, at.y, at.z).applyMatrix4(camera.matrixWorldInverse);
      const behind = point.z > -0.5;
      const side = point.x < 0 ? 'left' : 'right';
      if (behind) point.z = -0.5;
      point.applyMatrix4(camera.projectionMatrix);
      const px = ((point.x + 1) / 2) * view.w;
      const y = ((1 - point.y) / 2) * view.h;
      const out = behind || px < -half * 0.2 || px > view.w + half * 0.2;
      const x = Math.min(view.w - half - margin, Math.max(half + margin, px));
      // Only the names stay in sight. The rest is seen by looking there.
      element.style.visibility = !tag && Math.abs(px - x) > half ? 'hidden' : '';
      if (tag) {
        if (element.dataset.side !== (out ? side : undefined)) {
          if (out) element.dataset.side = side;
          else delete element.dataset.side;
        }
        if (out) { atSide[side]!.push({ text, x, y }); continue; }
        taken.push({ x, y, half, high: text.high });
      }
      place2d(element, x, y);
    }
    // They wait below the shared cards, and higher when the player looks away from those
    const { position } = camera;
    const ahead = position.z - places.board.z - (places.card * CARD_RATIO) / 2;
    point.set(position.x + Math.sin(gaze.side) * ahead, 0, position.z - Math.cos(gaze.side) * ahead).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    const below = ((1 - point.y) / 2) * view.h - view.h * 0.2 * Math.min(1, Math.max(0, Math.abs(gaze.side) - 0.3) / 0.25) - view.h * (shown?.namesUp ?? 0);
    for (const list of Object.values(atSide)) {
      const room = list.reduce((sum, { text }) => sum + text.high + TAG_GAP_PX, 0);
      const start = Math.min(below, (shown?.free ?? view.h) - room - TAG_GAP_PX);
      // On a small phone an open hint may leave no room below the shared cards. Those are more important than the names.
      const noRoom = below - start > view.h * 0.05 + 8;
      for (const { text, x } of list.sort((a, b) => a.y - b.y)) {
        // Below the names that are already there
        let top = start + text.high / 2 + TAG_GAP_PX;
        for (const other of taken.sort((a, b) => a.y - b.y)) {
          const apart = (text.high + other.high) / 2 + TAG_GAP_PX;
          if (Math.abs(other.x - x) < other.half + text.half && Math.abs(other.y - top) < apart) top = other.y + apart;
        }
        taken.push({ x, y: top, half: text.half, high: text.high });
        text.element.style.visibility = noRoom ? 'hidden' : '';
        place2d(text.element, x, top);
      }
    }
  }
  const place2d = (element: HTMLElement, x: number, y: number) => {
    element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
    // The page keeps a new text hidden until it has a place
    element.dataset.placed = '';
  };

  function tell(atOnce: boolean) {
    if (!build) return;
    const now = performance.now();
    shown = build(places, view);
    deck.setHome(shown.from, shown.to);
    people.show(shown.others, places.table, eye, shown.turn?.angle ?? shown.others.find(({ state }) => state === 'won')?.angle ?? null);
    deck.show(shown.cards, now, atOnce, shown.quiet);
    chips.show(shown.stacks, now, atOnce);
    chips.setMarkers(shown.markers, atOnce);
    place.setNews(shown.news);
    place.setStill(shown.still);
    place.setTurn(shown.turn);
    if (shown.party) place.cheer();
    lookAtSeat(shown.gaze);
    anew = 3;
    findTexts();
  }

  let last = performance.now();
  let request = 0;
  let anew = 3;
  // The frames since the latest picture
  let round = { frames: 0, ms: 0, count: 0 };
  function frame(at: number) {
    request = requestAnimationFrame(frame);
    // The time of the first picture can be before the moment when the table was set going
    const gap = Math.max(0, at - last);
    last = at;
    round = { frames: round.frames + 1, ms: round.ms + gap, count: round.count + 1 };
    const draws = !sharpness.plain || round.frames >= PLAIN_FRAMES;
    const pace = round.ms / round.count;
    if (draws) round = { frames: 0, ms: 0, count: 0 };
    if (draws && sharpness.keepUp(pace)) {
      lighten();
      resize();
    }
    const dt = Math.min(0.05, gap / 1000);
    const goal = shown?.close ?? 0;
    const higher = shown?.lift ?? 0;
    const away = Math.abs(higher - lift) > 0.2 || Math.abs(gaze.toSide - gaze.side) + Math.abs(gaze.toUp - gaze.up) > 0.0008;
    if (away || turned || arrival.k < 1 || Math.abs(goal - close) > 0.002 || Math.abs(lean.x - lean.toX) + Math.abs(lean.y - lean.toY) > 0.002) {
      const k = 1 - Math.exp(-4 * dt);
      turned = false;
      if (!gaze.held) {
        gaze.side = calm ? gaze.toSide : toward(gaze.side, gaze.toSide, 3.4, dt);
        gaze.up = calm ? gaze.toUp : toward(gaze.up, gaze.toUp, 3.4, dt);
      }
      arrival.k = Math.min(1, arrival.k + dt / 2.4);
      close += (goal - close) * (1 - Math.exp(-2.2 * dt));
      lift += (higher - lift) * k;
      lean.x += (lean.toX - lean.x) * k;
      lean.y += (lean.toY - lean.y) * k;
      moveCamera();
      putTexts();
    }
    place.update(at / 1000, dt);
    people.update(at / 1000, dt);
    chips.update(at, dt);
    deck.update(at, dt, place.ground);
    // The shadows are drawn again only when something on the table has moved
    renderer.shadowMap.needsUpdate ||= anew > 0 || deck.moving || chips.moving || people.moving || !!place.moving;
    if (!draws) return;
    if (anew > 0) anew -= 1;
    picture.render(at / 1000);
  }
  function resize() {
    view.w = Math.max(1, area.clientWidth);
    view.h = Math.max(1, area.clientHeight);
    margin = Math.max(EDGE_PX, (parseFloat(getComputedStyle(labels).paddingLeft) || 0) - CAMERA_FREE_PX);
    renderer.setPixelRatio(sharpness.ratio);
    renderer.setSize(view.w, view.h, false);
    // The canvas is now empty, so the next frame draws
    round.frames = PLAIN_FRAMES;
    picture.resize(view.w, view.h, sharpness.ratio);
    camera.aspect = view.w / view.h;
    const next = placesFor(view.w, view.h);
    const turned = next.tall !== places.tall;
    places = next;
    if (turned) { place.dispose(); place = makePlace(scene, renderer, places, calm); }
    place.resize?.(view.h * sharpness.ratio);
    moveCamera();
    deck.resize(view.w, view.h);
    tell(true);
  }
  // The heavy work of the first picture is done while the players are still in the lobby: the programs of the graphics card are
  // made without stopping the page, and then one picture is drawn that nobody sees
  let started = false;
  let running = false;
  let ended = false;
  async function prepare() {
    const [card, sitter] = [deck.trial(), people.trial()];
    try { await picture.prepare(); } catch { /* the first picture makes them */ }
    // The shadows have programs of their own
    renderer.shadowMap.needsUpdate = true;
    if (!started && !ended) picture.render(0);
    card();
    sitter();
  }
  const observer = new ResizeObserver(() => {
    resize();
    // A game that is paused draws nothing by itself, and the canvas is now empty
    if (started && !running) picture.render(performance.now() / 1000);
  });
  observer.observe(area);
  resize();
  void prepare();

  return {
    // What the table shows now. It is asked again when the size of the window changes.
    show(next: Build, atOnce = false) { build = next; tell(atOnce); },
    setTurn(turn: Turn | null) { place.setTurn(turn); },
    // Straight to the chair, without the first look around
    sitDown() { arrival.k = 1; lift = shown?.lift ?? 0; gaze.side = gaze.toSide; moveCamera(); putTexts(); },
    // Turns the head towards a seat, for example when the name at the edge is tapped
    lookTo(angle: number | null) { gaze.freeAt = 0; lookAtSeat(angle, true); gaze.freeAt = performance.now() + PEACE_MS; },
    setActive(active: boolean) {
      running = active;
      cancelAnimationFrame(request);
      if (!active) return;
      started = true;
      last = performance.now();
      request = requestAnimationFrame(frame);
    },
    dispose() {
      ended = true;
      cancelAnimationFrame(request);
      observer.disconnect();
      area.removeEventListener('pointermove', pointed);
      document.removeEventListener('keydown', byKey);
      deck.dispose();
      people.dispose();
      place.dispose();
      picture.dispose();
      closePicture(renderer, scene);
      forgetHaze();
    },
  };
}
export type Stage = ReturnType<typeof createStage>;
