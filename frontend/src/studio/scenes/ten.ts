import { voiceOf } from '../../../../shared/speech';
import { LIFT_MS, rulesOfTen, tableSteps, type Seat } from '../../../../shared/ten';
import type { ShowEvent, TriviaView } from '../../components/trivia/types';
import type { Crew } from '../crew';
import { pick } from '../parts';
import { loadLines, setMood, studioFx } from '../sound';
import { aside, type Scene } from '../talk';

// Ten Bowls: the turns around the table. The bowls themselves are in the panel (components/trivia/TenTable.tsx), and the
// big screen, the host and the audience live along.

type Table = NonNullable<TriviaView['table']>;
const readingMs = (text: string) => text.length * 60;
const MUCH = 60;

export function tenScenes(crew: Crew, standings: (s: Scene) => Promise<void>) {
  const { studio, myId, person, alone, begin, look, setRound, takePeople, applause } = crew;
  const { cue, set, boards, host, balls, cast } = studio;

  // The podiums show what everyone has collected at this table
  function showSeat({ userId, points, state }: Seat) {
    const c = cast.find(userId);
    if (!c) return;
    c.plate.redraw(c.who.score, state === 'out' ? '0' : points > 0 ? `+${points}` : undefined);
    c.lean = state === 'out' ? 0.35 : 0;
    cast.lock(c, state === 'safe');
  }
  const seatOf = (t: Table, userId: number) => t.seats.find(s => s.userId === userId);
  const found = (t: Table) => t.opened.filter(o => o.right).length;
  const tally = (t: Table) => ({ title: `${found(t)} of ${t.right} found`, sub: `The next one is worth ${t.worth}` });

  function dealt(v: TriviaView) {
    const t = v.table!;
    takePeople(v, true);
    aside(loadLines([voiceOf(t.text)]));
    begin(async s => {
      balls.putAway();
      set.own.setLamp(false);
      set.screen.wipe({ title: t.text });
      setRound(t.index, t.total, t.topic, null);
      look('screen');
      studioFx.whoosh();
      setMood('think');
      if (t.clock.opensAt > performance.now()) aside((async () => {
        await s.wait(350);
        await s.read(voiceOf(t.text), readingMs(t.text));
        if (t.first) for (const line of rulesOfTen(alone())) await s.say(line);
      })());
      await s.until(t.clock.opensAt);
      await waitForMove(s, t);
    });
  }

  async function waitForMove(s: Scene, t: Table) {
    const c = cast.find(t.turnId);
    cue.lit = c ?? null;
    cue.gaze = c?.group.position ?? null;
    cue.answering = true;
    set.screen.wipe(tally(t));
    look('studio');
    if (c) cast.hop(c, 2);
    else if (!alone()) studioFx.pop();
    setMood('think');
    await s.until(t.clock.endsAt - t.clock.timeMs * 0.3);
    setMood('hurry');
  }

  function moved(v: TriviaView) {
    const t = v.table!;
    const move = t.move!;
    const seat = seatOf(t, move.userId)!;
    const c = cast.find(move.userId);
    const mine = move.userId === myId;
    const who = person(move.userId);
    begin(async s => {
      cue.lit = c ?? null;
      if (move.option === null) {
        showSeat(seat);
        if (mine) set.own.setLamp(true);
        studioFx.lock();
        const late = move.kind === 'slow';
        set.screen.wipe({ title: late ? 'Time is up' : mine ? 'You stop' : `${who?.username ?? 'A player'} stops`, sub: move.points > 0 ? `${move.points} points are safe` : 'No points this time' });
        look('screen');
        if (late) aside(s.remark('time-up'));
        else if (move.points > 0) aside(s.remark(pick(['ten-stop-1', 'ten-stop-2'] as const)));
        return;
      }
      const title = t.options[move.option]!;
      cue.tense = true;
      set.screen.wipe({ title, big: true });
      look('screen');
      host.feel('sly', LIFT_MS);
      studioFx.roll(LIFT_MS - 100);
      await s.until(t.startedAt + LIFT_MS);
      cue.tense = false;
      cue.shake = 0.6;
      cue.kick = 0.05;
      studioFx.hit();
      showSeat(seat);
      if (move.kind === 'right') {
        set.screen.set({ title, big: true, sub: `+${move.points}`, win: true });
        studioFx.right();
        applause(0.4 + found(t) / 10);
        host.feel('joy', 1800);
        if (c) cast.hop(c, 3.4);
        aside(s.remark(pick(['ten-right-1', 'ten-right-2', 'ten-right-3'] as const)));
        return;
      }
      set.screen.set({ title, big: true, sub: move.points < 0 ? `−${-move.points}` : 'Wrong!', lose: true });
      studioFx.wrong();
      studioFx.aah();
      host.feel(move.points <= -MUCH ? 'wow' : 'sad', 2400);
      aside(s.remark(move.points === 0 ? 'ten-wrong-2' : move.points <= -MUCH ? 'ten-wrong-3' : 'ten-wrong-1'));
    });
  }

  function ended(v: TriviaView) {
    const t = v.table!;
    const { alone: solo, last, fact, explainMs } = t.over!;
    const steps = tableSteps({ alone: solo, last, letters: fact.length, explainMs });
    const at = (s: Scene, ms: number) => s.until(t.startedAt + ms);
    const all = found(t) === t.right;
    begin(async s => {
      setMood('show');
      // Only now: before this the name of the recording would tell something about the answers
      const explanation = steps.explain === null ? null : voiceOf(fact, 'e');
      if (explanation) aside(loadLines([explanation]));
      await at(s, steps.rest);
      for (const { userId, points } of t.seats) { const p = person(userId); if (p) p.score += points; }
      boards.redraw();
      studioFx.hit();
      set.screen.wipe({ title: `${found(t)} of ${t.right}`, big: true, sub: all ? 'Every one was found!' : 'found', win: all });
      look('screen');
      if (all) { applause(1.2); set.confetti.fire(studio.wide); host.feel('wow', 2600); }
      aside(s.say(all ? 'ten-all' : 'ten-rest'));
      if (explanation) {
        await at(s, steps.explain!);
        look('host');
        aside(s.read(explanation, explainMs));
      }
      if (steps.standings !== null) {
        await at(s, steps.standings);
        await standings(s);
      }
    });
  }

  return {
    table(v: TriviaView, what: (ShowEvent & { type: 'table' })['what']) {
      const t = v.table!;
      if (what === 'new') dealt(v);
      else if (what === 'move') moved(v);
      else if (what === 'over') ended(v);
      else begin(s => waitForMove(s, t));
    },
    // After joining in the middle of a table
    joined(v: TriviaView) {
      const t = v.table;
      if (!t) return;
      setRound(t.index, t.total, t.topic, null);
      t.seats.forEach(showSeat);
      set.own.setLamp(seatOf(t, myId)?.state === 'safe');
      begin(async s => {
        setMood(t.over ? 'show' : 'think');
        if (t.turnId === null) { set.screen.set(tally(t)); look('studio'); } else await waitForMove(s, t);
      });
    },
  };
}
