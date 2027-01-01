import * as THREE from 'three';
import {
  copyOf, count, hangs, other, PHYSICS, step, stoneOf, TABLE, takeShortOnes, WEIGHTS, worthOf,
  type ShuffleboardResult, type Shot, type Stone, type TableState, type Team, type Tell, type Thrown,
} from '../../../shared/shuffleboard';
import type { AvatarData } from '../components/Avatar';
import { closePicture, pick, toward } from '../studio/parts';
import { createSharpness } from '../studio/sharpness';
import { createAim, HOW, OTHER_WAY } from './aim';
import { createCamera, type Cue } from './camera';
import { createCrowd, CROWD_LAYER } from './crowd';
import { createEffects } from './effects';
import { createFalls } from './falls';
import { createFans } from './fans';
import { createTable as createFurniture, createWeights } from './furniture';
import type { Hud, Mood, Sign } from './hud';
import { clamp, GUTTER, soft, START, type Piece } from './places';
import { foresee, type Plan } from './plan';
import { createRival, ROLL_MS } from './rival';
import { BEFORE, buzz, createSlides, inGutter, QUICK, SLOW, teamColor } from './slide';
import { sound } from './sound';
import { createTimeline } from './timeline';
import { isWorthReplay, verdictOf, WORDS, type Story } from './verdict';
import { createWatcher, type Feeling } from './watcher';

// The shuffleboard table in 3D, seen with the player's own eyes from the near end. This module owns the picture and the
// course of the game on the screen. What happened is decided by the server, and the table shows it in its own time.

export interface TableParts {
  // The whole page of the game: the picture goes behind everything else in it, and it listens to the fingers
  area: HTMLElement;
  // The numbers that fly
  labels: HTMLElement;
  // Where the small picture from above is
  above: HTMLElement;
  gauge: HTMLElement;
  demo: HTMLElement;
  // The controls at the bottom
  controls: HTMLElement;
}

export interface TablePeople {
  me: Team;
  // The name of the other player
  rival: string;
  // The other player is Otto
  solo: boolean;
  // Who plays on each side
  teams: readonly [AvatarData, AvatarData];
}

export interface TableListener {
  thrown: (index: number, shot: Shot) => void;
  // The table before this throw is on the screen
  shown: (index: number) => void;
  aimed: (x: number, y: number) => void;
  // The end of the game has been celebrated
  finished: (result: ShuffleboardResult) => void;
}

const ANSWER_MS = 14_000;
// How far back the hand of the other player goes before a push
const DRAWN = 0.8;
// A replay shows the weights that fall this many steps after the hit
const REPLAY_AFTER = 190;
// Where the confetti of the winner comes from
const BEHIND_END = -TABLE.end - 2.4;

