import { helpLines, voiceOf } from '../../../../shared/speech';
import type { TriviaView } from '../../components/trivia/types';
import { questionScreen } from '../answers';
import type { Crew } from '../crew';
import { pick } from '../parts';
import { loadLines, setMood, studioFx } from '../sound';
import { aside } from '../talk';

// A question whose recording is not known here
const readingMs = (text: string) => text.length * 60;
const isMine = (view: TriviaView, myId: number) => view.answered.includes(myId) || view.myAnswer !== null;

// A question on the big screen, and the answers that are locked in

export function questionScenes(crew: Crew) {
  const { studio, talk, myId, alone, begin, look, setRound } = crew;
  const { cue, set, balls, cast } = studio;

  function question(v: TriviaView) {
    const q = v.question!;
    const { clock } = q;
    aside(loadLines([voiceOf(q.text)]));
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
    if (v.room.players.some(p => p.connected && !v.answered.includes(p.userId))) aside(talk.scene().wait(500).then(() => talk.scene().remark(pick(['locked-1', 'locked-2', 'locked-3'] as const))));
  }

  function clue(v: TriviaView) {
    studioFx.whoosh();
    set.screen.wipe(questionScreen(v.question!));
    aside(talk.scene().say(v.question!.clues!.length > 2 ? 'clue-last' : 'clue-next'));
  }

  return { question, answered, clue };
}
