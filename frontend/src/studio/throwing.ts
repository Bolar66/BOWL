import * as THREE from 'three';
import type { Throwable } from '../../../shared/trivia';
import type { Contestant } from './contestants';
import type { Frame } from './cue';
import type { Host } from './host';
import { drawing, LIME, mat, mesh, pick, random } from './parts';
import { studioFx } from './sound';

// Tomatoes, roses and confetti that the players throw at each other and at the host

const FLIGHT_S = 0.72;
const STAYS_S = 4.5;
const FADE_S = 0.8;
const MOST = 14;
const PAPER = 26;
const PAPERS = ['#D4FF3A', '#F3F5EA', '#FFD977', '#6BB8FF', '#FF8A5C', '#FF7BB0'];

// Who is hit: another player, the host, or the player who is looking (null)
export type Target = Contestant | 'host' | null;

interface Flying { object: THREE.Object3D; what: Throwable; from: THREE.Vector3; target: Target; age: number; spin: THREE.Vector3 }
interface Mark { object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number; slides: number; size: number }
interface Paper { object: THREE.Mesh; speed: THREE.Vector3; age: number }

function tomato() {
  const group = new THREE.Group();
  mesh(new THREE.SphereGeometry(0.17, 20, 14), mat('#E8402F', 0.25), group).scale.y = 0.86;
  for (let i = 0; i < 5; i++) {
    const leaf = mesh(new THREE.ConeGeometry(0.035, 0.13, 4), mat('#4E8A32', 0.7), group, [Math.sin(i * 1.257) * 0.055, 0.145, Math.cos(i * 1.257) * 0.055]);
    leaf.rotation.set(Math.cos(i * 1.257) * 1.25, 0, -Math.sin(i * 1.257) * 1.25);
  }
  return group;
}

function rose() {
  const group = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.62, 6), mat('#3E7A34', 0.7), group);
  for (const [y, side] of [[-0.05, 1], [0.08, -1]] as const) {
    const leaf = mesh(new THREE.SphereGeometry(0.07, 10, 6), mat('#4E8A32', 0.7), group, [side * 0.07, y, 0]);
    leaf.scale.set(1, 0.18, 0.5);
    leaf.rotation.z = side * 0.5;
  }
  for (const [size, y, color] of [[0.13, 0.36, '#C81E45'], [0.1, 0.4, '#E03358'], [0.062, 0.435, '#F2597A']] as const) {
    const petals = mesh(new THREE.SphereGeometry(size, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(color, 0.6, { side: THREE.DoubleSide, flatShading: true }), group, [0, y, 0]);
    petals.rotation.x = Math.PI;
    petals.position.y = y - size * 0.1;
  }
  return group;
}

function popper() {
  const group = new THREE.Group();
  const cone = mesh(new THREE.ConeGeometry(0.13, 0.34, 18, 1, true), mat(LIME, 0.5, { side: THREE.DoubleSide }), group);
  cone.rotation.x = Math.PI;
  for (let i = 0; i < 6; i++) mesh(new THREE.SphereGeometry(0.035, 8, 6), mat(pick(PAPERS), 0.6), group, [random(-0.07, 0.07), 0.18, random(-0.07, 0.07)]);
  return group;
}
const MAKE: Record<Throwable, () => THREE.Object3D> = { tomato, rose, confetti: popper };

// A stain with drops around it, different every time
function stain() {
  const picture = drawing(160, 160, (g, w) => {
    g.fillStyle = '#E0382A';
    // A round middle with arms that end in a drop, and a few drops farther away
    const blob = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    blob(w / 2, w / 2, w * 0.27);
    g.strokeStyle = '#E0382A';
    g.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + random(-0.18, 0.18);
      const r = w * random(0.27, 0.42);
      const end = w * random(0.025, 0.055);
      const [x, y] = [w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r];
      g.lineWidth = end * 1.7;
      g.beginPath();
      g.moveTo(w / 2, w / 2);
      g.lineTo(x, y);
      g.stroke();
      blob(x, y, end * 1.25);
      if (i % 4 === 0) blob(w / 2 + Math.cos(a + 0.3) * w * 0.43, w / 2 + Math.sin(a + 0.3) * w * 0.43, w * 0.02);
    }
    g.fillStyle = '#F4705E';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(w / 2 + random(-28, 28), w / 2 + random(-28, 28), 5, 3, random(0, 3), 0, 7); g.fill(); }
  });
  picture.redraw();
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: picture.texture, transparent: true, depthWrite: false }));
}

function throwAway(object: THREE.Object3D) {
  object.removeFromParent();
  object.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    (o.material as THREE.MeshBasicMaterial).map?.dispose();
    (o.material as THREE.Material).dispose();
  });
}