// Throws an error if the device cannot show 3D graphics
export function createStage(parts: TableParts, hud: Hud, listener: TableListener, allowed: () => boolean) {
  const { area, labels, above: aboveFrame } = parts;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'table-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  area.prepend(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0B0D09');
  scene.fog = new THREE.Fog('#0B0D09', 34, 60);

  const cue: Cue = { live: null, drama: null, near: null, replay: null, started: false, shake: 0, kick: 0 };
  const view = createCamera(hud, cue, calm);
  const { camera } = view;
  camera.layers.enable(CROWD_LAYER);
  const fromAbove = new THREE.OrthographicCamera(-2.75, 2.75, 3.25, -3.25, 0.1, 30);
  fromAbove.position.set(0, 12, -25.65);
  fromAbove.up.set(0, 0, -1);
  fromAbove.lookAt(0, 0, -25.65);

  const timeline = createTimeline();
  createFurniture(scene, renderer);
  const weights = createWeights(scene);
  const effects = createEffects(scene);
  const watcher = createWatcher(scene);
  const crowd = createCrowd(scene);
  const rival = createRival(scene, camera);
  const fans = createFans(scene, calm);
  const falls = createFalls({
    effects,
    landed() { buzz(14); if (!calm) cue.shake = Math.max(cue.shake, 0.05); },
    atWall: () => watcher.squeeze(-1.6),
    inBowl: () => watcher.squeeze(-1.1),
  });
  const slides = createSlides({ cue, effects, hud, calm, busy: () => falls.busy });

  // ---------- The signs and the people who watch ----------
  let ids = 0;
  const say = (text: string, small?: string, look: Sign['look'] = 'plain') => hud.set({ sign: { id: ++ids, text, small, look } });
  const quiet = () => hud.set({ sign: null });
  let people: Omit<TablePeople, 'teams'> = { me: 0, rival: 'Otto', solo: true };
  const isMine = (team: Team | null) => team === people.me;
  function mood(team: Team, name: Mood) {
    const moods = [...hud.get().moods] as [HudMood, HudMood];
    moods[team] = { id: ++ids, mood: name };
    hud.set({ moods });
    fans.feel(team, name === 'glad' ? 'glad' : 'sad');
  }
  // Only Otto says something by itself. A friend can use the chat.
  function ottoSays(key: keyof typeof WORDS, chance = 1) {
    if (!people.solo || Math.random() >= chance) return;
    const id = ++ids;
    hud.set({ words: { id, text: pick(WORDS[key]) } });
    void timeline.wait(1900).then(() => { if (hud.get().words?.id === id) hud.set({ words: null }); });
  }
  function everybody(feeling: Feeling, ms: number) {
    watcher.feel(feeling, ms);
    if (feeling === 'sad') crowd.gasp(ms * 0.7);
    else if (feeling === 'sly') crowd.hop(1.7);
    else crowd.party(ms * 0.75);
  }

  // ---------- The player's hand ----------
  const aim = createAim({
    area, gauge: parts.gauge, demo: parts.demo, scene, camera, effects, hud, timeline, calm, onScreen: view.onScreen, allowed,
    moved: (x, y) => listener.aimed(Math.round(x * 1000), Math.round(y * 1000)),
    say, quiet,
    // A tap makes a pause shorter
    tapped() { timeline.hurry(); if (cue.replay) cue.replay.skip = true; },
  });
  const { ready } = aim;

  // ---------- What the server has told ----------
  let table: TableState | null = null;
  let news: Thrown[] = [];
  let waiting: { index: number; done: (thrown: Thrown) => void } | null = null;
  let result: ShuffleboardResult | null = null;
  let resultWaits: ((result: ShuffleboardResult) => void) | null = null;

  // The throw with this number: at once, if it has already come
  const throwNumber = (index: number) => new Promise<Thrown>(done => {
    news = news.filter(t => t.index >= index);
    const thrown = news[0];
    if (thrown?.index === index) done(thrown);
    else waiting = { index, done };
  });
  const theResult = () => new Promise<ShuffleboardResult>(done => {
    if (result) done(result);
    else resultWaits = done;
  });
  // The friend has already thrown again, so there is no time to look at the last throw for long
  const behind = () => news.some(t => t.index > (table?.index ?? 0) && !t.byOtto);
  const rest = (ms: number) => (behind() ? Promise.resolve() : timeline.rest(ms));

  // ---------- The weights on the table ----------
  let pieces: Piece[] = [];
  const pieceOf = (stone: Stone, mesh: THREE.Group): Piece => Object.assign(stone, { mesh, trail: null, hopAt: null, rockAt: null });
  const showCounting = (on: boolean) => weights.showCounting(on ? count(pieces).stones : []);
  function clearTable() {
    for (const { mesh } of pieces) scene.remove(mesh);
    pieces = [];
    const inHand = aim.take();
    if (inHand) scene.remove(inHand);
    showCounting(false);
    effects.wipe();
    falls.clear();
    rival.vanish();
  }
  function layOut(stones: readonly Stone[]) {
    clearTable();
    pieces = copyOf(stones).filter(s => s.state !== 'short').map(s => {
      const piece = pieceOf(s, weights.make(s.team));
      if (s.state === 'in') piece.mesh.position.set(s.x, 0, -s.y);
      else piece.mesh.position.copy(inGutter(s, GUTTER.deep));
      return piece;
    });
    showCounting(true);
  }
  function takeAway(gone: (s: Piece) => boolean) {
    for (const s of pieces) if (gone(s)) scene.remove(s.mesh);
  }
  const leftOf = ({ first, stones }: TableState): [number, number] => {
    const mine = Math.ceil(stones.length / 2);
    const theirs = Math.floor(stones.length / 2);
    return first === 0 ? [WEIGHTS - mine, WEIGHTS - theirs] : [WEIGHTS - theirs, WEIGHTS - mine];
  };

  // ---------- A throw ----------
  let touched = false;
  const hear: Tell = (what, a, b, force) => {
    if (what === 'hit' && b) {
      touched = true;
      slides.hit(a, b, force);
      // What counts is told again when everything has stopped
      showCounting(false);
      crowd.hop(0.9 + Math.min(2.6, force * 0.4), (a.x + b.x) / 2, (a.y + b.y) / 2);
      if (force > 2.2) { watcher.feel('wow', 900); fans.gasp(); }
      return;
    }
    falls.add(a as Piece);
    crowd.hop(1.5, a.x, a.y);
    if (a === cue.live && !touched) {
      everybody('sad', 1500);
      sound.aww(cue.drama ? 0.6 : 0.34);
    }
  };
  // The weight leaves the hand and slides until everything has stopped
  async function slide(team: Team, shot: Shot): Promise<Plan> {
    const live = pieceOf(stoneOf(team, shot), aim.take() ?? weights.make(team));
    pieces.push(live);
    const force = Math.hypot(live.vx, live.vy) / PHYSICS.top;
    touched = false;
    cue.live = live;
    cue.started = true;
    cue.kick = force;
    fans.throws(null);
    sound.push(force);
    effects.dust(live.x, live.y, 10, 1.4);
    const plan = foresee(pieces);
    const star = plan.edge === null ? null : pieces[plan.edge]!;
    // The camera dives after a weight that goes to the edge on its own. When there is a hit first, the whole end has to be
    // seen.
    if (!calm && star) cue.drama = { star, dive: star === live && !plan.hit, on: false, pace: plan.hit ? 0.8 : 1 };
    const quick = !isMine(team);
    view.look('follow');
    await slides.show(pieces, live, { quick, startPace: quick ? QUICK : 1 }, hear);
    takeShortOnes(pieces);
    cue.drama = null;
    cue.live = null;
    return plan;
  }
  // The same throw again from beside the table. The count is exact, so it goes the same way.
  async function showAgain(before: readonly Stone[], team: Team, shot: Shot, { hit, falls: fallen }: Plan) {
    if (calm || !hit) return;
    falls.finish();
    for (const s of pieces) {
      s.hopAt = s.rockAt = null;
      if (s.state === 'in') { s.mesh.position.set(s.x, 0, -s.y); s.mesh.rotation.x = s.mesh.rotation.z = 0; }
    }
    const now = pieces.map(({ mesh }) => ({ mesh, position: mesh.position.clone(), rotation: mesh.rotation.clone() }));
    const again = [...copyOf(before), stoneOf(team, shot)].map((s, i) => pieceOf(s, pieces[i]!.mesh));
    for (let i = 0; i < hit.step - BEFORE; i++) step(again);
    for (const s of again) if (s.state === 'in') { s.mesh.position.set(s.x, 0, -s.y); s.mesh.rotation.set(0, s.mesh.rotation.y, 0); }
    showCounting(false);
    quiet();
    effects.still();
    crowd.still();
    watcher.still();
    // It shows the hit and what falls because of it, and ends there
    const because = fallen.filter(f => f.index < before.length && f.step >= hit.step - 5 && f.step < hit.step + REPLAY_AFTER);
    cue.replay = {
      side: hit.x > 0 ? -1 : 1, x: hit.x, y: hit.y, wide: 0, steps: 0, skip: false,
      stars: because.length ? because.map(f => again[f.index]!) : [again[again.length - 1]!],
      end: Math.max(BEFORE + 60, ...because.map(f => f.step - hit.step + BEFORE + 26)),
    };
    hud.set({ replay: true });
    view.look('replay');
    view.jump();
    await slides.show(again, null, { startPace: SLOW }, (what, a, b, force) => {
      if (what === 'hit' && b) slides.hit(a, b, force);
      else falls.add(a as Piece);
    });
    cue.replay = null;
    hud.set({ replay: false });
    falls.clear();
    for (const { mesh, position, rotation } of now) { mesh.position.copy(position); mesh.rotation.copy(rotation); }
    view.look('end');
    view.jump();
    showCounting(true);
  }

  // ---------- The turn of the other player ----------
  // The hand follows the finger of the friend, which is told a few times in a second
  const friendAt = { x: 0, y: START };
  let following = false;
  async function push([x, y, vx, vy, spin]: Shot, team: Team, ottoThrows: boolean) {
    const [toX, toY, goX, goY] = [x / 1000, y / 1000, vx / 1000, vy / 1000];
    following = false;
    rival.come();
    let from = { x: ready.x, y: ready.y };
    const move = (px: number, py: number) => { ready.x = px; ready.y = py; aim.show(); };
    if (ottoThrows) {
      // The hand has to be there first. Before the last weight of a round, and now and then before another one, Otto
      // drums its fingers.
      await timeline.wait(480);
      if ((table && table.stones.length === WEIGHTS * 2 - 1) || Math.random() < 0.35) {
        rival.drum(timeline.now());
        await timeline.wait(ROLL_MS + 30);
        rival.stopDrumming();
      }
      // Otto lines up behind the line of the throw and makes up its mind
      const low = START - DRAWN;
      const side = toX - (goX / Math.max(1, goY)) * (toY - low);
      await timeline.over(400, k => move(from.x + (side - from.x) * soft(k), from.y - DRAWN * soft(k)));
      await timeline.over(210, k => move(side + Math.sin(k * 2 * Math.PI) * 0.06, low));
      await timeline.wait(150);
    } else {
      // A friend has let go already: the hand goes back if it is not there yet, and pushes
      const low = Math.min(ready.y, toY - 0.5);
      await timeline.over(110, k => move(from.x, from.y + (low - from.y) * soft(k)));
    }
    // The push ends at the speed at which the weight goes on
    from = { x: ready.x, y: ready.y };
    const time = ottoThrows ? 0.46 : 0.24;
    const end = clamp((goY * QUICK * time) / Math.max(0.2, toY - from.y), 0, 4);
    const { mesh } = ready;
    const turned = mesh?.rotation.y ?? 0;
    await timeline.over(time * 1000, k => {
      const e = k * k * (3 - end + (end - 2) * k);
      move(from.x + (toX - from.x) * e, from.y + (toY - from.y) * e);
      if (mesh) mesh.rotation.y = turned - spin * 0.42 * k * k;
    });
    rival.letGo();
    hud.set({ turn: team });
  }

  // ---------- The course of the game ----------
  let asking = -1;
  // Otto gets bored when the player thinks for long
  async function getBored(index: number) {
    for (;;) {
      await timeline.wait(ANSWER_MS);
      if (asking !== index) return;
      if (!aim.holding) ottoSays('wait');
    }
  }
  function tellMyTurn({ round, stones, first }: TableState) {
    if (aim.learning) { say(...HOW); return; }
    const thrown = Math.floor(stones.length / 2);
    const last = stones.length === WEIGHTS * 2 - 1;
    const tips = [OTHER_WAY, 'Weights drift to the middle', 'Try the spin'];
    say(last ? 'The last weight is yours' : 'Your turn', round > 1 || first !== people.me && last ? undefined : tips[thrown]);
  }
  async function myThrow(state: TableState): Promise<{ shot: Shot; thrown: Thrown | null }> {
    tellMyTurn(state);
    asking = state.index;
    if (people.solo) void getBored(state.index);
    // Otto throws if the time runs out, and then the throw comes from the server
    const first = await Promise.race([aim.ask(), throwNumber(state.index)]);
    asking = -1;
    aim.stop();
    if (Array.isArray(first)) {
      waiting = null;
      quiet();
      listener.thrown(state.index, first);
      return { shot: first, thrown: null };
    }
    say('Time is up', 'Otto throws for you');
    await push(first.shot, state.team, true);
    return { shot: first.shot, thrown: first };
  }
  async function theirThrow(state: TableState): Promise<{ shot: Shot; thrown: Thrown }> {
    quiet();
    if (people.solo) await timeline.wait(240);
    else {
      say(`${people.rival}’s turn`);
      void timeline.wait(1300).then(() => { if (hud.get().sign?.text === `${people.rival}’s turn`) quiet(); });
      Object.assign(friendAt, { x: 0, y: START });
      following = true;
      rival.come();
    }
    const thrown = await throwNumber(state.index);
    if (thrown.byOtto && !people.solo) say(`Otto throws for ${people.rival}`);
    await push(thrown.shot, state.team, thrown.byOtto);
    quiet();
    return { shot: thrown.shot, thrown };
  }

  // One weight. Returns what the server told about it.
  async function playTurn(state: TableState, replayed: { yet: boolean }): Promise<Thrown> {
    const { team } = state;
    aim.put(weights.make(team));
    rival.paint(teamColor(team));
    hud.set({ turn: team, score: state.score, left: leftOf(state) });
    view.look('throw');
    fans.throws(team);
    listener.shown(state.index);
    const { shot, thrown: told } = await (isMine(team) ? myThrow(state) : theirThrow(state));

    const left = [...hud.get().left] as [number, number];
    left[team] -= 1;
    hud.set({ left });
    const before = copyOf(pieces);
    const plan = await slide(team, shot);
    const thrown = told ?? await throwNumber(state.index);
    // The table is as the server says, also when the time ran out while the own throw was on its way
    if (thrown.shot.some((n, i) => n !== shot[i])) {
      layOut(thrown.stones);
      say('Too late', 'Otto threw for you');
      await rest(1500);
    } else await react(before, state, shot, plan, replayed);
    quiet();
    takeAway(s => s.state === 'short');
    return thrown;
  }

  // What the throw did, and how everybody takes it
  async function react(before: readonly Stone[], { team, stones }: TableState, shot: Shot, plan: Plan, replayed: { yet: boolean }) {
    const mine = isMine(team);
    const live = pieces[pieces.length - 1]!;
    const gone = pieces.filter((s, i) => s !== live && s.state === 'gutter' && before[i]!.state === 'in');
    const hanger = pieces.find((s, i) => hangs(s) && !(before[i] && hangs(before[i]!)));
    const knocked = gone.filter(s => s.team !== team).length;
    const story: Story = {
      team, mine, rival: people.rival, state: live.state, worth: worthOf(live), overEnd: live.y > TABLE.end,
      missed: live.state === 'gutter' && plan.edge === pieces.length - 1, hanger: hanger?.team ?? null, knocked, lost: gone.length - knocked,
      leads: count(pieces).team === team && count(before).team !== team, last: stones.length === WEIGHTS * 2 - 1,
    };
    const verdict = verdictOf(story);
    showCounting(true);
    if (hanger) { hanger.rockAt = timeline.now(); buzz([20, 40, 30]); }
    if (verdict.sign) say(verdict.sign.text, verdict.sign.small, verdict.sign.look);
    if (verdict.feeling) everybody(verdict.feeling, verdict.ms + 200);
    if (verdict.hop) crowd.hop(1.4, live.x, live.y);
    if (verdict.cheer) sound.cheer(verdict.cheer);
    if (verdict.aww) sound.aww(verdict.aww);
    if (verdict.confetti) for (const x of [-1.3, 1.3]) effects.confetti(x, 0.3, -TABLE.end - 1.2, 40, 6.5);
    if (verdict.glad !== undefined) mood(verdict.glad, 'glad');
    if (verdict.hurt !== undefined) mood(verdict.hurt, 'hurt');
    if (verdict.words) ottoSays(verdict.words, verdict.chance);
    // The best throws are seen again, at most one in a round
    const again = !replayed.yet && isWorthReplay(story, plan.hit !== null);
    await rest(again ? Math.min(verdict.ms, 1200) : verdict.ms);
    if (!again || behind()) return;
    replayed.yet = true;
    await showAgain(before, team, shot, plan);
  }

  async function openRound({ round, first, score }: TableState, target: number) {
    clearTable();
    cue.started = false;
    hud.set({ turn: first, score, left: [WEIGHTS, WEIGHTS] });
    view.look('throw');
    const { me, rival: name } = people;
    const [mine, theirs] = [target - score[me], target - score[other(me)]];
    const need = mine <= theirs ? `You need ${mine} more` : `${name} needs ${theirs} more`;
    say(`Round ${round}`, round > 1 && Math.min(mine, theirs) <= 3 ? need : first === me ? `${name} has the last weight` : 'You have the last weight');
    await rest(1500);
  }

  // A number flies from the weight to the card of the player
  async function pay(s: Piece, team: Team, nth: number) {
    const worth = worthOf(s);
    const from = view.onScreen(new THREE.Vector3(s.x, 0.4, -s.y));
    const card = area.querySelector(`[data-score="${team}"]`);
    const [box, r] = [area.getBoundingClientRect(), card?.getBoundingClientRect() ?? null];
    const to = r ? { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top } : { x: from.x, y: 0 };
    const label = document.createElement('span');
    label.textContent = `+${worth}`;
    label.style.opacity = '0';
    labels.append(label);
    s.hopAt = timeline.now();
    crowd.hop(1.5, s.x, s.y);
    effects.glow(Math.min(3, worth));
    effects.ring(s.x, s.y, 1.6, '#D4FF3A');
    sound.points(nth);
    await timeline.over(820, k => {
      // It pops up, waits a little and flies
      const [up, fly] = [soft(k / 0.28), soft((k - 0.48) / 0.52)];
      const x = from.x + (to.x - from.x) * fly;
      const y = from.y - 34 * up + (to.y - from.y + 34) * fly;
      label.style.opacity = String(up);
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${0.4 + 0.8 * up - 0.6 * fly})`;
    });
    label.remove();
    const score = [...hud.get().score] as [number, number];
    score[team] += worth;
    hud.set({ score });
    sound.counted();
    if (!calm) card?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 260 });
  }
  async function settleRound({ team, points }: NonNullable<Thrown['round']>, score: readonly [number, number] | null) {
    view.look('end');
    hud.set({ turn: team });
    await rest(420);
    if (team === null) {
      say('Nobody scores');
      everybody('sad', 1600);
      sound.aww(0.3);
      await rest(1500);
    } else {
      for (const [i, s] of count(pieces).stones.entries()) await pay(s, team, i);
      if (score) hud.set({ score });
      const mine = isMine(team);
      const great = points >= 5;
      say(mine ? `You score ${points}` : `${people.rival} scores ${points}`, undefined, !great ? 'plain' : mine ? 'mine' : 'theirs');
      if (great) {
        everybody('joy', 2000);
        sound.cheer(mine ? 0.5 : 0.25);
        if (mine) effects.confetti(0, 0.4, 1 - TABLE.end, 70, 6.5);
      }
      mood(team, 'glad');
      await rest(1250);
    }
    quiet();
    // The weights fly into the bowl
    showCounting(false);
    falls.finish();
    if (calm) return;
    const flying = pieces.filter(s => s.mesh.parent).sort((a, b) => b.y - a.y).map(s => s.mesh);
    const ms = falls.tidy(flying, watcher.inside);
    if (ms) await rest(ms);
  }

  async function celebrate(end: ShuffleboardResult) {
    const { winner, score } = end;
    const won = isMine(winner);
    quiet();
    hud.set({ turn: winner, score });
    view.look('win');
    everybody('joy', 9000);
    if (won) sound.win();
    else sound.lose();
    if (!calm) {
      for (let i = 0; i < (won ? 4 : 1); i++) {
        void timeline.wait(250 + i * 650).then(() => { effects.confetti((i % 2 ? 1 : -1) * 1.1, 1, BEHIND_END, 45, 8.5); watcher.squeeze(-2.5); });
      }
    }
    mood(winner, 'glad');
    mood(other(winner), 'hurt');
    fans.win(winner);
    ottoSays(won ? 'lose' : 'win');
    await rest(calm ? 0 : 1500);
    listener.finished(end);
  }

  async function play(state: TableState, target: number, hello: boolean) {
    if (hello) {
      // From the bowl along the table to the place of the thrower
      view.look('hello');
      view.jump();
      everybody('joy', 1300);
      sound.cheer(0.28);
      say(`First to ${target}`);
      await rest(1500);
    }
    const replayed = { yet: false };
    for (let now: TableState | null = state; now;) {
      table = now;
      if (now.stones.length === 0) {
        await openRound(now, target);
        replayed.yet = false;
      }
      const thrown = await playTurn(now, replayed);
      if (thrown.round) await settleRound(thrown.round, thrown.next?.score ?? null);
      now = thrown.next;
    }
    await celebrate(await theResult());
  }

  // Forgets everything that was going on
  function stopAll() {
    timeline.clear();
    slides.clear();
    aim.stop();
    news = [];
    waiting = null;
    resultWaits = null;
    result = null;
    asking = -1;
    following = false;
    cue.live = null;
    cue.started = false;
    labels.replaceChildren();
    clearTable();
    effects.still();
    fans.still();
    hud.reset();
  }

  // ---------- One picture ----------
  const watched = new THREE.Vector3();
  const sharpness = createSharpness();
  let last = performance.now();
  let lastGap = 16;
  let request = 0;

  function moveSmallThings(now: number) {
    for (const s of pieces) {
      if (s.hopAt !== null) {
        const k = (now - s.hopAt) / 420;
        s.mesh.position.y = k < 1 ? Math.sin(k * Math.PI) * 0.55 : 0;
        if (k >= 1) s.hopAt = null;
      }
      // A weight that hangs over the end rocks before it settles
      if (s.rockAt !== null) {
        const t = (now - s.rockAt) / 1000;
        s.mesh.rotation.x = calm || t > 2 ? 0 : -Math.abs(Math.sin(t * 9)) * 0.2 * Math.exp(-t * 2.2);
        if (t > 2) s.rockAt = null;
      }
    }
  }
  function draw() {
    const { width, height } = view;
    renderer.setViewport(0, 0, width, height);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.render(scene, camera);
    if (!hud.get().above) return;
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = aboveFrame;
    if (!w || !h) return;
    renderer.setViewport(x, height - y - h, w, h);
    renderer.setScissor(x, height - y - h, w, h);
    renderer.setScissorTest(true);
    renderer.clear();
    renderer.render(scene, fromAbove);
  }
  function resize() {
    const w = Math.max(1, area.clientWidth);
    const h = Math.max(1, area.clientHeight);
    renderer.setPixelRatio(sharpness.ratio);
    renderer.setSize(w, h, false);
    view.resize(w, h, parts.controls.offsetTop);
    draw();
  }
  function picture(at: number) {
    request = requestAnimationFrame(picture);
    // The time of the first picture can be before the moment when the table was set going
    const gap = Math.max(0, at - last);
    last = at;
    if (sharpness.keepUp(gap)) resize();
    // A slow device sees the game at its real speed, but after a single hiccup nothing jumps
    const ms = Math.min(gap, clamp(lastGap * 1.5, 50, 250));
    lastGap = gap;
    const real = ms / 1000;
    timeline.run(ms);
    const now = timeline.now();
    const dt = slides.update(real);
    falls.update(dt, real);
    moveSmallThings(now);
    if (following && ready.mesh) {
      ready.x = toward(ready.x, friendAt.x, 14, real);
      ready.y = toward(ready.y, friendAt.y, 14, real);
      aim.show();
    }
    aim.update(now / 1000);
    effects.update(real * clamp(slides.pace, 0.45, 1));

    const seen = cue.near ?? cue.live ?? (ready.mesh ? ready : null);
    const watching = { dt: real, now, look: seen ? watched.set(seen.x, 0, -seen.y) : null, tense: cue.drama?.on ? 1 : 0, calm };
    watcher.update(watching);
    crowd.update(watching, camera.position);
    fans.update(watching, camera.position);
    rival.update(now, real, ready.mesh ? ready : null, view.tall);
    view.update(real);
    draw();
  }
  // Everything is drawn once before the first picture, also what is hidden, so that nothing stutters when it is first seen
  function warmUp() {
    const eyes = new THREE.OrthographicCamera(-45, 45, 45, -45, 0.1, 120);
    eyes.position.set(0, 60, -14);
    eyes.lookAt(0, 0, -14);
    eyes.layers.enable(CROWD_LAYER);
    const samples = ([0, 1] as const).map(team => weights.make(team));
    const hidden: THREE.Object3D[] = [];
    scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    renderer.render(scene, eyes);
    for (const o of hidden) o.visible = false;
    for (const s of samples) scene.remove(s);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(area);
  observer.observe(parts.controls);
  resize();
  warmUp();
  resize();

  return {
    // Shows this moment of the game at once. hello: a new game begins.
    begin(state: TableState, who: TablePeople, target: number, { hello = false, over = null }: { hello?: boolean; over?: ShuffleboardResult | null } = {}) {
      stopAll();
      people = who;
      fans.show(who.teams, who.me);
      table = state;
      layOut(state.stones);
      hud.set({ score: state.score, left: leftOf(state) });
      if (over) {
        view.look('win');
        view.jump();
        fans.win(over.winner);
        listener.finished(over);
        return;
      }
      void play(state, target, hello && !calm);
      if (!hello) view.jump();
    },
    // The game has ended, and the table is empty again
    clear: stopAll,
    // The puppets are made while the players are still in the lobby
    meet({ teams, me }: TablePeople) { fans.show(teams, me); },
    thrown(thrown: Thrown) {
      news.push(thrown);
      if (waiting?.index === thrown.index) {
        const { done } = waiting;
        waiting = null;
        done(thrown);
      }
      if (behind()) timeline.hurry();
    },
    over(end: ShuffleboardResult) {
      result = end;
      resultWaits?.(end);
    },
    aimed(index: number, x: number, y: number) {
      if (following && index === table?.index) Object.assign(friendAt, { x: x / 1000, y: y / 1000 });
    },
    setSpin: aim.setSpin,
    // The time is up or the connection is lost: what is in the hand goes back to its place
    letGo: aim.cancel,
    // The table stands still during a pause
    setActive(active: boolean) {
      cancelAnimationFrame(request);
      sound.slide(0);
      if (!active) { aim.cancel(); return; }
      resize();
      last = performance.now();
      request = requestAnimationFrame(picture);
    },
    dispose() {
      cancelAnimationFrame(request);
      observer.disconnect();
      sound.slide(0);
      aim.dispose();
      fans.dispose();
      timeline.clear();
      hud.reset();
      closePicture(renderer, scene);
    },
  };
}

type HudMood = ReturnType<Hud['get']>['moods'][number];
export type Stage = ReturnType<typeof createStage>;
