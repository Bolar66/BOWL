import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { voiceOf } from '../../../shared/speech';
import { LIFT_MS, tableSteps, type TableMove } from '../../../shared/ten';
import type { AnswerValue, QuestionKind, TriviaGame } from '../../../shared/trivia';
import type { Pots, ShowEvent, TriviaQuestion, TriviaReveal, TriviaResult, TriviaView } from '../../src/components/trivia/types';
import { stepsOf } from '../../src/components/trivia/revealTiming';
import { answerScreen, questionScreen, verdict } from '../../src/studio/answers';
import { LINES, linesFor } from '../../src/studio/lines';
import { createShow } from '../../src/studio/show';
import type { Person } from '../../src/studio/screen';
import { fakeStudio } from './fakeStudio';

// What the host said, and the mood of the music
const sound = vi.hoisted(() => ({ said: [] as string[], loaded: [] as string[], asked: [] as string[], mood: null as string | null }));
vi.mock('../../src/studio/sound', () => ({
  speak: async (file: string) => { sound.said.push(file); return 800; },
  stopSpeaking: () => {}, loadLines: async (files: string[]) => { sound.asked.push(...files); if (files.length > 1) sound.loaded = files; },
  setMood: (mood: string | null) => { sound.mood = mood; },
  studioFx: new Proxy({}, { get: () => () => {} }),
}));

const VILLE = 1;
const AINO = 2;
const player = (userId: number, username: string) => ({ userId, username, connected: true, score: 0, streak: 0, boost: 0, secrets: 3, answered: false });
const POTS: Pots = { finland: 40, world: 60, history: 0, science: 100, culture: 20, sport: 80, food: 0 };

function viewOf(change: Partial<TriviaView> = {}, players = [player(VILLE, 'Ville'), player(AINO, 'Aino')]): TriviaView {
  return {
    room: { roomCode: 'ABCD', hostId: VILLE, solo: players.length === 1, phase: 'lobby', settings: { game: 'pots', count: 10, explain: true }, players, paused: null },
    phase: 'lobby', starting: null, opening: null, chips: null, offer: null, question: null, reveal: null, table: null, over: null,
    hand: { secrets: [20, 40, 60], hidden: [] }, myAnswer: null, answered: [],
    shown: Object.fromEntries(players.map(p => [p.userId, { score: p.score, streak: 0, boost: 0 }])), ...change,
  };
}
const clock = (inMs: number, timeMs: number) => ({ opensAt: performance.now() + inMs, endsAt: performance.now() + inMs + timeMs, timeMs });

const QUESTION: TriviaQuestion = {
  index: 0, total: 10, topic: 'world', kind: 'choice', first: true, text: 'A question', options: ['a', 'b', 'c', 'd'], stick: null, ends: null, clues: null,
  pot: 60, chooserId: VILLE, timeMs: 15_000, remainingMs: 17_000,
};
const result = (userId: number, value: AnswerValue | null, points: number, more: Partial<TriviaResult> = {}): TriviaResult =>
  ({ userId, value, points, bonus: 0, correct: points > 0, closest: false, pot: 0, ...more });
const REVEAL: TriviaReveal = {
  index: 0, topic: 'world', kind: 'choice', text: 'A question', options: ['a', 'b', 'c', 'd'], stick: null, ends: null, clues: null, solution: 1, values: null,
  fact: null, sources: [], pot: { size: 60, chooserId: VILLE, outcome: 'stolen', secrets: [] }, boosts: [], alone: false, last: false, explainMs: 0, nextInMs: 9_000, elapsedMs: 0,
  results: [result(VILLE, 0, 0), result(AINO, 1, 140, { pot: 60 })],
};

let fake: ReturnType<typeof fakeStudio>;
let bubble: HTMLElement;
let show: ReturnType<typeof createShow>;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let alone = false;
let game: TriviaGame = 'pots';
const tell = (event: ShowEvent, view: TriviaView, late = 0) => { alone = view.room.solo; game = view.room.settings.game; show.listener(event, view, late); };
const lastTitle = () => fake.titles().at(-1);

