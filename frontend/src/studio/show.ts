import * as THREE from 'three';
import { helpLines, LINE_MS, voiceOf, type Line } from '../../../shared/speech';
import { BALL_STICK, potLine, potSuspenseMs, SECRETS_FOUND_MS, SECRET_CHIP_MS, VERDICT_MS, type RevealSteps, type Topic } from '../../../shared/trivia';
import type { Pots, ShowEvent, ShowListener, TriviaQuestion, TriviaReveal, TriviaView } from '../components/trivia/types';
import type { Desk } from '../components/trivia/TriviaStage';
import { answerText } from '../components/trivia/answerText';
import { stepsOf } from '../components/trivia/revealTiming';
import { formatNumber, HOT_POT, listNames, TOPIC_INFO } from '../constants/trivia';
import { byScore } from './boards';
import type { Contestant } from './contestants';
import type { View } from './cue';
import { IN_BOWL } from './host';
import { LINES } from './lines';
import { random } from './parts';
import { loadFaces, nameOf, type Person, type ScreenState } from './screen';
import { loadLine, loadLines, setMood, speak, stopSpeaking, studioFx } from './sound';
import { SCREEN } from './stageSet';
import type { Studio } from './studio';

// The director of the show: what the host says and does, where the camera looks and what is on the big screen. The server
// decides what happens and when; each of its messages starts a scene here, and cuts the one before it. Only the speech
// is never cut: the host finishes the sentence, and the lines of the new scene wait for it.

const CUT = new Error('The next scene started');
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const shuffle = <T,>(list: readonly T[]) => list.map(value => ({ value, key: Math.random() })).sort((a, b) => a.key - b.key).map(x => x.value);
const sleep = (ms: number) => new Promise<void>(done => { setTimeout(done, Math.max(0, ms)); });
// How long a line stays when it is not heard: about as long as for those who hear it, so that everyone goes on together
const silentMs = (text: string, voiceMs: number) => Math.max(voiceMs, Math.min(900 + text.length * 42, voiceMs + 600));
// A question whose recording is not known here
const readingMs = (text: string) => text.length * 60;
// The breath between two sentences
const BREATH = 180;
// A device that is this much behind the others leaves a line unsaid
const TOO_LATE = 1_500;

interface Scene {
  wait: (ms: number) => Promise<void>;
  // Until a time on the clock of the page
  until: (time: number) => Promise<void>;
  // The host speaks, and the text is in the bubble. Ready when the line is over.
  say: (line: Line, text?: string) => Promise<void>;
  // Said only if the host is not in the middle of another sentence
  remark: (line: Line, text?: string) => Promise<void>;
  // Only heard, because the text is already on the big screen
  read: (file: string, ms: number) => Promise<void>;
  // The same, but only if the host is silent
  mention: (file: string, ms: number) => Promise<void>;
}

const TRUE_FALSE = ['True', 'False'];

const isMine = (view: TriviaView, myId: number) => view.answered.includes(myId) || view.myAnswer !== null;

function questionScreen(q: Pick<TriviaQuestion, 'text' | 'kind' | 'options' | 'stick' | 'clues'>): ScreenState {
  if (q.kind === 'clues') return { title: q.text, clues: q.clues ?? [] };
  if (q.kind === 'number') return { title: q.text, stick: q.stick ?? undefined };
  return { title: q.text, options: q.kind === 'trueFalse' ? TRUE_FALSE : q.options ?? [] };
}

