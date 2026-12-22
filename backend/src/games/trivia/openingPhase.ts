import type { OpeningKind } from '../../../../shared/trivia';
import { schedule } from './clock';
import { checkOpeningAnswer, countBalls, drawOpening, openingOrder, type Placed } from './opening';
import { secureRandom } from './random';
import { broadcastRoom, connectedPlayers, publicOpening, roomEmit, type Room } from './rooms';
import { TIMING } from './timing';

// Trivia quiz: the course of the opening contest, before the first question of a game with friends

export function startOpening(room: Room, next: (order: Placed[]) => void) {
  const { kind, left } = drawOpening(room.openingsLeft);
  room.openingsLeft = left;
  room.opening = { kind, balls: kind === 'guess' ? countBalls() : null, greenAt: null, answers: new Map(), order: null, next };
  room.phase = 'opening';
  const introMs = TIMING.openingIntro[kind];
  room.startedAt = Date.now() + introMs;
  broadcastRoom(room);
  roomEmit(room, 'tv:opening', publicOpening(room));
  const [soonest, latest] = TIMING.green;
  const step: Record<OpeningKind, () => void> = {
    guess: () => schedule(room, () => settleOpening(room), introMs + TIMING.look + TIMING.guess + TIMING.grace),
    buzzer: () => schedule(room, () => turnGreen(room), introMs + soonest + secureRandom(latest - soonest + 1)),
    luck: () => schedule(room, () => settleOpening(room), TIMING.luck),
  };
  step[kind]();
}

function turnGreen(room: Room) {
  if (room.phase !== 'opening' || !room.opening) return;
  room.opening.greenAt = Date.now();
  roomEmit(room, 'tv:green');
  schedule(room, () => settleOpening(room), TIMING.press + TIMING.grace);
}

export function answerOpening(room: Room, userId: number, value: number) {
  const { opening } = room;
  if (room.phase !== 'opening' || room.paused || !opening || opening.order) return;
  if (!room.players.has(userId) || opening.answers.has(userId) || Date.now() < room.startedAt) return;
  const checked = checkOpeningAnswer(opening.kind, value, opening.greenAt === null ? null : Date.now() - opening.greenAt);
  if (checked === null) return;
  opening.answers.set(userId, { value: checked, elapsedMs: Date.now() - room.startedAt });
  // The answers themselves are shown with the order
  roomEmit(room, 'tv:openingAnswered', { userId });
  settleIfAllAnswered(room);
}

export function settleIfAllAnswered(room: Room) {
  const { opening } = room;
  if (room.phase !== 'opening' || room.paused || !opening || opening.kind === 'luck' || opening.order) return;
  const present = connectedPlayers(room);
  if (present.length > 0 && present.every(p => opening.answers.has(p.userId))) schedule(room, () => settleOpening(room), TIMING.allAnswered);
}

function settleOpening(room: Room) {
  const { opening } = room;
  if (room.phase !== 'opening' || !opening) return;
  const order = openingOrder(opening.kind, [...room.players.keys()], opening.answers, opening.balls);
  opening.order = order;
  room.phase = 'order';
  broadcastRoom(room);
  roomEmit(room, 'tv:order', publicOpening(room));
  schedule(room, () => opening.next(order), TIMING.order[opening.kind]);
}
