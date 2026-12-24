import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { TriviaClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import type { AnswerValue, Story, Throwable, Topic } from '../../../shared/trivia';
import { stepsOf } from '../components/trivia/revealTiming';
import type {
  Clock, Pots, ShowEvent, ShowListener, Shown, Timed, TriviaChips, TriviaHand, TriviaOffer, TriviaOpening, TriviaOver, TriviaPlayer,
  TriviaQuestion, TriviaReveal, TriviaRoomInfo, TriviaSnapshot, TriviaTable, TriviaView,
} from '../components/trivia/types';
import type { ChatMessage } from '../constants/chat';
import { useAuth } from '../context/AuthContext';
import { reportFault } from '../monitoring/faults';
import { liveConnection } from './liveConnection';
import { createInbox, type Arrival } from './serverClock';
import { keepSteady, type Sent } from './steadyConnection';

export type TriviaSocket = Socket<UntypedEvents, TriviaClientEvents>;

// Messages take a different time to reach each device. A step of the show waits for this long after it was sent, so that it
// starts at the same moment for everyone, also when the players sit in the same room.
const TOGETHER_MS = 250;
// A step that comes this much late is told to the server as a fault
const BEHIND_MS = 2_000;

type Parts = Pick<TriviaSnapshot, 'opening' | 'chips' | 'offer' | 'question' | 'reveal' | 'table' | 'over'>;

// A step may start in the future: then more time is left than the step lasts, because the host is still talking
const clockOf = ({ timeMs, remainingMs }: Timed, sentAt: number): Clock => {
  const endsAt = sentAt + remainingMs;
  return { opensAt: endsAt - timeMs, endsAt, timeMs };
};
const timed = <T extends Timed>(part: T | null, sentAt: number) => part && { ...part, clock: clockOf(part, sentAt) };

// Guessing the balls opens after a look into the bowl. The other contests have no clock, only an introduction.
function timedOpening(o: TriviaOpening | null, sentAt: number): TriviaView['opening'] {
  if (!o) return null;
  if (o.timeMs !== null && o.remainingMs !== null) return { ...o, clock: clockOf({ timeMs: o.timeMs, remainingMs: o.remainingMs }, sentAt) };
  const opensAt = sentAt + o.introMs;
  return { ...o, clock: { opensAt, endsAt: Infinity, timeMs: 0 } };
}

const timedTable = (table: TriviaTable | null | undefined, sentAt: number, shownAt = sentAt): TriviaView['table'] =>
  (table ? { ...table, clock: clockOf(table, sentAt), startedAt: shownAt - (table.over?.elapsedMs ?? 0) } : null);

const shownOf = (players: readonly TriviaPlayer[]): Shown => Object.fromEntries(players.map(({ userId, score, streak, boost }) => [userId, { score, streak, boost }]));

const parts = (p: Parts, sentAt: number) => ({
  opening: timedOpening(p.opening, sentAt), chips: timed(p.chips, sentAt), offer: timed(p.offer, sentAt), question: timed(p.question, sentAt),
  reveal: p.reveal && { ...p.reveal, startedAt: sentAt - p.reveal.elapsedMs }, table: timedTable(p.table, sentAt), over: p.over,
});
const NOTHING = { opening: null, chips: null, offer: null, question: null, reveal: null, table: null, over: null };

// The connection to a trivia room and the state of the game. The show in the studio listens to the events one by one, and
// everything else is drawn from the state.
export function useTriviaRoom(roomCode: string | undefined) {
  const { token, logout } = useAuth();
  const signedIn = !!token;
  const [socket, setSocket] = useState<TriviaSocket | null>(null);
  const [view, setView] = useState<TriviaView | null>(null);
  // The chat so far; null until the room has been joined
  const [history, setHistory] = useState<ChatMessage[] | null>(null);
  const [rejected, setRejected] = useState('');
  const [connected, setConnected] = useState(true);
  const latest = useRef<TriviaView | null>(null);
  const listeners = useRef(new Set<ShowListener>());

  // Listens to the events of the game. A new listener gets the present state at once.
  const subscribe = useCallback((listener: ShowListener) => {
    listeners.current.add(listener);
    if (latest.current) listener({ type: 'sync' }, latest.current, 0);
    return () => { listeners.current.delete(listener); };
  }, []);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    const live = liveConnection('/trivia', logout);
    const s: TriviaSocket = live.socket;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };

    const inbox = createInbox();
    const joinRoom = () => { s.emit('tv:join', { roomCode }); };
    const steady = keepSteady(s, (silence, answer) => { s.timeout(silence).emit('tv:time', answer); }, joinRoom);

    const arrivalOf = (data: Sent | undefined): Arrival => {
      const now = performance.now();
      const sentAt = steady.sentAt(data);
      return sentAt === null ? { sentAt: now, due: now } : { sentAt, due: sentAt + TOGETHER_MS };
    };
    // A step of the game is shown at the same moment everywhere
    const onStep = <T>(name: string, handle: (data: T, arrival: Arrival) => void) => s.on(name, (data: T & Sent) => {
      const arrival = arrivalOf(data);
      inbox.put(() => handle(data, arrival), arrival.due);
    });
    // Everything else comes at once, but not before a step that was sent earlier
    const onNews = <T>(name: string, handle: (data: T, arrival: Arrival) => void) => s.on(name, (data: T & Sent) => {
      const arrival = arrivalOf(data);
      inbox.put(() => handle(data, arrival), 0);
    });
    const lateness = ({ due }: Arrival) => {
      const late = Math.max(0, performance.now() - due);
      if (late > BEHIND_MS && !document.hidden) reportFault('behind');
      return late;
    };

    const update = (change: Partial<TriviaView>, event?: ShowEvent, late = 0) => {
      if (!latest.current) return;
      const next = { ...latest.current, ...change };
      latest.current = next;
      setView(next);
      if (event) for (const listener of listeners.current) listener(event, next, late);
    };
    // The points of a question are added when the answer is shown, and the pot when it flies to its winner
    const showPoints = (r: TriviaReveal, startedAt: number) => {
      const steps = stepsOf(r);
      const at = (ms: number) => startedAt + ms - performance.now();
      const players = latest.current!.room.players;
      const add = (pots: boolean) => {
        const shown = shownOf(players);
        if (!pots) for (const { userId, pot } of r.results) if (shown[userId]) shown[userId].score -= pot;
        update({ shown });
      };
      timers.push(setTimeout(() => add(false), at(steps.answer)));
      if (steps.prize !== null) timers.push(setTimeout(() => add(true), at(steps.prize + 800)));
    };

    s.on('connect', () => { setConnected(true); joinRoom(); });
    s.on('disconnect', () => setConnected(false));
    s.on('tv:joinRejected', ({ message }: { message: string }) => setRejected(message));
    s.on('tv:state', (state: TriviaSnapshot & Sent) => {
      stopTimers();
      // Newer than everything that is still waiting
      inbox.clear();
      setHistory(state.chat ?? []);
      latest.current = {
        room: state, phase: state.phase, starting: null, ...parts(state, arrivalOf(state).sentAt), hand: state.hand, myAnswer: state.myAnswer,
        answered: state.opening?.answered ?? state.players.filter(p => p.answered).map(p => p.userId), shown: shownOf(state.players),
      };
      update({}, { type: 'sync' });
    });
    onNews('tv:room', (room: TriviaRoomInfo) => {
      const before = latest.current;
      if (!before) return;
      // The room is told about just before the step itself. Only the lobby has no message of its own.
      const change: Partial<TriviaView> = { room };
      if (room.phase !== 'reveal') change.shown = shownOf(room.players);
      if (room.phase === 'lobby') {
        stopTimers();
        update({ ...change, ...NOTHING, phase: 'lobby', starting: null, answered: [], myAnswer: null }, { type: 'lobby' });
      } else if (room.paused && !before.room.paused) {
        stopTimers();
        update({ ...change, shown: shownOf(room.players) }, { type: 'paused' });
      } else update(change, { type: 'people' });
    });
    onStep('tv:resumed', (state: Parts, { sentAt }) => {
      const before = latest.current;
      if (before) update({ ...parts(state, sentAt), over: before.over }, { type: 'sync' });
    });
    onStep('tv:starting', (starting: { inMs: number; first: boolean }, arrival) => {
      stopTimers();
      update({ ...NOTHING, phase: 'starting', starting, answered: [], myAnswer: null, hand: { secrets: [], hidden: [] } }, { type: 'starting' }, lateness(arrival));
    });
    onNews('tv:story', (story: Story) => {
      const { starting } = latest.current ?? {};
      if (starting) update({ starting: { ...starting, story } }, { type: 'story' });
    });
    onNews('tv:hand', (hand: TriviaHand) => update({ hand }));
    onStep('tv:opening', (o: TriviaOpening, arrival) => update({ ...NOTHING, phase: 'opening', opening: timedOpening(o, arrival.sentAt), answered: [], myAnswer: null }, { type: 'opening' }, lateness(arrival)));
    onStep('tv:green', () => {
      const { opening } = latest.current ?? {};
      if (opening) update({ opening: { ...opening, green: true } }, { type: 'green' });
    });
    onNews('tv:openingAnswered', ({ userId }: { userId: number }) => update({ answered: [...(latest.current?.answered ?? []), userId] }, { type: 'openingAnswered', userId }));
    onNews('tv:thrown', ({ from, to, what }: { from: number; to: number; what: Throwable }) => update({}, { type: 'thrown', from, to, what }));
    onStep('tv:order', (o: TriviaOpening, arrival) => update({ ...NOTHING, phase: 'order', opening: timedOpening(o, arrival.sentAt) }, { type: 'order' }, lateness(arrival)));
    onStep('tv:chips', (c: TriviaChips, arrival) => { stopTimers(); update({ ...NOTHING, phase: 'chips', chips: timed(c, arrival.sentAt) }, { type: 'chips' }, lateness(arrival)); });
    onNews('tv:chipDropped', ({ userId, topic, value, pots, timeMs, remainingMs }: Timed & { userId: number; topic: Topic; value: number; pots: Pots }, { sentAt }) => {
      const { chips } = latest.current ?? {};
      const left = chips?.earned.findIndex(c => c.userId === userId && c.value === value);
      update({ chips: chips ? { ...chips, pots, earned: chips.earned.filter((_, i) => i !== left), clock: clockOf({ timeMs, remainingMs }, sentAt) } : null }, { type: 'chipDropped', userId, topic, value, pots });
    });
    onNews('tv:chipsDone', ({ userId }: { userId: number }) => {
      const { chips } = latest.current ?? {};
      if (chips) update({ chips: { ...chips, done: [...chips.done, userId] } }, { type: 'chipsDone', userId });
    });
    onNews('tv:chipHidden', ({ userId }: { userId: number }) => {
      const { chips } = latest.current ?? {};
      update({ chips: chips ? { ...chips, hid: [...chips.hid, userId] } : null }, { type: 'chipHidden', userId });
    });
    onStep('tv:topics', (o: TriviaOffer, arrival) => { stopTimers(); update({ ...NOTHING, phase: 'topic', offer: timed(o, arrival.sentAt) }, { type: 'topics' }, lateness(arrival)); });
    onStep('tv:topicPicked', ({ topic, byUserId, boost, pot, voice }: { topic: Topic; byUserId: number | null; boost: number; pot: number; voice?: string }, arrival) => {
      const { offer } = latest.current ?? {};
      if (offer) update({ offer: { ...offer, picked: topic, pots: { ...offer.pots, [topic]: pot } } }, { type: 'topicPicked', topic, byUserId, boost, pot, voice }, lateness(arrival));
    });
    onStep('tv:question', (q: TriviaQuestion, arrival) => update({ ...NOTHING, phase: 'question', question: timed(q, arrival.sentAt), answered: [], myAnswer: null }, { type: 'question' }, lateness(arrival)));
    onStep('tv:clue', ({ clues }: { clues: string[] }) => {
      const { question } = latest.current ?? {};
      if (question) update({ question: { ...question, clues } }, { type: 'clue' });
    });
    onNews('tv:answered', ({ userId }: { userId: number }) => update({ answered: [...(latest.current?.answered ?? []), userId] }, { type: 'answered', userId }));
    onStep('tv:reveal', (r: TriviaReveal, arrival) => {
      if (!latest.current) return;
      showPoints(r, arrival.due);
      update({ ...NOTHING, phase: 'reveal', reveal: { ...r, startedAt: arrival.due } }, { type: 'reveal' }, lateness(arrival));
    });
    onStep('tv:table', ({ what, table }: { what: 'new' | 'move' | 'turn' | 'over'; table: TriviaTable }, arrival) =>
      update({ ...NOTHING, phase: 'ten', table: timedTable(table, arrival.sentAt, arrival.due) }, { type: 'table', what }, lateness(arrival)));
    onStep('tv:over', (over: TriviaOver, arrival) => { stopTimers(); update({ ...NOTHING, phase: 'over', over }, { type: 'over' }, lateness(arrival)); });
    live.open();
    // Creating the socket is the state of an external system; it is stored so that the page can send messages
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSocket(s);
    return () => {
      steady.stop();
      inbox.clear();
      stopTimers();
      latest.current = null;
      s.emit('tv:leave');
      live.close();
    };
  }, [signedIn, roomCode, logout]);

  // The own answer is shown at once, without waiting for the server
  const answer = useCallback((value: AnswerValue) => {
    const now = latest.current;
    if (!now || now.myAnswer !== null || now.room.paused) return;
    if (now.phase === 'question' && now.question) socket?.emit('tv:answer', { index: now.question.index, value });
    else if (now.phase === 'opening') socket?.emit('tv:openingAnswer', { value: value as number });
    else return;
    latest.current = { ...now, myAnswer: value };
    setView(latest.current);
  }, [socket]);

  return { socket, view, history, rejected, connected, subscribe, answer };
}