beforeEach(() => {
  vi.useFakeTimers();
  sound.said.length = 0;
  sound.asked.length = 0;
  fake = fakeStudio();
  bubble = document.createElement('div');
  show = createShow(fake.studio, bubble, VILLE);
  tell({ type: 'sync' }, viewOf());
});
afterEach(() => {
  show.stop();
  vi.useRealTimers();
  // Whatever the host says has been loaded beforehand for this kind of a game
  const loaded: string[] = linesFor(alone, game);
  expect(sound.said.filter(line => !/^[qe]\//.test(line) && !loaded.includes(line))).toEqual([]);
});

describe('the show', () => {
  it('loads only the lines that this kind of a game needs', () => {
    expect(sound.loaded).toEqual(linesFor(false));
    expect(linesFor(false)).toContain('chips-first');
    expect(linesFor(false)).not.toContain('solo-start');
    expect(linesFor(true)).toContain('solo-start');
    expect(linesFor(true)).not.toContain('chips-first');
    expect(linesFor(true).length).toBeLessThan(Object.keys(LINES).length * 0.6);
  });

  it('starts with a welcome, and does not play the same start twice', async () => {
    const starting = { inMs: 9_000, first: true };
    const view = viewOf({ phase: 'starting', starting });
    tell({ type: 'starting' }, view);
    expect(fake.cue.tense).toBe(true);
    await pass(9_000);
    expect(sound.said).toEqual(['welcome']);
    // The connection was lost for a moment
    tell({ type: 'sync' }, view);
    await pass(9_000);
    expect(sound.said).toEqual(['welcome']);
    expect(lastTitle()).toBe('Brain Bowl');
  });

  it('the host reads the explanation after the verdict, and its recording is not asked for before the answers are in', async () => {
    const fact = 'It is a good answer.';
    const name = voiceOf(fact, 'e');
    tell({ type: 'question' }, viewOf({ phase: 'question', question: { ...QUESTION, clock: clock(2_000, 15_000) } as TriviaView['question'] }));
    await pass(3_000);
    expect(sound.asked).not.toContain(name);
    const reveal = { ...REVEAL, fact, explainMs: 4_000, startedAt: performance.now() } as TriviaView['reveal'];
    tell({ type: 'reveal' }, viewOf({ phase: 'reveal', reveal }));
    expect(sound.asked).toContain(name);
    await pass(5_000);
    expect(sound.said).not.toContain(name);
    await pass(3_000);
    expect(sound.said.at(-1)).toBe(name);
  });

  it('the host tells what the notes say about the players, and what the win means', async () => {
    const starting = { inMs: 13_000, first: false };
    tell({ type: 'starting' }, viewOf({ phase: 'starting', starting }));
    await pass(1_000);
    tell({ type: 'story' }, viewOf({ phase: 'starting', starting: { ...starting, story: { kind: 'streak', winnerId: AINO, loserId: VILLE, count: 4 } } }));
    await pass(9_000);
    expect(sound.said).toEqual(['welcome-back', 'story-rivals']);
    expect(bubble.textContent).toBe('Aino has beaten you four times in a row. What about tonight?');
    const standings = [{ ...player(VILLE, 'Ville'), placement: 1, score: 300 }, { ...player(AINO, 'Aino'), placement: 2, score: 200 }];
    tell({ type: 'over' }, viewOf({ phase: 'over', over: { standings, summary: [], count: 10, newRecord: false, previousBest: null, story: { kind: 'revenge', winnerId: VILLE, loserId: AINO, count: 4 } } as unknown as TriviaView['over'] }));
    await pass(2_000);
    expect(sound.said.at(-1)).toBe('win-me');
    expect(bubble.textContent).toBe('You win! At last, after four defeats in a row against Aino!');
    // The story of one show is not told in the next one
    sound.said.length = 0;
    tell({ type: 'starting' }, viewOf({ phase: 'starting', starting: { ...starting } }));
    await pass(9_000);
    expect(sound.said).toEqual(['welcome-back']);
  });

  it('things fly to the other players, to the host and to the player, but not to somebody who is not there', () => {
    tell({ type: 'thrown', from: VILLE, to: AINO, what: 'tomato' }, viewOf());
    tell({ type: 'thrown', from: AINO, to: 0, what: 'rose' }, viewOf());
    tell({ type: 'thrown', from: AINO, to: VILLE, what: 'confetti' }, viewOf());
    tell({ type: 'thrown', from: AINO, to: 77, what: 'tomato' }, viewOf());
    expect(fake.thrown).toEqual([
      { target: expect.objectContaining({ who: expect.objectContaining({ userId: AINO }) }), what: 'tomato' }, { target: 'host', what: 'rose' }, { target: null, what: 'confetti' },
    ]);
  });

  it('the player who chooses may tap a ball, and the others see who is choosing', async () => {
    const caught: string[] = [];
    show.onCatch = topic => { caught.push(topic); };
    const offer = { index: 0, total: 10, topics: ['world', 'history', 'sport'] as const, pots: POTS, chooserId: VILLE, picked: null, timeMs: 20_000, remainingMs: 20_000, clock: clock(0, 20_000) };
    tell({ type: 'topics' }, viewOf({ phase: 'topic', offer: { ...offer, topics: [...offer.topics] } }));
    await pass(3_000);
    expect([...fake.up]).toEqual(['world', 'history', 'sport']);
    expect(fake.topics.sport!.pot).toBe(80);
    expect(sound.said).toEqual(['my-turn-1']);
    fake.topics.world!.group.position.set(300, 0, 0);
    fake.topics.sport!.group.position.set(600, 0, 0);
    fake.studio.onGrab!(310, 5);
    fake.studio.onGrab!(450, 5);
    expect(caught).toEqual(['world']);

    tell({ type: 'topics' }, viewOf({ phase: 'topic', offer: { ...offer, topics: [...offer.topics], index: 1, chooserId: AINO } }));
    expect(fake.studio.onGrab).toBeNull();
    await pass(1_500);
    expect(bubble.textContent).toContain('Aino');
    expect(fake.cue.lit?.who.username).toBe('Aino');
  });

  it('reads the question, opens the answers on time and hurries at the end', async () => {
    tell({ type: 'question' }, viewOf({ phase: 'question', question: { ...QUESTION, clock: clock(2_000, 10_000) } }));
    expect(lastTitle()).toBe('A question');
    await pass(1_900);
    expect([fake.cue.view, fake.cue.answering]).toEqual(['screen', false]);
    await pass(200);
    expect([fake.cue.view, fake.cue.answering, sound.mood]).toEqual(['studio', true, 'think']);
    await pass(7_000);
    expect(sound.mood).toBe('hurry');
  });

  it('a stolen pot: the points, the pot and the new leader come in this order', async () => {
    const steps = stepsOf(REVEAL);
    tell({ type: 'reveal' }, viewOf({ phase: 'reveal', reveal: { ...REVEAL, startedAt: performance.now() } }));
    await pass(steps.answer - 50);
    expect(fake.screens.some(s => s.right)).toBe(false);
    await pass(100);
    expect(fake.screens.at(-1)).toMatchObject({ right: [1], picks: [[expect.objectContaining({ username: 'Ville' })], [expect.objectContaining({ username: 'Aino' })], [], []] });
    await pass(steps.prize! - steps.answer - 100);
    expect(lastTitle()).toBe('Pot 60');
    await pass(100);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'Stolen!', sub: '+60', win: false });
    await pass(steps.end - steps.prize!);
    expect(fake.crowned.at(-1)).toMatchObject({ username: 'Aino', score: 200 });
    expect(sound.said).toEqual([expect.stringMatching(/^wrong-/), 'pot-stolen', 'lead-new']);
  });

  it('a device that got the message late shows the answer at the same moment as the others', async () => {
    const startedAt = performance.now() - 1_000;
    tell({ type: 'reveal' }, viewOf({ phase: 'reveal', reveal: { ...REVEAL, startedAt } }), 1_000);
    await pass(stepsOf(REVEAL).answer - 1_000 + 20);
    expect(fake.screens.at(-1)!.right).toEqual([1]);
  });

  it('secret chips are found in the pot before it is given', async () => {
    const pot = { size: 60, chooserId: VILLE, outcome: 'won' as const, secrets: [{ userId: AINO, value: 40 }, { userId: VILLE, value: 20 }] };
    const reveal = { ...REVEAL, pot, results: [result(VILLE, 1, 100, { pot: 120 }), result(AINO, 0, 0)] };
    tell({ type: 'reveal' }, viewOf({ phase: 'reveal', reveal: { ...reveal, startedAt: performance.now() } }));
    await pass(stepsOf(reveal).prize! + 500);
    expect(fake.titles().slice(-4)).toEqual(['Pot 60', 'Pot 100', 'Pot 120', 'The pot is yours!']);
    expect(fake.screens.filter(s => s.sub?.includes('secret')).map(s => s.sub)).toEqual(['Aino’s secret +40', 'Your secret +20']);
  });

  it('a pause stops the host, and the game goes on from the state', async () => {
    const view = viewOf({ phase: 'question', question: { ...QUESTION, clock: clock(3_000, 10_000) } });
    tell({ type: 'question' }, view);
    await pass(600);
    tell({ type: 'paused' }, { ...view, room: { ...view.room, paused: { byName: 'Aino', ready: [], total: 2, goOnInMs: null } } });
    const said = sound.said.length;
    await pass(20_000);
    expect(sound.said).toHaveLength(said);
    expect([fake.cue.answering, sound.mood]).toEqual([false, null]);
    tell({ type: 'sync' }, { ...view, question: { ...QUESTION, clock: clock(-100, 8_000) } });
    await pass(100);
    expect([lastTitle(), fake.cue.answering]).toEqual(['A question', true]);
  });

  it('ends with the winner', async () => {
    const standing = (userId: number, username: string, score: number, placement: number) => ({ userId, username, score, placement, correct: 5, closest: 0, bestTopic: null });
    const over = { standings: [standing(AINO, 'Aino', 900, 1), standing(VILLE, 'Ville', 700, 2)], summary: [], count: 10, newRecord: false, previousBest: null, story: null };
    tell({ type: 'over' }, viewOf({ phase: 'over', over }));
    await pass(3_000);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'Aino wins!', sub: '900 points' });
    expect(sound.said).toEqual(['win-other']);
  });

  // The events of a game in order, except the start, the topics, the question and the answer, which the other tests play
  function allEvents(): [ShowEvent, Partial<TriviaView>][] {
    const opening = (kind: 'guess' | 'buzzer' | 'luck', order: boolean) => ({
      kind, balls: 12, green: false, answered: [], introMs: 5_000, lookMs: 3_000, timeMs: 9_000, remainingMs: 14_000, clock: clock(5_000, 9_000),
      order: order ? [{ userId: AINO, value: kind === 'luck' ? null : 11 }, { userId: VILLE, value: kind === 'buzzer' ? -1 : null }] : null,
    });
    const chips = { index: 1, total: 10, topics: ['world' as const, 'food' as const], pots: POTS, secret: true, hid: [], done: [], timeMs: 9_000, remainingMs: 9_000, clock: clock(0, 9_000) };
    return [
      ...(['guess', 'buzzer', 'luck'] as const).flatMap((kind): [ShowEvent, Partial<TriviaView>][] => [
        [{ type: 'opening' }, { phase: 'opening', opening: opening(kind, false) }], [{ type: 'green' }, { phase: 'opening', opening: opening(kind, false) }],
        [{ type: 'openingAnswered', userId: AINO }, { phase: 'opening' }], [{ type: 'order' }, { phase: 'order', opening: opening(kind, true) }],
      ]),
      ...(['rules', 'secret', null] as const).map((explain): [ShowEvent, Partial<TriviaView>] =>
        [{ type: 'chips' }, { phase: 'chips', chips: { ...chips, explain, earned: [{ userId: AINO, value: 60, reason: 'last' }] } }]),
      [{ type: 'chipDropped', userId: AINO, topic: 'world', value: 60, pots: POTS }, { phase: 'chips' }],
      [{ type: 'chipHidden', userId: AINO }, { phase: 'chips' }], [{ type: 'chipsDone', userId: AINO }, { phase: 'chips' }],
      [{ type: 'topicPicked', topic: 'world', byUserId: AINO, boost: 60, pot: 120 }, { phase: 'topic', offer: { ...chips, chooserId: AINO, picked: 'world' } }],
      [{ type: 'topicPicked', topic: 'food', byUserId: null, boost: 0, pot: 0 }, { phase: 'topic', offer: { ...chips, chooserId: AINO, picked: 'food' } }],
      [{ type: 'clue' }, { phase: 'question', question: { ...QUESTION, kind: 'clues', clues: ['one', 'two'], clock: clock(0, 9_000) } }],
      [{ type: 'answered', userId: VILLE }, { phase: 'question' }], [{ type: 'people' }, {}], [{ type: 'lobby' }, {}],
    ];
  }

  it('every event of the game can be played without an error', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const [event, change] of allEvents()) { tell(event, viewOf(change)); await pass(event.type === 'order' ? 9_000 : 2_500); }
    for (const phase of ['lobby', 'starting', 'question', 'reveal'] as const) {
      tell({ type: 'sync' }, viewOf({ phase, starting: null, question: { ...QUESTION, clock: clock(0, 5_000) }, reveal: { ...REVEAL, startedAt: performance.now() } }));
      await pass(3_000);
    }
    expect(error.mock.calls).toEqual([]);
    error.mockRestore();
  });

  // The browser counts an uncaught rejection as a fault (monitoring/faults.ts)
  it('a scene may be cut at any moment', async () => {
    const uncaught = vi.fn();
    process.on('unhandledRejection', uncaught);
    for (const after of [0, 200, 500, 900, 1_500]) {
      for (const [event, change] of allEvents()) { tell(event, viewOf(change)); await pass(after); }
      tell({ type: 'question' }, viewOf({ phase: 'question', question: { ...QUESTION, clock: clock(2_000, 15_000) } }));
      await pass(after);
      tell({ type: 'reveal' }, viewOf({ phase: 'reveal', reveal: { ...REVEAL, startedAt: performance.now() } }));
      await pass(after);
    }
    tell({ type: 'lobby' }, viewOf());
    await pass(3_000);
    expect(uncaught.mock.calls).toEqual([]);
    process.off('unhandledRejection', uncaught);
  });
});

