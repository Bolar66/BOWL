import * as THREE from 'three';
import { TOPICS, type Topic } from '../../../shared/trivia';
import { createCue } from '../../src/studio/cue';
import type { Person, ScreenState } from '../../src/studio/screen';
import type { Studio } from '../../src/studio/studio';

// The studio without its pictures: the show tells it what to do, and the test sees what was told

const FIELDS = { group: () => ({ position: new THREE.Vector3(), visible: false }), tag: () => ({ visible: false }) };

export function fakeStudio() {
  const cue = createCue();
  // What has been on the big screen, and what the boards were told
  const screens: ScreenState[] = [];
  const crowned: (Person | null)[] = [];
  const up = new Set<Topic>();
  const thrown: { target: unknown; what: string }[] = [];
  const topics = Object.fromEntries(TOPICS.map(topic => [topic, { topic, look: false, pot: 0, ...{ group: FIELDS.group(), tag: FIELDS.tag() }, setPot(pot: number) { this.pot = pot; } }]));
  let contestants: { who: Person }[] = [];
  const show = (state: ScreenState) => { screens.push(state); };
  const studio = {
    cue, wide: true, calm: true, onGrab: null as ((x: number, y: number) => void) | null,
    freshBubble() {}, prepare: () => Promise.resolve(), setCovered() {}, placeBoards() {}, ownHand: () => new THREE.Vector3(), throwing: { fling: (_from: THREE.Vector3, target: unknown, what: string) => { thrown.push({ target, what }); } },
    toPage: (p: THREE.Vector3) => ({ x: p.x, y: p.y }),
    host: { hide() {}, enter() {}, feel() {}, squeeze() {} },
    set: { screen: { set: show, wipe: show, redraw() {} }, own: { setLamp() {} }, confetti: { fire() {} } },
    boards: { reset() {}, redraw() {}, setInfo() {}, setLeader: (who: Person | null) => { crowned.push(who); }, update: () => Promise.resolve() },
    balls: {
      topics,
      isUp: (topic: Topic) => up.has(topic),
      rise: (ball: { topic?: Topic }) => { if (ball.topic) up.add(ball.topic); },
      toBowl: (ball: { topic?: Topic }) => { if (ball.topic) up.delete(ball.topic); },
      putAway: () => up.clear(),
      makeTokens: (people: readonly Person[]) => people.map(who => ({ who, group: FIELDS.group() })),
      fly() {}, emptyBowl() {}, fillBowl() {}, showHeap() {}, countOne() {}, toss: () => Promise.resolve(), throwLoot: () => Promise.resolve(),
    },
    cast: {
      list: () => contestants,
      find: (userId: number | null) => contestants.find(c => c.who.userId === userId),
      seat: (people: readonly Person[]) => { contestants = people.map(who => ({ who, group: FIELDS.group(), plate: { redraw() {} }, joy: 0, lean: 0, spin: 0, rise: 1, up: 1 })); },
      crownTo() {}, rest() {}, hop() {}, lock() {}, throwFrom: () => new THREE.Vector3(), handOf: () => new THREE.Vector3(),
    },
  };
  return { studio: studio as unknown as Studio, cue, screens, crowned, up, topics, thrown, titles: () => screens.map(s => s.title).filter(t => t !== undefined) };
}
