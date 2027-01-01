import type { Topic, TriviaGame } from '../../../shared/trivia';
import type { ShowEvent, ShowListener, TriviaView } from '../components/trivia/types';
import { createCrew } from './crew';
import { linesFor } from './lines';
import { HOST_ID } from '../../../shared/trivia';
import { endScenes } from './scenes/end';
import { questionScenes } from './scenes/question';
import { revealScenes } from './scenes/reveal';
import { startScenes } from './scenes/start';
import { tenScenes } from './scenes/ten';
import { topicsScenes } from './scenes/topics';
import { loadLines, setMood } from './sound';
import type { Studio } from './studio';
import { aside } from './talk';

// The director of the show: what the host says and does, where the camera looks and what is on the big screen. The server
// decides what happens and when, and each of its messages starts a scene (scenes/).

export function createShow(studio: Studio, bubble: HTMLElement, myId: number) {
  const { set, host, cast, throwing } = studio;
  const crew = createCrew(studio, bubble, myId);
  const { takePeople } = crew;
  const start = startScenes(crew);
  const topics = topicsScenes(crew);
  const question = questionScenes(crew);
  const reveal = revealScenes(crew);
  const ten = tenScenes(crew, reveal.standings);
  const end = endScenes(crew);

  const SCENES: Partial<Record<TriviaView['phase'], (v: TriviaView) => void>> = {
    lobby: end.rests, starting: start.opensShow, opening: start.opening, order: start.orderOfTurns, chips: topics.chips, topic: topics.topics,
    question: question.question, reveal: reveal.revealed, ten: ten.joined, over: end.ends,
  };

  let loading: TriviaGame | null = null;
  const listener: ShowListener = (event: ShowEvent, v, lateness) => {
    crew.setLate(lateness);
    // The host of the room may choose the other game, which has its own lines
    if (loading !== v.room.settings.game) {
      loading = v.room.settings.game;
      aside(loadLines(linesFor(v.room.solo, v.room.settings.game)));
    }
    switch (event.type) {
      case 'people': takePeople(v, false); return;
      case 'paused': end.rests(v); return;
      case 'sync': {
        takePeople(v, true);
        cast.list().forEach(c => { c.up = 1; });
        host.enter(false);
        if (v.room.paused) { end.rests(v); return; }
        // The start of the show is not played twice
        if (v.phase === 'starting' && (!v.starting || v.starting === crew.memory.opened)) { end.rests(v); set.screen.set({ title: 'Brain Bowl', big: true, win: true }); return; }
        if (v.phase === 'topic' && v.offer?.picked) { end.rests(v); return; }
        SCENES[v.phase]?.(v);
        return;
      }
      case 'story': crew.memory.story = v.starting?.story ?? null; return;
      case 'starting': takePeople(v, true); start.opensShow(v); return;
      case 'lobby': takePeople(v, true); end.rests(v); return;
      case 'opening': start.opening(v); return;
      case 'green': start.turnGreen(); return;
      case 'openingAnswered': case 'answered': question.answered(v, event.userId); return;
      case 'order': start.orderOfTurns(v); return;
      case 'chips': takePeople(v, true); topics.chips(v); return;
      case 'chipDropped': topics.chipDropped(event.userId, event.topic, event.pots); return;
      case 'chipHidden': topics.chipHidden(event.userId); return;
      case 'topics': takePeople(v, true); topics.topics(v); return;
      case 'chipsDone': return;
      case 'thrown': {
        const thrower = cast.find(event.from);
        const target = event.to === HOST_ID ? 'host' : event.to === myId ? null : cast.find(event.to);
        if (target !== undefined) throwing.fling(thrower ? cast.throwFrom(thrower) : studio.ownHand(), target, event.what);
        return;
      }
      case 'topicPicked':
        if (event.voice) aside(loadLines([event.voice]));
        topics.topicPicked(v, event.topic, event.byUserId, event.boost, event.pot); return;
      case 'question': question.question(v); return;
      case 'clue': question.clue(v); return;
      case 'reveal': reveal.reveal(v); return;
      case 'table': ten.table(v, event.what); return;
      case 'over': end.ends(v); return;
    }
  };

  return {
    listener,
    set onCatch(handler: ((topic: Topic) => void) | null) { crew.onCatch = handler; },
    setDesk: crew.setDesk,
    redraw: crew.redrawFaces,
    stop() {
      crew.talk.stop();
      setMood(null);
    },
  };
}

export type Show = ReturnType<typeof createShow>;