export function createThrowing(scene: THREE.Scene, camera: THREE.Camera, host: Host, ownHand: () => THREE.Vector3) {
  const flying: Flying[] = [];
  const marks: Mark[] = [];
  const papers: Paper[] = [];
  // Roses that stay for a while
  const kept: { object: THREE.Object3D; age: number }[] = [];
  const at = new THREE.Vector3();
  const ahead = new THREE.Vector3();

  // The place that is hit, which moves with the one who is standing there
  function placeOf(target: Target) {
    if (target === 'host') return host.bowl.localToWorld(at.set(0, 0.72, 1.02));
    if (target) return target.head.localToWorld(at.set(0, 0, 0.36));
    return at.copy(ownHand()).add(ahead.set(0, 0.35, -0.6));
  }

  function mark(target: Target) {
    const object = stain();
    if (target === 'host') {
      object.position.set(random(-0.3, 0.3), random(0.62, 0.86), 1.1);
      host.bowl.add(object);
    } else if (target) {
      object.position.set(random(-0.06, 0.06), random(0, 0.08), 0.4);
      target.head.add(object);
    } else {
      // On the glass in front of the player
      object.material.depthTest = false;
      object.renderOrder = 9;
      scene.add(object);
    }
    marks.push({ object, age: 0, slides: random(0.05, 0.09), size: target === 'host' ? 0.62 : target ? 0.5 : 0.36 });
  }

  function burst(from: THREE.Vector3) {
    for (let i = 0; i < PAPER; i++) {
      const object = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.13), new THREE.MeshBasicMaterial({ color: pick(PAPERS), side: THREE.DoubleSide }));
      object.position.copy(from);
      scene.add(object);
      papers.push({ object, speed: new THREE.Vector3(random(-2, 2), random(1.4, 4.4), random(-0.6, 1.8)), age: random(0, 0.5) });
    }
  }

  function hit({ what, target, object }: Flying) {
    const place = placeOf(target).clone();
    if (what === 'tomato') {
      studioFx.splat();
      mark(target);
      if (target === 'host') { host.feel('sad', 1800); host.squeeze(-2.4); } else if (target) { target.actor.flash('sad', 1.6); target.pawn.rotation.x = -0.55; target.spin = random(-0.5, 0.5); }
    } else {
      studioFx.pop();
      if (what === 'confetti') burst(place);
      if (target === 'host') host.feel(what === 'rose' ? 'joy' : 'wow', 1700);
      else if (target) target.joy = performance.now() + (what === 'rose' ? 900 : 1600);
    }
    if (what === 'rose' && target) {
      // It stays standing beside the face
      const home = target === 'host' ? host.bowl : target.head;
      object.position.set(target === 'host' ? 0.86 : 0.42, target === 'host' ? 1.2 : 0.02, target === 'host' ? 0.3 : 0.1);
      object.rotation.set(0.1, 0, -0.45);
      home.add(object);
      kept.push({ object, age: 0 });
    } else throwAway(object);
  }

  return {
    fling(from: THREE.Vector3, target: Target, what: Throwable) {
      if (flying.length + marks.length + kept.length >= MOST) return;
      const object = MAKE[what]();
      object.position.copy(from);
      scene.add(object);
      flying.push({ object, what, from: from.clone(), target, age: 0, spin: new THREE.Vector3(random(5, 9), random(-3, 3), random(-6, 6)) });
      studioFx.fling();
    },
    update({ dt }: Frame) {
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i]!;
        f.age += dt;
        const k = Math.min(1, f.age / FLIGHT_S);
        const to = placeOf(f.target);
        f.object.position.lerpVectors(f.from, to, k);
        f.object.position.y += Math.sin(k * Math.PI) * (0.7 + f.from.distanceTo(to) * 0.1);
        f.object.rotation.set(f.spin.x * f.age, f.spin.y * f.age, f.spin.z * f.age);
        if (k === 1) { flying.splice(i, 1); hit(f); }
      }
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i]!;
        m.age += dt;
        // It is flat at once, and then runs down slowly
        const grown = Math.min(1, m.age / 0.09);
        m.object.scale.set(m.size * grown, m.size * grown * (1 + m.age * 0.07), 1);
        m.object.material.opacity = Math.min(1, (STAYS_S - m.age) / FADE_S);
        if (m.object.parent === scene) {
          camera.getWorldDirection(ahead);
          m.object.position.copy(camera.position).addScaledVector(ahead, 1.3);
          m.object.quaternion.copy(camera.quaternion);
          m.object.translateY(0.12 - m.age * 0.05);
        } else m.object.position.y -= m.slides * dt;
        if (m.age > STAYS_S) { marks.splice(i, 1); throwAway(m.object); }
      }
      for (let i = kept.length - 1; i >= 0; i--) {
        const r = kept[i]!;
        r.age += dt;
        r.object.scale.setScalar(Math.max(0.001, Math.min(1, (STAYS_S + 2 - r.age) / 0.4)));
        if (r.age > STAYS_S + 2) { kept.splice(i, 1); throwAway(r.object); }
      }
      for (let i = papers.length - 1; i >= 0; i--) {
        const p = papers[i]!;
        p.age += dt;
        p.speed.y = Math.max(-1.3, p.speed.y - 8 * dt);
        p.speed.x *= 1 - 1.4 * dt;
        p.object.position.addScaledVector(p.speed, dt);
        p.object.rotation.set(p.age * 6 + i, p.age * 4, i);
        if (p.age > 2.4 || p.object.position.y < 0) { papers.splice(i, 1); throwAway(p.object); }
      }
    },
  };
}
