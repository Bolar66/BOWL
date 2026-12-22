import type { TriviaView } from './types';

// The players whose choice or answer everyone else is waiting for
export function awaited({ room, chips, offer, question, opening, answered }: TriviaView): number[] {
  const here = room.players.filter(p => p.connected);
  if (offer) return offer.picked ? [] : [offer.chooserId];
  if (chips) {
    return here.filter(({ userId, secrets }) => !chips.done.includes(userId)
      && (chips.earned.some(c => c.userId === userId) || (chips.secret && secrets > 0 && !chips.hid.includes(userId)))).map(p => p.userId);
  }
  const contest = opening && !opening.order && opening.kind !== 'luck';
  return question || contest ? here.filter(p => !answered.includes(p.userId)).map(p => p.userId) : [];
}
