import type { QuizSettings } from '../../constants/flags';

// The shapes of the messages from the server (flag quiz)
export interface FlagPlayer {
  userId: number;
  username: string;
  avatarEmoji: string | null;
  avatarColor: string | null;
  avatarImage: string | null;
  connected: boolean;
  score: number;
  answered: boolean;
}

export interface FlagQuestion {
  index: number;
  total: number;
  kind: 'choice' | 'write' | 'flagChoice' | 'trueFalse' | 'neighbours';
  display: 'normal' | 'reveal' | 'piece' | 'mirror';
  image: string | null;
  options: { label?: string; image?: string }[] | null;
  name: string | null;
  timeMs: number;
  remainingMs: number;
  receivedAt: number;
}

export type Correctness = 'full' | 'half' | 'wrong' | 'none';

export interface RevealResult {
  userId: number;
  correctness: Correctness;
  points: number;
  label: string | null;
  streak: number;
  streakBonus: number;
}

export interface FlagReveal {
  index: number;
  code: string;
  name: string;
  image: string;
  kind: FlagQuestion['kind'];
  correctOption: number | null;
  truth: boolean | null;
  // How many neighbours the country has in all, if the question was about them
  neighbours: number | null;
  results: RevealResult[];
  // How long the reveal is shown before the next flag
  nextInMs?: number;
}

export interface FlagOver {
  standings: (Omit<FlagPlayer, 'connected' | 'answered'> & { correct: number; half: number; placement: number })[];
  summary: { index: number; code: string; name: string; image: string; kind: string; results: { userId: number; correctness: Correctness; label: string | null }[] }[];
  fact: { name: string; image: string; text: string } | null;
  level: QuizSettings['level'];
  levelLabel: string;
  count: number;
  newRecord: boolean;
  previousBest: number | null;
  practice: boolean;
}

export interface HintState {
  index: number;
  letters?: string;
  removed?: number[];
}

// The mark of an answer on the timer: who answered and how much time had passed
export interface AnswerMark {
  player: FlagPlayer;
  elapsedMs: number;
}
