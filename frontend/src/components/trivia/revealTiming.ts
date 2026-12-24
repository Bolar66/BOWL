import { revealSteps } from '../../../../shared/trivia';
import { tableSteps } from '../../../../shared/ten';
import type { TriviaReveal, TriviaView } from './types';

// The course of a reveal. The server counts the same steps, so everyone goes on at the same time.
export const stepsOf = (r: TriviaReveal) => revealSteps({
  kind: r.kind, alone: r.alone, last: r.last, potSize: r.pot.size, outcome: r.pot.outcome, secrets: r.pot.secrets.length, boosts: r.boosts.length,
  fact: r.fact?.length, explainMs: r.explainMs,
});

// Ten Bowls: when the bowls are taken away, so that the standings are seen. null = they stay until the next step.
export function bowlsLeaveAt({ over, startedAt }: NonNullable<TriviaView['table']>): number | null {
  const standings = over ? tableSteps({ ...over, letters: over.fact.length }).standings : null;
  return standings === null ? null : startedAt + standings;
}
