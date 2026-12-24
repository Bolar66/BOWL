import * as THREE from 'three';
import { voiceOf } from '../../../../shared/speech';
import { potLine, potSuspenseMs, SECRETS_FOUND_MS, SECRET_CHIP_MS, VERDICT_MS, type RevealSteps, type Topic } from '../../../../shared/trivia';
import { stepsOf } from '../../components/trivia/revealTiming';
import type { TriviaReveal, TriviaView } from '../../components/trivia/types';
import { answerScreen, verdict } from '../answers';
import type { Crew } from '../crew';
import { IN_BOWL } from '../host';
import { loadLines, setMood, studioFx } from '../sound';
import { SCREEN } from '../stageSet';
import { aside, type Scene } from '../talk';

// The right answer, the points, the pot and the standings

export function revealScenes(crew: Crew) {
  const { studio, myId, people, person, alone, names, begin, look, findLeader, crown, applause, celebrate, closeUp } = crew;
  const { cue, set, boards, host, balls, cast } = studio;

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
    const before = crew.leader();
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
      const state = answerScreen(r, people);
      balls.putAway();
      set.own.setLamp(false);
      // Only now: before the answers are in, the name of the recording would tell what the answer is
      const explanation = r.fact && steps.explain !== null ? voiceOf(r.fact, 'e') : null;
      if (explanation) aside(loadLines([explanation]));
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
      const [line, text] = verdict(r, myId, alone());
      await at(steps.answer + VERDICT_MS);
      aside(s.say(line, text));
      if (explanation) {
        await at(steps.explain!);
        look('host');
        aside(s.read(explanation, r.explainMs));
      }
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
      set.screen.set(answerScreen(v.reveal!, people));
      look('screen');
      setMood('show');
      await s.wait(2500);
      look('studio');
    });
  }

  return { reveal, revealed, standings };
}
