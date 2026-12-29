import * as THREE from 'three';
import type { AvatarData } from '../components/Avatar';
import { colorOf } from '../constants/players';
import { PAWN } from '../studio/contestants';
import { BONE, drawing, mesh, roundPatch, toward } from '../studio/parts';
import { drawFace, loadFaces } from '../studio/screen';
import { atEdge, RAIL, type Oval } from './places';
import { glaze, gold, leather } from './surfaces';

// The other players: porcelain game pieces with golden rings, each with their own face, in leather chairs behind the edge of
// the table

const HEAD = 0.37;
const SCALE = 0.66;

export interface Seated {
  who: AvatarData;
  // Degrees from the far end of the table
  angle: number;
  // out: has given up this hand; away: the connection is lost; won: jumps
  state: 'in' | 'out' | 'away' | 'won';
  acting: boolean;
  // In the shade, so that the one whose turn it is stands out
  aside?: boolean;
}

interface Pawn {
  body: THREE.Group;
  chair: THREE.Group;
  head: THREE.Mesh;
  skins: THREE.MeshPhysicalMaterial[];
  front: THREE.MeshBasicMaterial;
  color: THREE.Color;
  seat: Seated;
  lean: number;
  light: number;
  phase: number;
}

// The back of a chair: a round shield that bends around the player, with a golden cord along its edge
function chairShapes() {
  const outline = new THREE.Shape();
  outline.moveTo(-0.5, -0.9);
  outline.bezierCurveTo(-0.62, 0.1, -0.6, 0.66, 0, 0.72);
  outline.bezierCurveTo(0.6, 0.66, 0.62, 0.1, 0.5, -0.9);
  const bend = (x: number) => 0.42 * x * x;
  const pad = new THREE.ExtrudeGeometry(outline, { depth: 0.06, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 5, curveSegments: 28 });
  const { position } = pad.attributes;
  for (let i = 0; i < position!.count; i++) position!.setZ(i, position!.getZ(i) + bend(position!.getX(i)));
  pad.computeVertexNormals();
  const points = outline.getSpacedPoints(48).filter(p => p.y > -0.88);
  const cord = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p.x * 1.02, p.y * 1.02, bend(p.x) + 0.1))), 80, 0.016, 8);
  return { pad, cord };
}

// A kitchen chair: two posts, a wide top rail and thin spindles
function woodenBack() {
  const parts: THREE.BufferGeometry[] = [];
  const bend = (x: number) => 0.3 * x * x;
  const rail = new THREE.Shape();
  rail.moveTo(-0.5, 0.34);
  rail.quadraticCurveTo(0, 0.42, 0.5, 0.34);
  rail.quadraticCurveTo(0.58, 0.46, 0.5, 0.58);
  rail.quadraticCurveTo(0, 0.74, -0.5, 0.58);
  rail.quadraticCurveTo(-0.58, 0.46, -0.5, 0.34);
  const top = new THREE.ExtrudeGeometry(rail, { depth: 0.035, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 20 });
  const { position } = top.attributes;
  for (let i = 0; i < position!.count; i++) position!.setZ(i, position!.getZ(i) + bend(position!.getX(i)));
  top.computeVertexNormals();
  parts.push(top);
  for (const [x, r] of [[-0.45, 0.034], [-0.24, 0.018], [-0.08, 0.018], [0.08, 0.018], [0.24, 0.018], [0.45, 0.034]] as const) {
    parts.push(new THREE.CylinderGeometry(r, r * 1.1, 1.34, 12).translate(x, -0.27, bend(x) + 0.018));
  }
  return parts;
}
export type Chairs = 'leather' | 'wood';

const look = ({ avatarColor, avatarEmoji, avatarImage, username }: AvatarData) => [avatarColor, avatarEmoji, avatarImage, username].join();

