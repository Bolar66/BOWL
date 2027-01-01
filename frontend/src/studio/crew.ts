import type { Story, Topic } from '../../../shared/trivia';
import type { Desk } from '../components/trivia/TriviaStage';
import type { TriviaView } from '../components/trivia/types';
import { listNames } from '../constants/trivia';
import { byScore } from './boards';
import type { Contestant } from './contestants';
import type { View } from './cue';
import { loadFaces, type Person } from './screen';
import { studioFx } from './sound';
import type { Studio } from './studio';
import { aside, createTalk, type Scene } from './talk';

// What every scene of the show needs: who plays, where the player looks, who leads, and how a scene is started

export function createCrew(studio: Studio, bubble: HTMLElement, myId: number) {
  const { cue, set, boards, cast } = studio;
  const talk = createTalk(cue, bubble, studio.freshBubble);
  const people: Person[] = [];
  let leader: Person | null = null;

  const person = (userId: number | null) => people.find(p => p.userId === userId);
  const me = () => person(myId);
  const alone = () => people.length === 1;
  const names = (ids: readonly number[]) => listNames(ids.map(id => person(id)).filter(p => !!p).map(p => (p.me ? 'you' : p.username))).replace(/^y(?=ou)/, 'Y');

  // For a story: null is the player who is looking. Somebody may have left.
  const nameFor = (userId: number) => { const p = person(userId); return p?.me ? null : p?.username ?? 'somebody'; };

  // ---------- Where the player looks ----------
  let base: View = 'studio';
  let atDesk = false;
  function look(to: View) {
    base = to;
    cue.view = atDesk ? 'desk' : to;
  }
  // The player looks down at the own podium, where a panel covers the bottom of the picture
  function setDesk({ open, covered, left, table = false }: Desk) {
    atDesk = open;
    studio.setCovered(covered, left, table);
    look(base);
  }

  // ---------- A scene ----------
  let late = 0;
  // With a new scene everything that the last one may have left on is put off
  function begin(play: (s: Scene) => Promise<void>) {
    Object.assign(cue, { tense: false, gaze: null, lit: null, focus: null, answering: false, whirl: 0.8 });
    studio.onGrab = null;
    talk.begin(play, late);
  }

  // ---------- Players ----------
  const redrawFaces = () => {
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
      people.splice(0, people.length, ...players.map(({ userId, username, avatarEmoji, avatarColor, avatarImage, puppet }) => ({
        userId, username, avatarEmoji, avatarColor, avatarImage, puppet, me: userId === myId, score: v.shown[userId]?.score ?? 0, locked: false, boost: 0,
      })));
      cast.seat(people.filter(p => !p.me));
      loadFaces(people, redrawFaces);
      if (!alone()) aside(studio.prepare());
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
  const setRound = (index: number, total: number, topic: Topic | null = null, pot: number | null = 0) => boards.setInfo(`${index + 1}/${total}`, topic, pot);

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

  return {
    studio, talk, myId, people, person, me, alone, names, nameFor, look, setDesk, begin, redrawFaces, findLeader, crown, takePeople, setRound,
    applause, celebrate, closeUp,
    leader: () => leader,
    setLate(ms: number) { late = ms; },
    // What the scenes remember of each other: who chose last, and which start of a show has been played
    memory: { lastChooser: null as number | null, opened: null as TriviaView['starting'], story: null as Story | null },
    // The player chose a topic by tapping its ball
    onCatch: null as ((topic: Topic) => void) | null,
  };
}

export type Crew = ReturnType<typeof createCrew>;
