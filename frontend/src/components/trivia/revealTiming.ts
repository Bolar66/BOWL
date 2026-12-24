import { revealSteps } from '../../../../shared/trivia';
import type { TriviaReveal } from './types';

// The course of a reveal. The server counts the same steps, so everyone goes on at the same time.
export const stepsOf = (r: TriviaReveal) => revealSteps({
  kind: r.kind, alone: r.alone, last: r.last, potSize: r.pot.size, outcome: r.pot.outcome, secrets: r.pot.secrets.length, boosts: r.boosts.length,
  fact: r.fact?.length, explainMs: r.explainMs,
});