export function createPeople(scene: THREE.Scene, calm: boolean, chairs: Chairs) {
  const pawns = new Map<number, Pawn>();
  let moving = true;
  const shape = new THREE.LatheGeometry(PAWN, 36);
  const ball = new THREE.SphereGeometry(HEAD, 32, 22);
  const patch = roundPatch(HEAD, 0.3);
  const chair = chairs === 'leather' ? chairShapes() : null;
  const spindles = chairs === 'wood' ? woodenBack() : [];
  const oak = new THREE.MeshPhysicalMaterial({ color: '#9A5F34', roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.35, envMapIntensity: 0.7 });
  const [hide, metal] = [leather(3, 3), gold()];
  hide.color.set('#1C2138');
  hide.envMapIntensity = 2;
  // Around the face, the neck and the foot
  const rings = [
    { shape: new THREE.TorusGeometry(0.302, 0.02, 14, 56), y: 1.03, z: 0.218, flat: false },
    { shape: new THREE.TorusGeometry(0.19, 0.03, 12, 40), y: 0.745, z: 0, flat: true },
    { shape: new THREE.TorusGeometry(0.352, 0.022, 12, 48), y: 0.06, z: 0, flat: true },
  ];

  function build(seat: Seated): Pawn {
    const color = new THREE.Color(colorOf(seat.who));
    const body = new THREE.Group();
    body.scale.setScalar(SCALE);
    const skins = [glaze(null, `#${color.getHexString()}`), glaze(null, `#${color.getHexString()}`)];
    mesh(shape, skins[0]!, body);
    const head = mesh(ball, skins[1]!, body, [0, 1.03, 0]);
    const face = drawing(256, 256, g => drawFace(g, seat.who, 128, 128, 122, BONE));
    face.redraw();
    loadFaces([seat.who], () => face.redraw());
    const front = new THREE.MeshBasicMaterial({ map: face.texture, transparent: true });
    mesh(patch, front, head, [0, 0, 0], false);
    for (const { shape: round, y, z, flat } of rings) {
      const band = flat ? mesh(round, metal, body, [0, y, z]) : mesh(round, metal, head, [0, 0, z]);
      if (flat) band.rotation.x = Math.PI / 2;
    }
    const seatBack = new THREE.Group();
    if (chair) {
      mesh(chair.pad, hide, seatBack);
      mesh(chair.cord, metal, seatBack, [0, 0, 0], false);
    }
    for (const part of spindles) mesh(part, oak, seatBack);
    scene.add(body, seatBack);
    return { body, chair: seatBack, head, skins, front, color, seat, lean: 0, light: 1, phase: Math.random() * 6 };
  }
  function remove(id: number, { body, chair: back, skins, front }: Pawn) {
    scene.remove(body, back);
    for (const skin of skins) skin.dispose();
    front.map?.dispose();
    front.dispose();
    pawns.delete(id);
  }

  return {
    show(seats: readonly Seated[], table: Oval, eye: THREE.Vector3) {
      const here = new Set(seats.map(s => s.who.userId));
      for (const [id, pawn] of pawns) if (!here.has(id)) remove(id, pawn);
      for (const seat of seats) {
        let pawn = pawns.get(seat.who.userId);
        if (pawn && look(pawn.seat.who) !== look(seat.who)) { remove(seat.who.userId, pawn); pawn = undefined; }
        if (!pawn) pawns.set(seat.who.userId, pawn = build(seat));
        pawn.seat = seat;
        const { x, z } = atEdge(table, seat.angle, RAIL + 0.16);
        pawn.body.position.set(x, -0.12, z);
        // They turn half to the middle of the table and half to the player, and look up at the camera
        pawn.body.rotation.y = Math.atan2(eye.x - x, eye.z - z) * 0.55 + Math.atan2(table.x - x, table.z - z) * 0.45;
        pawn.head.rotation.x = -0.34;
        const behind = atEdge(table, seat.angle, RAIL + 0.52);
        pawn.chair.position.set(behind.x, -0.1, behind.z);
        pawn.chair.rotation.y = Math.atan2(table.x - behind.x, table.z - behind.z);
      }
    },
    get moving() { return moving; },
    update(t: number, dt: number) {
      moving = false;
      for (const pawn of pawns.values()) {
        const { state, acting } = pawn.seat;
        const goal = state === 'out' || state === 'away' ? -0.2 : acting ? 0.16 : 0;
        if (Math.abs(goal - pawn.lean) > 0.004 || state === 'won') moving = true;
        pawn.lean = toward(pawn.lean, goal, 6, dt);
        pawn.light = toward(pawn.light, state === 'out' ? 0.42 : state === 'away' ? 0.2 : pawn.seat.aside ? 0.45 : 1, 6, dt);
        pawn.body.rotation.x = pawn.lean;
        const hop = state === 'won' && !calm ? Math.abs(Math.sin(t * 6 + pawn.phase)) * 0.16 : 0;
        pawn.body.position.y = -0.12 + hop + (calm ? 0 : Math.sin(t * 1.4 + pawn.phase) * 0.008);
        for (const skin of pawn.skins) skin.color.copy(pawn.color).multiplyScalar(pawn.light);
        pawn.front.color.setScalar(0.25 + pawn.light * 0.75);
      }
    },
  };
}
export type People = ReturnType<typeof createPeople>;