describe('the show at a table of Ten Bowls', () => {
  type Table = NonNullable<TriviaView['table']>;
  const over = { id: 'ten-food-japan', solution: [0, 1], fact: 'Pho is from Vietnam.', sources: [], alone: false, last: false, explainMs: 0, nextInMs: 9_000, elapsedMs: 0 };
  const steps = tableSteps({ alone: false, last: false, letters: over.fact.length, explainMs: 2_000 });
  function tableView(change: Partial<Table> = {}, players = [player(VILLE, 'Ville'), player(AINO, 'Aino')]): TriviaView {
    const view = viewOf({}, players);
    return {
      ...view, phase: 'ten', room: { ...view.room, phase: 'ten', settings: { ...view.room.settings, game: 'ten', count: 3 } },
      table: {
        index: 0, total: 3, topic: 'food', text: 'Which of these foods are Japanese?', options: ['Udon', 'Ramen', 'Pho'], right: 2, opened: [], first: false, turn: 1, turnId: VILLE, worth: 20, move: null, over: null,
        seats: players.map(p => ({ userId: p.userId, points: 0, state: 'in' as const })), timeMs: 20_000, remainingMs: 20_000, clock: clock(0, 20_000), startedAt: performance.now(), ...change,
      },
    };
  }
  const moved = (move: TableMove, right: boolean) => tableView({ turnId: null, move, opened: move.option === null ? [] : [{ option: move.option, right, userId: move.userId }] });

  it('the host reads the question, and the rules at the first table', async () => {
    tell({ type: 'table', what: 'new' }, tableView({ first: true, clock: clock(16_000, 25_000) }));
    await pass(15_000);
    expect(sound.said).toEqual([voiceOf('Which of these foods are Japanese?'), 'ten-rules-1', 'ten-rules-2']);
    expect(lastTitle()).toBe('Which of these foods are Japanese?');
    await pass(1_500);
    expect(lastTitle()).toBe('0 of 2 found');
    // The last third of the time
    await pass(20_000);
    expect(sound.mood).toBe('hurry');
  });

  it('the big screen tells only after a moment whether the answer was right', async () => {
    tell({ type: 'table', what: 'move' }, moved({ kind: 'right', userId: AINO, option: 0, points: 20 }, true));
    await pass(LIFT_MS - 100);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'Udon' });
    expect(fake.screens.at(-1)).not.toHaveProperty('win');
    await pass(200);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'Udon', win: true, sub: '+20' });
    tell({ type: 'table', what: 'move' }, moved({ kind: 'wrong', userId: AINO, option: 2, points: -90 }, false));
    await pass(LIFT_MS + 100);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'Pho', lose: true, sub: '−90' });
    expect(sound.said.at(-1)).toBe('ten-wrong-3');
  });

  it('stopping, and running out of time', async () => {
    tell({ type: 'table', what: 'move' }, moved({ kind: 'stop', userId: VILLE, option: null, points: 50 }, false));
    await pass(300);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'You stop', sub: '50 points are safe' });
    expect(sound.said.at(-1)).toMatch(/^ten-stop-/);
    // The host finishes the sentence
    await pass(3_000);
    tell({ type: 'table', what: 'move' }, moved({ kind: 'slow', userId: AINO, option: null, points: 0 }, false));
    await pass(300);
    expect(fake.screens.at(-1)).toMatchObject({ title: 'Time is up', sub: 'No points this time' });
    expect(sound.said.at(-1)).toBe('time-up');
  });

  it('at the end the points are counted, and the explanation is asked for only then', async () => {
    tell({ type: 'table', what: 'new' }, tableView());
    await pass(2_000);
    expect(sound.asked.filter(file => file.startsWith('e/'))).toEqual([]);
    tell({ type: 'table', what: 'over' }, tableView({
      turnId: null, opened: [{ option: 0, right: true, userId: VILLE }, { option: 1, right: true, userId: AINO }],
      seats: [{ userId: VILLE, points: 20, state: 'safe' }, { userId: AINO, points: 30, state: 'safe' }], over: { ...over, explainMs: 2_000 },
    }));
    await pass(steps.rest + 100);
    expect(fake.screens.at(-1)).toMatchObject({ title: '2 of 2', sub: 'Every one was found!', win: true });
    await pass(steps.standings!);
    expect(sound.said).toEqual(expect.arrayContaining(['ten-all', voiceOf(over.fact, 'e')]));
    expect(sound.said.indexOf('ten-all')).toBeLessThan(sound.said.indexOf(voiceOf(over.fact, 'e')));
    expect(fake.studio.cast.list().map(c => c.who.score)).toEqual([30]);
  });

  it('alone, joining in the middle, and a cut at any moment', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const uncaught = vi.fn();
    process.on('unhandledRejection', uncaught);
    const me = [player(VILLE, 'Ville')];
    for (const after of [0, 300, 1_000, 6_000]) {
      tell({ type: 'table', what: 'new' }, tableView({ first: true, clock: clock(9_000, 25_000) }, me));
      await pass(after);
      tell({ type: 'sync' }, tableView({}, me));
      await pass(after);
      tell({ type: 'table', what: 'turn' }, tableView({}, me));
      await pass(after);
      tell({ type: 'table', what: 'over' }, tableView({ turnId: null, over: { ...over, alone: true, last: true } }, me));
      await pass(after);
      tell({ type: 'sync' }, tableView({ turnId: null, over: { ...over, alone: true, last: true } }, me));
      await pass(after);
    }
    expect(error.mock.calls).toEqual([]);
    expect(uncaught.mock.calls).toEqual([]);
    process.off('unhandledRejection', uncaught);
    error.mockRestore();
  });
});

