import * as THREE from 'three';
import { LINE_MS, type Line } from '../../../../shared/speech';
import type { Topic } from '../../../../shared/trivia';
import type { Pots, TriviaView } from '../../components/trivia/types';
import { HOT_POT, TOPIC_INFO } from '../../constants/trivia';
import type { Crew } from '../crew';
import { IN_BOWL } from '../host';
import { pick, random, shuffle } from '../parts';
import { setMood, studioFx } from '../sound';
import { SCREEN } from '../stageSet';
import { aside, type Scene } from '../talk';

// The topics with their pots: the chips are dropped, and somebody chooses

export function topicsScenes(crew: Crew) {
  const { studio, talk, memory, myId, person, alone, begin, look, setRound, applause } = crew;
  const { cue, set, host, balls, cast } = studio;
  let lastComment: Line | null = null;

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

  function chips(v: TriviaView) {
    const { index, total, topics, pots, explain, earned } = v.chips!;
    begin(async s => {
      setRound(index, total);
      setMood('show');
      cast.rest();
      const out = ballsOut(s, topics, pots);
      // The host talks at the same time. If the scene is cut then, nobody is waiting for the balls yet.
      aside(out);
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
    aside(balls.toss(c ? cast.throwFrom(c) : studio.ownHand(), ball.group.position, true).then(() => {
      ball.setPot(pots[topic]);
      studioFx.grab();
      setTimeout(() => { ball.look = false; }, 420);
    }));
  }
  function chipHidden(userId: number) {
    const c = cast.find(userId);
    if (c) cast.hop(c, 3);
    aside(balls.toss(c ? cast.throwFrom(c) : studio.ownHand(), IN_BOWL, false).then(() => { host.squeeze(2.4); studioFx.tick(-6); }));
    if (!c || talk.isSpeaking()) return;
    host.feel('sly', 2400);
    aside(talk.scene().remark(pick(['secret-1', 'secret-2'] as const), `${c.who.username} hid a chip. Where did it go?`));
  }

  function topics(v: TriviaView) {
    const { index, total, topics: offered, pots, chooserId } = v.offer!;
    const chooser = person(chooserId);
    const again = memory.lastChooser === chooserId;
    memory.lastChooser = chooserId;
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
          if (near && near.d < 70) crew.onCatch?.(near.topic);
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

  function topicPicked(v: TriviaView, topic: Topic, byUserId: number | null, boost: number, pot: number) {
    const { index, total, topics: offered, pots } = v.offer!;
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

  return { chips, chipDropped, chipHidden, topics, topicPicked };
}
