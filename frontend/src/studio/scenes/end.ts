import type { TriviaView } from '../../components/trivia/types';
import type { Crew } from '../crew';
import { setMood } from '../sound';
import { closingText } from '../story';
import { aside } from '../talk';

// The end of the show, and the rest behind the lobby, the results and a pause

export function endScenes(crew: Crew) {
  const { studio, talk, myId, people, me, alone, nameFor, begin, look, findLeader, crown, applause, celebrate, closeUp } = crew;
  const { cue, set, boards, host, balls, cast } = studio;

  function ends(v: TriviaView) {
    const { standings: list, newRecord, story } = v.over!;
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
      await s.say(tie ? 'win-tie' : won ? 'win-me' : 'win-other', tie ? undefined : story ? closingText(story, nameFor) : won ? undefined : `And the winner is ${first?.username}! What a night!`);
      await s.wait(300);
      cue.gaze = null;
      look('studio');
    });
  }

  // Behind the results and while the game is paused the studio only sways
  function rests(v: TriviaView) {
    talk.hush();
    begin(async () => {
      balls.putAway();
      balls.emptyBowl();
      setMood(null);
      set.screen.set(v.phase === 'lobby' ? { title: 'Brain Bowl', big: true, win: true } : {});
      look('studio');
    });
  }

  return { ends, rests };
}