describe('the answer in the words of the show', () => {
  const people = [{ userId: VILLE, username: 'Ville' }, { userId: AINO, username: 'Aino' }] as Person[];
  const names = (picks?: { username: string }[][]) => picks?.map(list => list.map(p => p.username));
  const of = (kind: QuestionKind, more: Partial<TriviaReveal>): TriviaReveal => ({ ...REVEAL, kind, ...more });

  it('the question does not show the answer', () => {
    expect(questionScreen(QUESTION)).toEqual({ title: 'A question', options: ['a', 'b', 'c', 'd'] });
    expect(questionScreen({ ...QUESTION, kind: 'trueFalse', options: null })).toEqual({ title: 'A question', options: ['True', 'False'] });
    expect(questionScreen({ ...QUESTION, kind: 'clues', clues: ['one'] })).toEqual({ title: 'A question', clues: ['one'] });
  });

  it('every kind of question shows the right answer and who chose what', () => {
    expect(names(answerScreen(of('trueFalse', { solution: false, results: [result(VILLE, true, 0), result(AINO, false, 100)] }), people).picks)).toEqual([['Ville'], ['Aino']]);
    expect(answerScreen(of('trueFalse', { solution: false }), people).right).toEqual([1]);
    const several = answerScreen(of('pick', { solution: [0, 2], results: [result(VILLE, [0, 1], 0), result(AINO, null, 0)] }), people);
    expect([several.right, names(several.picks)]).toEqual([[0, 2], [['Ville'], ['Ville'], [], []]]);
    expect(answerScreen(of('number', { solution: 50, results: [result(VILLE, 40, 60), result(AINO, null, 0)] }), people))
      .toMatchObject({ answer: 50, guesses: [{ who: { username: 'Ville' }, value: 40 }] });
    expect(answerScreen(of('order', { solution: [2, 0, 1, 3], values: { numbers: [1, 2, 3, 4], format: {} } }), people).ranked?.map(r => r.name)).toEqual(['c', 'a', 'b', 'd']);
    // Nobody to compare with
    expect(names(answerScreen(REVEAL, people.slice(0, 1)).picks)).toEqual([[], [], [], []]);
  });

  it.each<[string, Partial<TriviaReveal>, RegExp]>([
    ['a right answer', { results: [result(VILLE, 1, 140), result(AINO, 0, 0)] }, /^right-/],
    ['a wrong answer', {}, /^wrong-/],
    ['no answer', { results: [result(VILLE, null, 0), result(AINO, 1, 100)] }, /^time-up$/],
    ['nobody knew', { results: [result(VILLE, 0, 0), result(AINO, 0, 0)] }, /^nobody-knew$/],
    ['joined in the middle of the question', { results: [result(AINO, 1, 100)] }, /^time-up$/],
    ['everybody knew', { results: [result(VILLE, 1, 100), result(AINO, 1, 100), result(3, 1, 100)] }, /^everybody-knew$/],
    ['an exact number', { kind: 'number', solution: 50, results: [result(VILLE, 50, 150), result(AINO, 1, 0)] }, /^exact$/],
    ['the closest number', { kind: 'number', solution: 50, results: [result(VILLE, 45, 90, { correct: false, closest: true }), result(AINO, 1, 0)] }, /^near$/],
    ['a part of the list', { kind: 'pick', solution: [0, 1], results: [result(VILLE, [0], 50, { correct: false }), result(AINO, null, 0)] }, /^partly$/],
  ])('the host has a line for: %s', (_name, change, line) => {
    const [said, text] = verdict({ ...REVEAL, ...change }, VILLE, false);
    expect(said).toMatch(line);
    expect(text.startsWith(LINES[said])).toBe(true);
  });

  it('a wrong answer tells the right one', () => {
    expect(verdict(REVEAL, VILLE, false)[1]).toMatch(/The right answer is b\.$/);
  });
});
