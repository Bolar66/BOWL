import { TOPICS, type Topic } from '../../../../shared/trivia';
import type { Result } from './kinds';

// Trivia quiz: the pots, as pure functions. Every topic has a pot that starts empty and grows while nobody chooses the
// topic. The player who chooses a topic plays for its pot: a good answer wins it, and otherwise the others who gave a
// good answer steal it. A safe favourite topic is therefore worth little, and a neglected one is a tempting risk.

export type Pots = Record<Topic, number>;

export const POT_STEP = 20;
// The pots do not grow above this by themselves, but chips can still raise them
export const POT_MAX = 200;
// An answer is good when it gives at least this much without the bonus of the closest guess. A guess on the measuring
// stick or an order of four is seldom completely right, so a nearly right one is enough.
const GOOD_POINTS = 50;

export const emptyPots = () => Object.fromEntries(TOPICS.map(topic => [topic, 0])) as Pots;

export const isGood = (result: Result | undefined) => !!result && (result.correct || result.points - result.bonus >= GOOD_POINTS);

// won = the chooser got it, stolen = the others shared it, kept = nobody knew and it stays in the ball,
// lost = a player alone did not get it, so the bowl eats it
export type PotOutcome = 'won' | 'stolen' | 'kept' | 'lost';

// A chip that a player has hidden in the pot of a topic
export interface SecretChip { userId: number; topic: Topic; value: number }

export interface PotResult {
  outcome: PotOutcome;
  gains: Map<number, number>;
  // The secret chips that came out of the pot. They show themselves only when somebody wins it.
  opened: readonly SecretChip[];
}

export function settlePot(
  pot: number, secrets: readonly SecretChip[], chooserId: number | null, results: ReadonlyMap<number, Result>, alone: boolean,
): PotResult {
  const good = [...results].filter(([, result]) => isGood(result)).map(([userId]) => userId);
  const won = chooserId !== null && good.includes(chooserId);
  if (!won && alone) return { outcome: 'lost', gains: new Map(), opened: [] };
  if (good.length === 0) return { outcome: 'kept', gains: new Map(), opened: [] };
  const takers = won ? [chooserId] : good;
  const whole = secrets.reduce((sum, chip) => sum + chip.value, pot);
  return { outcome: won ? 'won' : 'stolen', gains: new Map(takers.map(userId => [userId, Math.round(whole / takers.length)])), opened: secrets };
}

export const addToPot = (pots: Pots, topic: Topic, value: number): Pots => ({ ...pots, [topic]: pots[topic] + value });

// After a question: a pot that was emptied starts again from nothing, and all the others grow
export function growPots(pots: Pots, played: Topic, outcome: PotOutcome): Pots {
  return Object.fromEntries(TOPICS.map(topic => [
    topic,
    topic === played && outcome !== 'kept' ? 0 : Math.max(pots[topic], Math.min(POT_MAX, pots[topic] + POT_STEP)),
  ])) as Pots;
}
