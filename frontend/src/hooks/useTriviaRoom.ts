import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { TriviaClientEvents, UntypedEvents } from '../../../shared/socketEvents';
import { revealSteps, type AnswerValue, type Topic } from '../../../shared/trivia';
import type {
  Clock, Pots, ShowEvent, ShowListener, Shown, Timed, TriviaChips, TriviaHand, TriviaOffer, TriviaOpening, TriviaOver, TriviaPlayer,
  TriviaQuestion, TriviaReveal, TriviaRoomInfo, TriviaSnapshot, TriviaView,
} from '../components/trivia/types';
import type { ChatMessage } from '../constants/chat';
import { SERVER_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { currentToken } from '../context/authStorage';

export type TriviaSocket = Socket<UntypedEvents, TriviaClientEvents>;

type Parts = Pick<TriviaSnapshot, 'opening' | 'chips' | 'offer' | 'question' | 'reveal' | 'over'>;

// A step may start in the future: then more time is left than the step lasts, because the host is still talking
const clockOf = ({ timeMs, remainingMs }: Timed): Clock => {
  const endsAt = performance.now() + remainingMs;
  return { opensAt: endsAt - timeMs, endsAt, timeMs };
};
const timed = <T extends Timed>(part: T | null) => part && { ...part, clock: clockOf(part) };

// Guessing the balls opens after a look into the bowl. The other contests have no clock, only an introduction.
function timedOpening(o: TriviaOpening | null): TriviaView['opening'] {
  if (!o) return null;
  if (o.timeMs !== null && o.remainingMs !== null) return { ...o, clock: clockOf({ timeMs: o.timeMs, remainingMs: o.remainingMs }) };
  const opensAt = performance.now() + o.introMs;
  return { ...o, clock: { opensAt, endsAt: Infinity, timeMs: 0 } };
}

const shownOf = (players: readonly TriviaPlayer[]): Shown => Object.fromEntries(players.map(({ userId, score, streak, boost }) => [userId, { score, streak, boost }]));

const parts = (p: Parts) => ({
  opening: timedOpening(p.opening), chips: timed(p.chips), offer: timed(p.offer), question: timed(p.question),
  reveal: p.reveal && { ...p.reveal, startedAt: performance.now() }, over: p.over,
});
const NOTHING = { opening: null, chips: null, offer: null, question: null, reveal: null, over: null };

// The connection to a trivia room and the state of the game. The show in the studio listens to the events one by one, and
// everything else is drawn from the state.
export function useTriviaRoom(roomCode: string | undefined) {
  const { token, logout } = useAuth();
  const signedIn = !!token;
  const [socket, setSocket] = useState<TriviaSocket | null>(null);
  const [view, setView] = useState<TriviaView | null>(null);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [rejected, setRejected] = useState('');
  const [connected, setConnected] = useState(true);
  const latest = useRef<TriviaView | null>(null);
  const listeners = useRef(new Set<ShowListener>());

  // Listens to the events of the game. A new listener gets the present state at once.
  const subscribe = useCallback((listener: ShowListener) => {
    listeners.current.add(listener);
    if (latest.current) listener({ type: 'sync' }, latest.current);
    return () => { listeners.current.delete(listener); };
  }, []);

  useEffect(() => {
    if (!signedIn || !roomCode) return;
    // The token is read when connecting: a renewal in the background does not interrupt the game
    const s: TriviaSocket = io(`${SERVER_URL}/trivia`, { auth: (cb) => cb({ token: currentToken() }) });
    let timers: ReturnType<typeof setTimeout>[] = [];
    const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };

    const update = (change: Partial<TriviaView>, event?: ShowEvent) => {
      if (!latest.current) return;
      const next = { ...latest.current, ...change };
      latest.current = next;
      setView(next);
      if (event) for (const listener of listeners.current) listener(event, next);
    };
    // The points of a question are added when the answer is shown, and the pot when it flies to its winner
    const showPoints = (r: TriviaReveal) => {
      const steps = revealSteps({ kind: r.kind, alone: r.alone, last: r.last, potSize: r.pot.size, outcome: r.pot.outcome, secrets: r.pot.secrets.length, boosts: r.boosts.length });
      const players = latest.current!.room.players;
      const add = (pots: boolean) => {
        const shown = shownOf(players);
        if (!pots) for (const { userId, pot } of r.results) if (shown[userId]) shown[userId].score -= pot;
        update({ shown });
      };
      timers.push(setTimeout(() => add(false), steps.answer));
      if (steps.prize !== null) timers.push(setTimeout(() => add(true), steps.prize + 800));
    };

    s.on('connect', () => { setConnected(true); s.emit('tv:join', { roomCode }); });
    s.on('disconnect', () => setConnected(false));
    s.on('connect_error', (err: Error) => { if (err.message === 'Invalid token') logout(); });
    s.on('tv:joinRejected', ({ message }: { message: string }) => setRejected(message));
    s.on('tv:state', (state: TriviaSnapshot) => {
      stopTimers();
      setHistory(state.chat ?? []);
      latest.current = {
        room: state, phase: state.phase, starting: null, ...parts(state), hand: state.hand, myAnswer: state.myAnswer,
        answered: state.opening?.answered ?? state.players.filter(p => p.answered).map(p => p.userId), shown: shownOf(state.players),
      };
      update({}, { type: 'sync' });
    });
    s.on('tv:room', (room: TriviaRoomInfo) => {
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
    s.on('tv:resumed', (state: Parts) => {
      const before = latest.current;
      if (before) update({ ...parts(state), over: before.over }, { type: 'sync' });
    });
    s.on('tv:starting', (starting: { inMs: number; first: boolean }) => {
      stopTimers();
      update({ ...NOTHING, phase: 'starting', starting, answered: [], myAnswer: null, hand: { secrets: [], hidden: [] } }, { type: 'starting' });
    });
    s.on('tv:hand', (hand: TriviaHand) => update({ hand }));
    s.on('tv:opening', (o: TriviaOpening) => update({ ...NOTHING, phase: 'opening', opening: timedOpening(o), answered: [], myAnswer: null }, { type: 'opening' }));
    s.on('tv:green', () => {
      const { opening } = latest.current ?? {};
      if (opening) update({ opening: { ...opening, green: true } }, { type: 'green' });
    });
    s.on('tv:openingAnswered', ({ userId }: { userId: number }) => update({ answered: [...(latest.current?.answered ?? []), userId] }, { type: 'openingAnswered', userId }));
    s.on('tv:order', (o: TriviaOpening) => update({ ...NOTHING, phase: 'order', opening: timedOpening(o) }, { type: 'order' }));
    s.on('tv:chips', (c: TriviaChips) => { stopTimers(); update({ ...NOTHING, phase: 'chips', chips: timed(c) }, { type: 'chips' }); });
    s.on('tv:chipDropped', ({ userId, topic, value, pots }: { userId: number; topic: Topic; value: number; pots: Pots }) => {
      const { chips } = latest.current ?? {};
      const left = chips?.earned.findIndex(c => c.userId === userId && c.value === value);
      update({ chips: chips ? { ...chips, pots, earned: chips.earned.filter((_, i) => i !== left) } : null }, { type: 'chipDropped', userId, topic, value, pots });
    });
    s.on('tv:chipHidden', ({ userId }: { userId: number }) => {
      const { chips } = latest.current ?? {};
      update({ chips: chips ? { ...chips, hid: [...chips.hid, userId] } : null }, { type: 'chipHidden', userId });
    });
    s.on('tv:topics', (o: TriviaOffer) => { stopTimers(); update({ ...NOTHING, phase: 'topic', offer: timed(o) }, { type: 'topics' }); });
    s.on('tv:topicPicked', ({ topic, byUserId, boost, pot }: { topic: Topic; byUserId: number | null; boost: number; pot: number }) => {
      const { offer } = latest.current ?? {};
      if (offer) update({ offer: { ...offer, picked: topic, pots: { ...offer.pots, [topic]: pot } } }, { type: 'topicPicked', topic, byUserId, boost, pot });
    });
    s.on('tv:question', (q: TriviaQuestion) => update({ ...NOTHING, phase: 'question', question: timed(q), answered: [], myAnswer: null }, { type: 'question' }));
    s.on('tv:clue', ({ clues }: { clues: string[] }) => {
      const { question } = latest.current ?? {};
      if (question) update({ question: { ...question, clues } }, { type: 'clue' });
    });
    s.on('tv:answered', ({ userId }: { userId: number }) => update({ answered: [...(latest.current?.answered ?? []), userId] }, { type: 'answered', userId }));
    s.on('tv:reveal', (r: TriviaReveal) => {
      if (!latest.current) return;
      showPoints(r);
      update({ ...NOTHING, phase: 'reveal', reveal: { ...r, startedAt: performance.now() } }, { type: 'reveal' });
    });
    s.on('tv:over', (over: TriviaOver) => { stopTimers(); update({ ...NOTHING, phase: 'over', over }, { type: 'over' }); });
    // Creating the socket is the state of an external system; it is stored so that the page can send messages
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSocket(s);
    return () => {
      stopTimers();
      latest.current = null;
      s.emit('tv:leave');
      s.disconnect();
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
