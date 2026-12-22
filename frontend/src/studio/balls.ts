import * as THREE from 'three';
import { TOPICS, type Topic } from '../../../shared/trivia';
import { HOT_POT, TOPIC_INFO } from '../constants/trivia';
import type { Frame } from './cue';
import { blob, BONE, china, drawing, font, INK, LIME, mat, mesh, random } from './parts';
import { HOST_PLACE, IN_BOWL, type Host } from './host';
import { colorOfPerson, drawFace, type Person } from './screen';

// Everything that flies in the studio: the topics that the host juggles, the balls of the opening contest, the chips
// that the players throw, and the pot on its way to the winner

type State = 'bowl' | 'juggle' | 'fly';

export interface Ball {
  group: THREE.Group;
  state: State;
  // The size among the others, and whether the player who chooses is looking at it
  grow: number;
  look: boolean;
  // Where it flies, how fast and to what size
  to: THREE.Vector3;
  rate: number;
  size: number;
}

export interface TopicBall extends Ball { topic: Topic; tag: THREE.Sprite; setPot: (pot: number) => void }

interface Flight { from: THREE.Vector3; to: THREE.Vector3; time: number; spin: boolean; near: boolean; done: () => void }

const HIDDEN = -9;
const COIN_SECONDS = 0.75;
// The balls of the opening contest fly to the screen when they are counted
const ON_SCREEN = new THREE.Vector3(0, 5, -5.1);
const HEAP_COLORS = ['#6BB8FF', '#FF8A5C', LIME, '#C79BFF', '#FFC94D', '#7ADB8F'];
const HEAP_SIZE = 28;
const HEAP_RADIUS = 0.15;