export function createShow(studio: Studio, bubble: HTMLElement, myId: number) {
  const { cue, set, boards, host, balls, cast } = studio;
  let people: Person[] = [];
  let view: TriviaView | null = null;
  let leader: Person | null = null;
  let lastChooser: number | null = null;
  let opened: TriviaView['starting'] = null;
  let lastComment: Line | null = null;

  const person = (userId: number | null) => people.find(p => p.userId === userId);
  const me = () => person(myId);
  const alone = () => people.length === 1;
  const names = (ids: readonly number[]) => listNames(ids.map(id => person(id)).filter(p => !!p).map(p => (p.me ? 'you' : p.username))).replace(/^y(?=ou)/, 'Y');

  // ---------- Where the player looks ----------
  let base: View = 'studio';
  let atDesk = false;
  function look(to: View) {
    base = to;
    cue.view = atDesk ? 'desk' : to;
  }

  // ---------- Talking ----------
  let run = 0;
  let words = 0;
  // The sentence that is being said right now
  let sentence: Promise<void> | null = null;
  let hiding: ReturnType<typeof setTimeout> | undefined;
  function showBubble(text: string) {
    clearTimeout(hiding);
    if (!bubble.classList.contains('on')) studio.freshBubble();
    bubble.textContent = text;
    bubble.classList.add('on');
  }
  // In the middle of a sentence: only when the game is paused or the studio is closed
  function hush() {
    words += 1;
    sentence = null;
    cue.talking = false;
    bubble.classList.remove('on');
    stopSpeaking();
  }

  async function pronounce(file: string, text: string, ms: number) {
    const mine = ++words;
    if (text) showBubble(text);
    const heard = await speak(file);
    if (mine !== words) return;
    cue.talking = !!text || heard !== null;
    await sleep(heard ?? silentMs(text, ms));
    if (mine !== words) return;
    cue.talking = false;
    hiding = setTimeout(() => bubble.classList.remove('on'), heard === null ? 0 : 350);
    await sleep(BREATH);
    if (mine === words) sentence = null;
  }

  // behind = how much later than on the other devices the scene starts. It is taken back little by little by waiting less.
  function newScene(id: number, behind = 0): Scene {
    const alive = () => { if (id !== run) throw CUT; };
    const wait = async (ms: number) => {
      const less = Math.min(behind, ms * 0.7);
      behind -= less;
      await sleep(ms - less);
      alive();
    };
    async function talk(file: string, text: string, ms: number) {
      alive();
      // Another line may have started while this one waited
      while (sentence) { await sentence; alive(); }
      if (behind > TOO_LATE) {
        const shown = text ? Math.max(1_200, ms - behind) : 0;
        behind = Math.max(0, behind - (ms - shown));
        if (text) { showBubble(text); await sleep(shown); bubble.classList.remove('on'); }
        alive();
        return;
      }
      sentence = pronounce(file, text, ms);
      await sentence;
      alive();
    }
    return {
      wait,
      until: async time => { await sleep(time - performance.now()); alive(); },
      say: (line, text = LINES[line]) => talk(line, text, LINE_MS[line]),
      remark: async (line, text = LINES[line]) => { if (!sentence) await talk(line, text, LINE_MS[line]); },
      read: (file, ms) => talk(file, '', ms),
      mention: async (file, ms) => { if (!sentence) await talk(file, '', ms); },
    };
  }

  // Starts a scene, and with it everything that the last one may have left on is put off
  let late = 0;
  let scene = newScene(0);
  function begin(play: (s: Scene) => Promise<void>) {
    const id = ++run;
    Object.assign(cue, { tense: false, gaze: null, lit: null, focus: null, answering: false, whirl: 0.8 });
    studio.onGrab = null;
    scene = newScene(id, late);
    play(scene).catch((err: unknown) => { if (err !== CUT) console.error('The show stopped:', err); });
  }
  // Something on the side of a scene
  const aside = (promise: Promise<unknown>) => { promise.catch(() => {}); };

  // ---------- Players ----------
  const redrawFaces = () => {
    cast.list().forEach(c => c.face.redraw());
    boards.redraw();
    set.screen.redraw();
  };
  const findLeader = () => {
    const [first] = byScore(people);
    return first && first.score > 0 && !alone() ? first : null;
  };
  function crown(who: Person | null) {
    leader = who;
    boards.setLeader(who);
    cast.crownTo(who && !who.me ? cast.find(who.userId) : undefined);
  }

  // Takes the players from the state. Only a change in who they are builds them again.
  function takePeople(v: TriviaView, scores: boolean) {
    const { players } = v.room;
    const changed = players.map(p => p.userId).join() !== people.map(p => p.userId).join();
    if (changed) {
      people = players.map(({ userId, username, avatarEmoji, avatarColor, avatarImage }) => ({
        userId, username, avatarEmoji, avatarColor, avatarImage, me: userId === myId, score: v.shown[userId]?.score ?? 0, locked: false, boost: 0,
      }));
      cast.seat(people.filter(p => !p.me));
      loadFaces(people, redrawFaces);
    }
    for (const p of people) {
      const shown = v.shown[p.userId];
      if (!shown) continue;
      p.boost = shown.boost;
      if (scores) p.score = shown.score;
    }
    if (changed || scores) {
      boards.reset(people, null);
      studio.placeBoards();
      crown(findLeader());
      cast.rest();
    }
  }
  const setRound = (index: number, total: number, topic: Topic | null = null, pot = 0) => boards.setInfo(`${index + 1}/${total}`, topic, pot);

  function applause(size = 1) {
    cue.cheer = Math.max(cue.cheer, size);
    studioFx.clap(size);
  }
  function celebrate(c: Contestant, ms: number) {
    c.joy = performance.now() + ms;
    cast.hop(c, 4);
  }
  // The camera goes close to one of the others
  function closeUp(c: Contestant) {
    cue.focus = c;
    cue.lit = c;
    cue.gaze = c.group.position;
    look('player');
  }

  // ---------- The topics ----------
  async function ballsOut(s: Scene, topics: readonly Topic[], pots: Pots) {
    look('juggle');
    const missing = topics.filter(t => !balls.isUp(t));
    if (missing.length === 0) return;
    // They fly in front of the screen, when the camera has backed off
    set.screen.wipe({});
    await s.wait(450);
    for (const topic of missing) {
      const ball = balls.topics[topic];
      ball.setPot(pots[topic]);
      ball.tag.visible = true;
      balls.rise(ball);
      studioFx.pop();
      await s.wait(110);
    }
  }

  function comment(pot: number, pots: number[]): Line {
    const most = Math.max(...pots);
    const lines: Line[] = pot >= 80 && pot === most && pots.filter(p => p === most).length === 1 ? ['pick-big', 'pick-big-2', 'pick-big-3']
      : pot > 0 && pot <= 60 && pot < most ? ['pick-safe', 'pick-safe-2']
        : ['pick-mid', 'pick-mid-2', 'pick-mid-3'];
    lastComment = pick(lines.filter(l => l !== lastComment));
    return lastComment;
  }

  // ---------- Scenes ----------
  function opensShow(v: TriviaView) {
    const { inMs, first } = v.starting ?? { inMs: 0, first: false };
    const quick = !first || alone();
    opened = v.starting;
    begin(async s => {
      lastChooser = null;
      balls.putAway();
      balls.emptyBowl();
      setMood('show');
      set.screen.wipe({ title: 'Brain Bowl', big: true, win: true });
      boards.setInfo('1', null, 0);
      look('studio');
      // The lights go down, the others rise from the floor, and the host drops on the stage
      cue.tense = true;
      host.hide();
      cast.list().forEach(c => { c.up = 0; c.rise = 0; });
      await s.wait(quick ? 450 : 900);
      for (const c of cast.list()) {
        c.up = 1;
        cast.hop(c, 2.4);
        studioFx.pop();
        await s.wait(200);
      }
      studioFx.roll(quick ? 350 : 700);
      await s.wait(quick ? 320 : 650);
      host.enter(!studio.calm);
      await s.wait(700);
      cue.tense = false;
      cue.kick = 0.05;
      host.feel('joy', 1600);
      applause();
      set.confetti.fire(studio.wide);
      await s.wait(quick ? 400 : 900);
      if (inMs < 3000) return;
      look('host');
      await s.say(alone() ? 'solo-start' : first ? 'welcome' : 'welcome-back');
      look('studio');
    });
  }

  function opening(v: TriviaView) {
    const { kind, balls: count, clock, lookMs } = v.opening!;
    begin(async s => {
      balls.putAway();
      look('studio');
      const early = clock.opensAt - performance.now() > 3000;
      if (kind === 'luck') {
        set.screen.wipe({});
        const talk = (async () => { await s.say('opener'); await s.say('open-luck'); })();
        aside(talk);
        look('juggle');
        await s.wait(500);
        for (const token of balls.makeTokens(people)) {
          balls.rise(token);
          studioFx.pop();
          await s.wait(230);
        }
        await talk;
        cue.tense = true;
        studioFx.roll(2400);
        // Faster and faster, until the message of the server tells who it is
        for (;;) { cue.whirl = Math.min(6, cue.whirl + 0.42); await s.wait(200); }
      }
      if (early) {
        set.screen.wipe({ title: 'Who starts?', big: true });
        await s.say('opener');
      }
      if (kind === 'guess') {
        balls.fillBowl(count!);
        set.screen.wipe({ title: 'Count the balls!', big: true });
        if (early) aside(s.say('open-guess'));
        await s.until(clock.opensAt);
        if (performance.now() < clock.opensAt + lookMs! - 500) {
          look('peek');
          studioFx.roll(1200);
          await s.until(clock.opensAt + lookMs!);
        }
        look('studio');
        balls.showHeap(0);
        set.screen.wipe({ title: 'How many balls were in the bowl?', stick: { ...BALL_STICK, step: 1 } });
        cue.answering = true;
        setMood('think');
        aside(s.say('open-guess-now'));
        await s.until(clock.endsAt - clock.timeMs * 0.25);
        setMood('hurry');
        return;
      }
      set.screen.wipe({ title: 'Wait for green!', big: true });
      if (early) aside(s.say('open-buzz'));
      await s.until(clock.opensAt);
      setMood(null);
      cue.tense = true;
    });
  }

  function turnGreen() {
    cue.tense = false;
    cue.kick = 0.05;
    studioFx.hit();
    set.screen.set({ title: 'NOW!', big: true, win: true });
  }

  function orderOfTurns(v: TriviaView) {
    const { kind, balls: count, order } = v.opening!;
    const list = order!;
    const starter = person(list[0]?.userId ?? null);
    begin(async s => {
      setMood(null);
      look('studio');
      for (const p of people) p.locked = false;
      set.own.setLamp(false);
      if (kind === 'guess') {
        // The balls are counted one by one
        balls.fillBowl(count!);
        set.screen.set({ title: '0', big: true });
        await s.say('open-answer');
        for (let i = 0; i < count!; i++) {
          balls.countOne(i);
          studioFx.tick(i / 3);
          set.screen.set({ title: `${i + 1}`, big: true });
          await s.wait(Math.min(180, 3100 / count!));
        }
        await s.wait(600);
        balls.emptyBowl();
        look('screen');
        studioFx.hit();
        cue.shake = 0.6;
        const guesses = list.flatMap(({ userId, value }) => { const who = person(userId); return who && value !== null ? [{ who, value }] : []; });
        set.screen.set({ title: 'How many balls were in the bowl?', stick: { ...BALL_STICK, step: 1 }, answer: count!, guesses });
        await s.wait(3000);
      } else if (kind === 'buzzer') {
        const early = list.filter(o => o.value !== null && o.value < 0).map(o => o.userId);
        await s.wait(250);
        if (early.length > 0) {
          host.feel('sly', 2200);
          await s.say('buzz-early', `${names(early)}: too early! To the back of the line.`);
        }
      } else {
        // One of the balls jumps out
        const tokens = balls.makeTokens(people);
        tokens.forEach(t => { balls.rise(t, 1); t.group.position.y = 4; });
        look('juggle');
        studioFx.hit();
        cue.shake = 0.6;
        host.feel('wow', 1800);
        tokens.forEach(t => (t.who === starter ? balls.fly(t, new THREE.Vector3(0, 3.3, studio.wide ? 1.9 : 2.6), 1.5) : balls.toBowl(t)));
        applause(0.6);
        await s.wait(2000);
        balls.putAway();
      }
      if (!starter) return;
      setMood('show');
      const laps = Math.round(v.room.settings.count / list.length + 0.49);
      const note = (value: number | null) => (kind === 'luck' ? undefined
        : value === null ? (kind === 'guess' ? 'no guess' : 'no press')
          : value < 0 ? 'too early' : kind === 'guess' ? String(value) : `${Math.round(value)} ms`);
      set.screen.wipe({
        title: `${nameOf(starter)} start${starter.me ? '' : 's'}!`,
        turns: list.flatMap(({ userId, value }) => { const who = person(userId); return who ? [{ who, note: note(value) }] : []; }),
        sub: laps > 1 ? `There and back: everyone picks ${laps} times` : 'Everyone picks once',
      });
      look('screen');
      studioFx.streak();
      const line: Line = starter.me ? 'start-me' : 'start-other';
      aside(s.say(line, starter.me ? undefined : `${starter.username} starts, and drops the first chip into a pot.`));
      await s.wait(3000);
      const c = cast.find(starter.userId);
      if (c) { closeUp(c); celebrate(c, 1500); } else { look('studio'); host.feel('joy', 2200); set.confetti.fire(studio.wide); }
      applause(0.7);
    });
  }

  function chips(v: TriviaView) {
    const { index, total, topics, pots, explain, earned } = v.chips!;
    begin(async s => {
      setRound(index, total);
      setMood('show');
      cast.rest();
      const out = ballsOut(s, topics, pots);
      const last = earned.find(e => e.reason === 'last');
      const mine = earned.find(e => e.userId === myId);
      if (explain === 'rules') {
        await out;
        await s.say('rules-1');
        await s.say('rules-2');
        const c = cast.find(earned[0]?.userId ?? null);
        if (c) { cue.gaze = c.group.position; cue.lit = c; }
        setMood('think');
        return;
      }
      setMood('think');
      const fastest = earned.find(e => e.reason === 'fastest');
      if (explain === 'secret') await s.say('chips-first');
      else if (index === total - 1) await s.say('last-round');
      else if (mine) await s.say(mine.reason === 'last' ? 'chip-last-me' : 'chip-fast-me');
      else if (last) await s.say('chip-last-other', `${person(last.userId)?.username} is last and gets a chip of ${last.value}. This is not over yet!`);
      else await s.say(fastest ? 'chips-1' : 'chips-2', fastest && `${person(fastest.userId)?.username} was the fastest and adds ${fastest.value}.`);
      await out;
    });
  }

  function chipDropped(userId: number, topic: Topic, pots: Pots) {
    const c = cast.find(userId);
    const ball = balls.topics[topic];
    if (c) cast.hop(c, 3);
    if (!balls.isUp(topic)) { ball.setPot(pots[topic]); return; }
    ball.look = true;
    aside(balls.toss(c ? cast.handOf(c) : studio.ownHand(), ball.group.position, true).then(() => {
      ball.setPot(pots[topic]);
      studioFx.grab();
      setTimeout(() => { ball.look = false; }, 420);
    }));
  }
  function chipHidden(userId: number) {
    const c = cast.find(userId);
    if (c) cast.hop(c, 3);
    aside(balls.toss(c ? cast.handOf(c) : studio.ownHand(), IN_BOWL, false).then(() => { host.squeeze(2.4); studioFx.tick(-6); }));
    if (!c || sentence) return;
    host.feel('sly', 2400);
    aside(scene.remark(pick(['secret-1', 'secret-2'] as const), `${c.who.username} hid a chip. Where did it go?`));
  }

  function topics(v: TriviaView) {
    const { index, total, topics: offered, pots, chooserId } = v.offer!;
    const chooser = person(chooserId);
    const again = lastChooser === chooserId;
    lastChooser = chooserId;
    begin(async s => {
      setRound(index, total);
      setMood('show');
      cast.rest();
      // The previous topic rests
      for (const ball of Object.values(balls.topics)) if (ball.group.visible && !offered.includes(ball.topic)) balls.toBowl(ball);
      await ballsOut(s, offered, pots);
      offered.forEach(t => balls.topics[t].setPot(pots[t]));
      setMood('think');
      const c = cast.find(chooserId);
      if (!c) {
        // A tap on a ball chooses it, too
        studio.onGrab = (x, y) => {
          const near = offered.map(topic => { const p = studio.toPage(balls.topics[topic].group.position); return { topic, d: Math.hypot(p.x - x, p.y - y) }; }).sort((a, b) => a.d - b.d)[0];
          if (near && near.d < 70) onCatch?.(near.topic);
        };
        const last = index === total - 1;
        await s.say(alone() ? (last ? 'solo-last' : pick(['pick-solo-1', 'pick-solo-2'] as const)) : index === 0 ? 'my-turn-1' : again ? 'again-me' : pick(['my-turn-2', 'my-turn-3'] as const));
        return;
      }
      cue.lit = c;
      cue.gaze = c.group.position;
      const name = chooser?.username;
      const [line, text] = again ? ['again-other', `${name}, the order turns around, so you go again!`] as const
        : pick([['their-turn-1', `${name}, you’re up next. What will it be?`], ['their-turn-2', `${name}, your pick! And don’t let the others know what you’re thinking.`], ['their-turn-3', `${name}, over to you. How brave are we feeling?`]] as const);
      await s.say(line, text);
      // The chooser weighs the topics
      for (;;) {
        for (const topic of shuffle(offered)) {
          const ball = balls.topics[topic];
          ball.look = true;
          studioFx.tick(random(-2, 2));
          await s.wait(800).finally(() => { ball.look = false; });
        }
      }
    });
  }

  function topicPicked(topic: Topic, byUserId: number | null, boost: number, pot: number) {
    const { index, total, topics: offered, pots } = view!.offer!;
    const ball = balls.topics[topic];
    begin(async s => {
      const big = pot >= HOT_POT;
      const c = cast.find(byUserId);
      const by = person(byUserId);
      look('juggle');
      if (!balls.isUp(topic)) balls.rise(ball);
      ball.setPot(pot);
      ball.tag.visible = true;
      studioFx.grab();
      host.feel(big ? 'wow' : 'joy', 1600);
      if (big) applause(0.5);
      if (boost) studioFx.streak();
      if (c) { cast.hop(c, 4.4); c.spin = Math.PI * 2; cue.lit = c; }
      // The ball comes close, and then flies into the big screen
      for (const other of offered) if (other !== topic) balls.toBowl(balls.topics[other]);
      balls.fly(ball, new THREE.Vector3(0, 3.3, studio.wide ? 1.9 : 2.6), 1.15);
      aside(byUserId === null ? s.say('too-slow', by || alone() ? undefined : 'Too slow! The bowl picks this one.')
        : boost ? s.say(by?.me ? 'boost-me' : 'boost-other', by?.me ? `You raise the stakes to ${pot}! I love it.` : `${by?.username} adds a boost of ${boost}!`)
          : s.remark(comment(pot, offered.map(t => pots[t]))));
      await s.wait(1_150);
      cue.lit = null;
      look('screen');
      studioFx.whoosh();
      balls.fly(ball, new THREE.Vector3(0, SCREEN.y, SCREEN.z + 0.4), 0.5, 7);
      await s.wait(480);
      balls.putAway();
      cue.shake = 0.5;
      cue.kick = 0.05;
      set.screen.wipe({ title: TOPIC_INFO[topic].name, big: true, sub: pot ? `Pot ${pot}` : 'The pot is empty' });
      setRound(index, total, topic, pot);
      studioFx.hit();
      await s.mention(`topic-${topic}`, LINE_MS[`topic-${topic}`]);
    });
  }

  function question(v: TriviaView) {
    const q = v.question!;
    const { clock } = q;
    aside(loadLine(voiceOf(q.text)));
    begin(async s => {
      balls.putAway();
      cast.rest();
      set.own.setLamp(isMine(v, myId));
      for (const id of v.answered) { const c = cast.find(id); if (c) cast.lock(c, true); }
      set.screen.wipe(questionScreen(q));
      setRound(q.index, q.total, q.topic, q.pot);
      look('screen');
      studioFx.whoosh();
      setMood('think');
      const fresh = clock.opensAt > performance.now();
      if (fresh) aside((async () => {
        await s.wait(350);
        await s.read(voiceOf(q.text), readingMs(q.text));
        for (const line of helpLines(q.kind, q.first, alone())) await s.say(line);
      })());
      await s.until(clock.opensAt);
      cue.answering = true;
      look('studio');
      await s.until(clock.endsAt - clock.timeMs * 0.3);
      setMood('hurry');
    });
  }

  function answered(v: TriviaView, userId: number) {
    const c = cast.find(userId);
    if (c) {
      cast.lock(c, true);
      c.lean = -0.12;
      cast.hop(c, 1.7);
      studioFx.other();
      return;
    }
    set.own.setLamp(true);
    studioFx.lock();
    // Somebody is still thinking
    if (v.room.players.some(p => p.connected && !v.answered.includes(p.userId))) aside(scene.wait(500).then(() => scene.remark(pick(['locked-1', 'locked-2', 'locked-3'] as const))));
  }

  // ---------- The reveal ----------
  function answerScreen(r: TriviaReveal): ScreenState {
    const shown = questionScreen(r);
    const { solution, options } = r;
    const picks = (list: string[], chose: (value: TriviaReveal['results'][number]['value'], i: number) => boolean) =>
      list.map((_, i) => (alone() ? [] : r.results.filter(x => x.value !== null && chose(x.value, i)).flatMap(x => person(x.userId) ?? [])));
    if (r.kind === 'number') {
      const guesses = r.results.flatMap(({ userId, value }) => { const who = person(userId); return who && typeof value === 'number' ? [{ who, value }] : []; });
      return { ...shown, answer: solution as number, guesses };
    }
    if (r.kind === 'trueFalse') return { ...shown, right: [solution ? 0 : 1], picks: picks(TRUE_FALSE, (value, i) => value === (i === 0)) };
    if (r.kind === 'order') {
      return { title: r.text, ranked: (solution as number[]).map((option, i) => ({ name: options![option]!, value: r.values ? formatNumber(r.values.numbers[i]!, r.values.format) : '' })) };
    }
    if (r.kind === 'pick') return { ...shown, right: solution as number[], picks: picks(options!, (value, i) => (value as number[]).includes(i)) };
    return { title: r.text, options: options!, right: [solution as number], picks: picks(options!, (value, i) => value === i) };
  }

  function verdict(r: TriviaReveal): [Line, string] {
    const mine = r.results.find(x => x.userId === myId);
    const right = r.results.filter(x => x.correct).length;
    // A list of things is easier to see on the big screen
    const answer = r.kind === 'order' || r.kind === 'pick' ? '' : answerText(r, r.solution);
    const told = answer && ` The right answer is ${r.kind === 'trueFalse' ? answer.toLowerCase() : answer.replace(/^(A|An|The) /, word => word.toLowerCase())}.`;
    const with_ = (line: Line, more: string): [Line, string] => [line, `${LINES[line]}${more}`];
    if (!mine) return with_('time-up', told);
    const gave = ` +${mine.points}`;
    if (r.kind === 'number' && mine.points > 0) {
      if (mine.correct) return with_('exact', gave);
      return with_(mine.closest && !alone() ? 'near' : 'partly', `${told}${gave}`);
    }
    if (mine.correct) return with_(right === r.results.length && right > 2 ? 'everybody-knew' : pick(['right-1', 'right-2', 'right-3'] as const), gave);
    if (mine.points > 0) return with_('partly', gave);
    if (!alone() && r.results.every(x => x.points === 0)) return with_('nobody-knew', told);
    if (mine.value === null) return with_('time-up', told);
    return with_(pick(['wrong-1', 'wrong-2'] as const), told);
  }

  function showResults(r: TriviaReveal) {
    for (const { userId, points, correct } of r.results) {
      const p = person(userId);
      if (!p) continue;
      p.score += points;
      const c = cast.find(userId);
      if (!c) continue;
      c.plate.redraw(p.score, points ? `+${points}` : '0');
      c.lean = points ? 0 : 0.3;
      if (points > 60) cast.hop(c, 3.2);
      if (correct) c.joy = performance.now() + 1500;
    }
    boards.redraw();
    const good = r.results.filter(x => x.points > 0).length;
    if (r.results.some(x => x.userId === myId && x.points > 0)) {
      studioFx.right();
      applause(0.6 + good / 20);
      host.feel('joy', 2600);
    } else {
      studioFx.wrong();
      studioFx.aah();
      host.feel('sad', 2600);
    }
  }

  async function openPot(s: Scene, r: TriviaReveal, at: (ms: number) => Promise<void>, steps: RevealSteps) {
    const ball = balls.topics[r.topic];
    const air = new THREE.Vector3(0, studio.wide ? 3.7 : 4, -0.7);
    let { size } = r.pot;
    ball.setPot(size);
    ball.group.position.set(0, SCREEN.y, SCREEN.z + 0.4);
    ball.group.visible = true;
    ball.tag.visible = true;
    balls.fly(ball, air, 1.35, 5);
    look('studio');
    set.screen.wipe({ title: `Pot ${size}`, big: true });
    cue.tense = true;
    const suspense = potSuspenseMs(alone());
    studioFx.roll(suspense - 100);
    const opens = steps.pot! + suspense;
    // A secret chip shows itself only when somebody wins the pot
    if (r.pot.secrets.length > 0) {
      await at(opens - 500);
      host.feel('wow', 3000);
      aside(s.say('secret-open', r.pot.secrets.length > 1 ? 'But wait! There are secret chips in this pot!' : undefined));
      for (const [i, { userId, value }] of r.pot.secrets.entries()) {
        await at(opens + SECRETS_FOUND_MS + i * SECRET_CHIP_MS - 750);
        await balls.toss(IN_BOWL, air, false);
        await s.wait(0);
        size += value;
        ball.setPot(size);
        studioFx.hit();
        cue.shake = 0.5;
        const who = person(userId);
        set.screen.wipe({ title: `Pot ${size}`, big: true, sub: `${who?.me ? 'Your' : `${who?.username ?? 'A'}’s`} secret +${value}` });
      }
    }
    await at(steps.prize!);
    cue.tense = false;
    givePot(s, r, ball, air, size);
  }

  function givePot(s: Scene, r: TriviaReveal, ball: (typeof balls.topics)[Topic], air: THREE.Vector3, size: number) {
    const takers = r.results.filter(x => x.pot > 0);
    const chooser = person(r.pot.chooserId);
    if (takers.length === 0) {
      const line = potLine(r.pot.outcome, r.last);
      const stays = line === 'pot-kept';
      set.screen.wipe({ title: alone() ? 'The pot is gone' : 'Nobody knew!', big: true, sub: stays ? 'The pot stays and keeps growing' : 'The bowl keeps the pot' });
      host.feel('sly', 2600);
      balls.toBowl(ball);
      studioFx.pop();
      aside(s.say(line, alone() ? 'This pot stays with me.' : undefined));
      return;
    }
    const gain = takers[0]!.pot;
    const mine = takers.some(x => x.userId === myId);
    const won = r.pot.outcome === 'won';
    balls.putAway();
    cue.shake = 0.7;
    cue.kick = 0.06;
    studioFx.hit();
    set.screen.wipe(won
      ? { title: mine ? 'The pot is yours!' : `${chooser?.username} wins the pot!`, big: true, sub: `+${gain}`, win: mine }
      : { title: 'Stolen!', big: true, sub: takers.length > 1 ? `+${gain} each` : `+${gain}`, win: mine });
    host.feel(won ? 'joy' : 'wow', 2200);
    const spots = takers.map(({ userId }) => { const c = cast.find(userId); return c ? cast.handOf(c) : studio.ownHand(); });
    aside(balls.throwLoot(air, spots).then(async () => {
      await s.wait(0);
      studioFx.grab();
      for (const { userId, pot } of takers) {
        const p = person(userId);
        if (p) p.score += pot;
        const c = cast.find(userId);
        if (c) { c.plate.redraw(c.who.score, `+${pot}`); celebrate(c, 1500); }
      }
      if (mine) { applause(); set.confetti.fire(studio.wide); }
      boards.redraw();
    }));
    const loser = cast.find(r.pot.chooserId);
    if (!won && loser) loser.lean = 0.35;
    const others = names(takers.map(x => x.userId));
    aside(won ? s.say(mine ? 'pot-mine' : 'pot-theirs', mine ? undefined : `${chooser?.username} wins the pot of ${size}!`)
      : mine ? s.say('pot-i-steal', takers.length > 1 ? `${others} steal the pot! +${gain} each.` : `You steal the pot! +${gain}`)
        : s.say('pot-stolen', `Oh dear, ${others} ${takers.length > 1 ? 'steal' : 'steals'} the pot!`));
  }

  async function standings(s: Scene) {
    const before = leader;
    look('board');
    cast.rest();
    await s.wait(600);
    studioFx.pop();
    await boards.update(1500);
    await s.wait(300);
    const first = findLeader();
    crown(first);
    if (!first || first.userId === before?.userId) return;
    studioFx.streak();
    applause(0.6);
    cue.wave = -8;
    const c = cast.find(first.userId);
    if (c) {
      closeUp(c);
      celebrate(c, 1500);
      await s.say('lead-new', `${first.username} takes the lead!`);
    } else {
      look('studio');
      host.feel('joy', 1500);
      await s.say('lead-me');
    }
  }

  function reveal(v: TriviaView) {
    const r = v.reveal!;
    const steps = stepsOf(r);
    begin(async s => {
      const at = (ms: number) => s.until(r.startedAt + ms);
      const state = answerScreen(r);
      balls.putAway();
      set.own.setLamp(false);
      cue.tense = true;
      setMood(null);
      look('screen');
      host.feel('sly', 1600);
      studioFx.roll(steps.answer - 100);
      if (r.kind === 'number' && !studio.calm) {
        // The guesses drop on the stick one by one, and the answer comes last
        const from = r.startedAt + steps.answer - 1500;
        await s.until(from);
        let dropped = 0;
        for (let k = 0; k < 1;) {
          k = Math.min(1, (performance.now() - from) / 1450);
          if (k * state.guesses!.length > dropped) studioFx.tick(dropped++);
          set.screen.set({ ...state, drop: k * 0.99 });
          await s.wait(16);
        }
      }
      await at(steps.answer);
      cue.tense = false;
      cue.shake = 0.8;
      cue.kick = 0.07;
      studioFx.hit();
      if (state.stick) set.screen.set(state); else set.screen.wipe(state);
      showResults(r);
      const [line, text] = verdict(r);
      await at(steps.answer + VERDICT_MS);
      aside(s.say(line, text));
      await at(steps.players);
      look('studio');
      if (steps.boost !== null) {
        await at(steps.boost);
        const own = r.boosts.find(b => b.userId === myId);
        const first = r.boosts[0]!;
        const five = (own ?? first).value >= 100;
        if (own) {
          studioFx.streak();
          set.confetti.fire(studio.wide);
          host.feel('wow', 2600);
          applause();
          aside(s.say(five ? 'streak-5' : 'streak-3', five ? `Five in a row! That is a boost of ${own.value}!` : `Three in a row! You earn a boost of ${own.value}. Use it on your own turn.`));
        } else {
          const c = cast.find(first.userId);
          if (c) { cue.gaze = c.group.position; cast.hop(c, 4); }
          aside(s.say(five ? 'streak-5' : 'streak-other', `${names(r.boosts.map(b => b.userId))}: ${five ? 'five' : 'three'} in a row! Watch out, that’s a boost.`));
        }
      }
      if (steps.pot !== null) {
        await at(steps.pot);
        cue.gaze = null;
        await openPot(s, r, at, steps);
      }
      if (steps.standings !== null) {
        await at(steps.standings);
        await standings(s);
      }
    });
  }

  // The answer of a question that was already shown, after joining in the middle of it
  function revealed(v: TriviaView) {
    begin(async s => {
      set.screen.set(answerScreen(v.reveal!));
      look('screen');
      setMood('show');
      await s.wait(2500);
      look('studio');
    });
  }

  function ends(v: TriviaView) {
    const { standings: list, newRecord } = v.over!;
    begin(async s => {
      for (const p of people) p.score = list.find(x => x.userId === p.userId)?.score ?? p.score;
      cast.rest();
      balls.putAway();
      setMood('show');
      cue.wave = -8;
      host.feel('wow', 5000);
      applause(1.3);
      set.confetti.fire(studio.wide);
      const mine = me();
      if (alone()) {
        set.screen.wipe({ title: `${mine?.score ?? 0} points`, big: true, sub: newRecord ? 'New record!' : 'Good night!', win: newRecord });
        look('studio');
        await s.say(newRecord ? 'solo-record' : 'solo-end');
        return;
      }
      const winners = list.filter(x => x.placement === 1);
      const [first] = winners;
      const tie = winners.length > 1;
      const won = winners.some(w => w.userId === myId);
      set.screen.wipe({ title: tie ? 'It’s a tie!' : won ? 'You win!' : `${first?.username} wins!`, big: true, sub: `${first?.score} points`, win: true });
      crown(findLeader());
      aside(boards.update(900));
      const c = tie ? undefined : cast.find(first?.userId ?? null);
      winners.forEach(w => { const winner = cast.find(w.userId); if (winner) { celebrate(winner, 5000); winner.spin = Math.PI * 4; } });
      if (c) closeUp(c); else look('studio');
      await s.say(tie ? 'win-tie' : won ? 'win-me' : 'win-other', tie || won ? undefined : `And the winner is ${first?.username}! What a night!`);
      await s.wait(300);
      cue.gaze = null;
      look('studio');
    });
  }

  // Behind the results and while the game is paused the studio only sways
  function rests(v: TriviaView) {
    hush();
    begin(async () => {
      balls.putAway();
      balls.emptyBowl();
      setMood(null);
      set.screen.set(v.phase === 'lobby' ? { title: 'Brain Bowl', big: true, win: true } : {});
      look('studio');
    });
  }

  // ---------- The events of the game ----------
  let onCatch: ((topic: Topic) => void) | null = null;
  const SCENES: Partial<Record<TriviaView['phase'], (v: TriviaView) => void>> = {
    lobby: rests, starting: opensShow, opening, order: orderOfTurns, chips, topic: topics, question, reveal: revealed, over: ends,
  };

  const listener: ShowListener = (event: ShowEvent, v, lateness) => {
    view = v;
    late = lateness;
    switch (event.type) {
      case 'people': takePeople(v, false); return;
      case 'paused': rests(v); return;
      case 'sync': {
        takePeople(v, true);
        cast.list().forEach(c => { c.up = 1; });
        host.enter(false);
        if (v.room.paused) { rests(v); return; }
        // The start of the show is not played twice
        if (v.phase === 'starting' && (!v.starting || v.starting === opened)) { rests(v); set.screen.set({ title: 'Brain Bowl', big: true, win: true }); return; }
        if (v.phase === 'topic' && v.offer?.picked) { rests(v); return; }
        SCENES[v.phase]?.(v);
        return;
      }
      case 'starting': takePeople(v, true); opensShow(v); return;
      case 'lobby': takePeople(v, true); rests(v); return;
      case 'opening': opening(v); return;
      case 'green': turnGreen(); return;
      case 'openingAnswered': case 'answered': answered(v, event.userId); return;
      case 'order': orderOfTurns(v); return;
      case 'chips': takePeople(v, true); chips(v); return;
      case 'chipDropped': chipDropped(event.userId, event.topic, event.pots); return;
      case 'chipHidden': chipHidden(event.userId); return;
      case 'topics': takePeople(v, true); topics(v); return;
      case 'chipsDone': return;
      case 'topicPicked':
        if (event.voice) aside(loadLine(event.voice));
        topicPicked(event.topic, event.byUserId, event.boost, event.pot); return;
      case 'question': question(v); return;
      case 'clue': {
        const clues = v.question!.clues!;
        studioFx.whoosh();
        set.screen.wipe(questionScreen(v.question!));
        aside(scene.say(clues.length > 2 ? 'clue-last' : 'clue-next'));
        return;
      }
      case 'reveal': reveal(v); return;
      case 'over': ends(v); return;
    }
  };

  // The lines are loaded in the order in which the first game needs them
  aside(loadLines(Object.keys(LINES)));

  return {
    listener,
    set onCatch(handler: ((topic: Topic) => void) | null) { onCatch = handler; },
    // The player looks down at the own podium, where a panel covers the bottom of the picture
    setDesk({ open, covered, left }: Desk) {
      atDesk = open;
      studio.setCovered(covered, left);
      look(base);
    },
    redraw: redrawFaces,
    stop() {
      run += 1;
      hush();
      setMood(null);
    },
  };
}

export type Show = ReturnType<typeof createShow>;
