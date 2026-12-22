import { TOPICS, type Topic } from '../../../../../shared/trivia';
import type { QuestionDraft, TriviaQuestion } from './types';
import { FINLAND } from './finland';
import { WORLD } from './world';
import { HISTORY } from './history';
import { SCIENCE } from './science';
import { CULTURE } from './culture';
import { SPORT } from './sport';
import { FOOD } from './food';

export type { TriviaQuestion } from './types';

const FILES: Record<Topic, QuestionDraft[]> = {
  finland: FINLAND, world: WORLD, history: HISTORY, science: SCIENCE, culture: CULTURE, sport: SPORT, food: FOOD,
};

// All questions by topic. The rules of a good question (one correct answer, a source, the answer is on the
// stick…) are checked in tests/unit/triviaQuestions.test.ts.
export const QUESTIONS = Object.fromEntries(TOPICS.map(topic => [
  topic, FILES[topic].map(q => ({ ...q, id: `${topic}/${q.id}`, topic })),
])) as Record<Topic, TriviaQuestion[]>;