export function createBalls(scene: THREE.Scene, host: Host) {
  const sprite = (map: THREE.Texture) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, fog: false }));
    s.renderOrder = 2;
    return s;
  };
  const newBall = (group: THREE.Group): Ball => {
    group.visible = false;
    scene.add(group);
    return { group, state: 'bowl', grow: 1, look: false, to: new THREE.Vector3(), rate: 6, size: 1 };
  };

  function topicBall(topic: Topic): TopicBall {
    const group = new THREE.Group();
    const shell = china('#E9ECDD');
    mesh(new THREE.SphereGeometry(0.36, 32, 24), shell, group);
    const art = drawing(256, 256, g => {
      g.save();
      g.translate(32, 32);
      g.scale(8, 8);
      g.strokeStyle = INK;
      g.lineWidth = 1.9;
      g.lineJoin = g.lineCap = 'round';
      g.stroke(new Path2D(TOPIC_INFO[topic].path));
      g.restore();
    });
    art.redraw();
    const icon = sprite(art.texture);
    icon.scale.setScalar(0.46);
    group.add(icon);
    // The pot hangs below the ball. A big pot makes the ball bigger and greener.
    const label = drawing(512, 160, (g, _w, _h, pot: number) => {
      g.font = font(104);
      const w = g.measureText(String(pot)).width + 64;
      const hot = pot >= HOT_POT;
      blob(g, 256 - w / 2, 14, w, 132, 40, hot ? LIME : 'rgba(11,13,9,.88)');
      g.fillStyle = hot ? INK : BONE;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(pot), 256, 84);
    });
    label.redraw(0);
    const tag = sprite(label.texture);
    tag.scale.set(1.08, 0.3375, 1);
    tag.position.y = -0.43;
    group.add(tag);
    const ball: TopicBall = {
      ...newBall(group), topic, tag,
      setPot(pot) {
        label.redraw(pot);
        ball.grow = 0.74 + (Math.min(pot, 200) / 200) * 0.4;
        shell.color.set('#E9ECDD').lerp(new THREE.Color(LIME), Math.max(0, Math.min(1, (pot - 50) / 90)));
      },
    };
    return ball;
  }
  const topics = Object.fromEntries(TOPICS.map(t => [t, topicBall(t)])) as Record<Topic, TopicBall>;
  const allTopics = Object.values(topics);

  // A ball with the face of each player, for the draw
  let tokens: (Ball & { who: Person })[] = [];

  // ---------- Things that are thrown ----------
  const pieces = (count: number, geometry: THREE.BufferGeometry) => Array.from({ length: count }, () => {
    const object = mesh(geometry, china(LIME), scene, [0, HIDDEN, 0]);
    object.visible = false;
    return { object, flight: null as Flight | null };
  });
  const loot = pieces(6, new THREE.SphereGeometry(0.17, 20, 14));
  const coins = pieces(10, new THREE.CylinderGeometry(0.3, 0.3, 0.09, 32));
  const middle = new THREE.CylinderGeometry(0.2, 0.2, 0.096, 28);
  const ink = mat(INK, 0.5);
  coins.forEach(c => mesh(middle, ink, c.object, [0, 0, 0], false));

  function launch(from: THREE.Vector3, to: THREE.Vector3, set: typeof loot, { spin = false, delay = 0, color = LIME } = {}): Promise<void> {
    const piece = set.find(p => !p.flight);
    if (!piece) return Promise.resolve();
    return new Promise(done => {
      piece.object.material.color.set(color);
      piece.object.position.copy(from);
      piece.object.scale.setScalar(1);
      piece.object.visible = true;
      // Something thrown from the player's own hand starts small, because it is right in front of the eyes
      piece.flight = { from: from.clone(), to, time: -delay / COIN_SECONDS, spin, near: from.z > 2, done };
    });
  }

  // ---------- The heap to count ----------
  const heapMaterials = HEAP_COLORS.map(c => china(c));
  const heapShape = new THREE.SphereGeometry(HEAP_RADIUS, 20, 14);
  const heap = Array.from({ length: HEAP_SIZE }, (_, i) => {
    const object = mesh(heapShape, heapMaterials[i % HEAP_COLORS.length]!, host.bowl);
    object.visible = false;
    return { object, at: new THREE.Vector3(), fly: -1 };
  });
  const apart = new THREE.Vector3();

  // The balls fall into the bowl and push each other until they rest
  function settle(balls: THREE.Vector3[]) {
    const inner = (y: number) => (y < 0.55 ? 0.4 + ((y - 0.32) / 0.23) * 0.4 : 0.8 + ((y - 0.55) / 0.55) * 0.16) - HEAP_RADIUS;
    for (let round = 0; round < 300; round++) {
      balls.forEach(a => { a.y -= 0.012; });
      for (let i = 0; i < balls.length; i++) {
        for (let j = i + 1; j < balls.length; j++) {
          apart.subVectors(balls[i]!, balls[j]!);
          const distance = apart.length() || 0.01;
          if (distance >= 2 * HEAP_RADIUS) continue;
          apart.multiplyScalar((2 * HEAP_RADIUS - distance) / 2 / distance);
          balls[i]!.add(apart);
          balls[j]!.sub(apart);
        }
      }
      for (const a of balls) {
        a.y = Math.max(0.32 + HEAP_RADIUS, a.y);
        const r = Math.hypot(a.x, a.z);
        const most = Math.max(0.02, inner(a.y));
        if (r > most) { a.x *= most / r; a.z *= most / r; a.y += 0.008; }
      }
    }
  }

  let around = 0;
  const place = new THREE.Vector3();
  const flyers = (): Ball[] => [...allTopics, ...tokens];

  function toBowl(ball: Ball) { Object.assign(ball, { state: 'fly', rate: 7, to: IN_BOWL, size: 0.1, look: false }); }

  return {
    topics,
    // The topic rises from the bowl among the ones that the host juggles
    rise(ball: Ball, scale = 0.3) {
      ball.group.visible = true;
      ball.group.position.set(0, 2.2, HOST_PLACE.z);
      ball.group.scale.setScalar(scale);
      Object.assign(ball, { state: 'juggle', look: false });
      host.squeeze(1.6);
    },
    // Straight into the air, when a view is opened in the middle of the game
    juggleNow(list: readonly Topic[]) {
      allTopics.forEach(b => {
        const on = list.includes(b.topic);
        b.group.visible = on;
        b.tag.visible = true;
        Object.assign(b, { state: on ? 'juggle' : 'bowl', look: false });
      });
    },
    toBowl(ball: TopicBall | Ball) {
      toBowl(ball);
      if ('tag' in ball) ball.tag.visible = false;
    },
    fly(ball: Ball, to: THREE.Vector3, size: number, rate = 6) { Object.assign(ball, { state: 'fly', to, size, rate, look: false }); },
    putAway() { for (const b of flyers()) { b.group.visible = false; b.state = 'bowl'; b.look = false; } },
    isUp: (topic: Topic) => topics[topic].group.visible && topics[topic].state === 'juggle',

    makeTokens(people: readonly Person[]) {
      tokens.forEach(t => scene.remove(t.group));
      tokens = people.map(who => {
        const group = new THREE.Group();
        mesh(new THREE.SphereGeometry(0.4, 32, 24), china(colorOfPerson(who)), group);
        const art = drawing(256, 256, g => drawFace(g, who, 128, 128, 122, BONE));
        art.redraw();
        const face = sprite(art.texture);
        face.scale.setScalar(0.62);
        group.add(face);
        return { ...newBall(group), who };
      });
      return tokens;
    },

    // A chip is thrown to a pot in the open (lime), or into the bowl in secret (white)
    toss: (from: THREE.Vector3, to: THREE.Vector3, open: boolean) => launch(from, to, coins, { spin: true, color: open ? LIME : BONE }),
    // The pot flies to those who won it
    throwLoot: (from: THREE.Vector3, targets: THREE.Vector3[]) => Promise.all(targets.map((to, i) => launch(from, to, loot, { delay: i * 0.12 }))),

    fillBowl(count: number) {
      const list = heap.slice(0, count).map(h => h.at.set(random(-0.5, 0.5), random(0.6, 1.7), random(-0.5, 0.5)));
      settle(list);
      heap.forEach((h, i) => {
        h.object.visible = i < count;
        h.fly = -1;
        h.object.scale.setScalar(1);
        h.object.position.copy(h.at);
      });
      host.contents.forEach(c => { c.ball.visible = false; });
    },
    showHeap(count: number) { heap.forEach((h, i) => { h.object.visible = i < count; }); },
    countOne(i: number) { const h = heap[i]; if (h) h.fly = 0; host.squeeze(0.5); },
    emptyBowl() {
      heap.forEach(h => { h.object.visible = false; h.fly = -1; });
      host.contents.forEach(c => { c.ball.visible = true; });
    },

    juggling: () => flyers().some(b => b.state === 'juggle'),
    update({ dt, wide, low, calm, cue }: Frame) {
      const list = flyers().filter(b => b.state === 'juggle');
      around += (calm ? 0 : cue.whirl) * dt;
      const [rx, height, tall] = low ? [2.75, 3.45, 0.55] : wide ? [2.4, 4.05, 0.92] : [1.95, 4.3, 1.25];
      list.forEach((b, i) => {
        const a = around + (i / list.length) * Math.PI * 2;
        place.set(Math.cos(a) * rx, height + Math.sin(a) * tall + Math.sin(a * 2) * 0.08, -0.75);
        b.group.position.lerp(place, Math.min(1, dt * 7));
      });
      for (const b of flyers()) {
        if (b.state === 'fly') {
          b.group.position.lerp(b.to, Math.min(1, dt * b.rate));
          b.group.scale.lerp(place.setScalar(b.size), Math.min(1, dt * b.rate));
          // Back in the bowl, out of sight
          if (b.to === IN_BOWL && b.group.scale.x < 0.12) { b.group.visible = false; b.state = 'bowl'; }
        } else b.group.scale.lerp(place.setScalar(b.grow * (b.look ? 1.4 : 1) * (low ? 0.82 : 1)), Math.min(1, dt * 9));
      }
      for (const h of heap) {
        if (h.fly < 0) continue;
        h.fly += dt / 0.55;
        const k = Math.min(1, h.fly);
        h.object.position.lerpVectors(h.at, ON_SCREEN, k);
        h.object.position.y += Math.sin(Math.PI * k) * 0.8;
        h.object.scale.setScalar(1 - k * 0.4);
        if (k === 1) { h.object.visible = false; h.fly = -1; }
      }
      for (const piece of [...loot, ...coins]) {
        const { flight, object } = piece;
        if (!flight) continue;
        flight.time += dt / COIN_SECONDS;
        const k = Math.max(0, Math.min(1, flight.time));
        const eased = k * k * (3 - 2 * k);
        object.position.lerpVectors(flight.from, flight.to, eased);
        object.position.y += Math.sin(Math.PI * eased) * 1.1;
        if (flight.spin) object.rotation.set(1.2 + k * 9, k * 4, 0);
        if (flight.near) object.scale.setScalar(0.3 + 0.7 * eased);
        if (k === 1) { object.visible = false; piece.flight = null; flight.done(); }
      }
    },
  };
}

export type Balls = ReturnType<typeof createBalls>;
