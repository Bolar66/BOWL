import * as THREE from 'three';
import type { Line } from '../../../../shared/speech';
import { BALL_STICK, storyLine } from '../../../../shared/trivia';
import type { TriviaView } from '../../components/trivia/types';
import type { Crew } from '../crew';
import { nameOf } from '../screen';
import { setMood, studioFx } from '../sound';
import { openingText } from '../story';
import { aside } from '../talk';

// The start of the show, and the contest for the first turn

export function startScenes(crew: Crew) {
  const { studio, memory, people, person, alone, names, nameFor, begin, look, applause, celebrate, closeUp } = crew;
  const { cue, set, boards, host, balls, cast } = studio;

  function opensShow(v: TriviaView) {
    const { inMs, first } = v.starting ?? { inMs: 0, first: false };
    const quick = !first || alone();
    memory.opened = v.starting;
    memory.story = null;
    begin(async s => {
      memory.lastChooser = null;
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
      // It came from the server while the show opened
      if (memory.story) await s.say(storyLine(memory.story), openingText(memory.story, nameFor));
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

  return { opensShow, opening, turnGreen, orderOfTurns };
}
