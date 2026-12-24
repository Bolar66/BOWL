/* eslint-disable security/detect-non-literal-fs-filename -- the paths are made from the names of the recordings in this repository */
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LINE_MS, said, saidOne, voiceOf, type Line } from '../../../shared/speech';
import { potSuspenseMs, revealSteps, SECRETS_FOUND_MS, VERDICT_MS, type PotOutcome } from '../../../shared/trivia';
import { rulesOfTen, tableSteps } from '../../../shared/ten';
import { QUESTIONS } from '../../src/games/trivia/questions';
import { FACT_MS, QUESTION_MS } from '../../src/games/trivia/questions/speech';
import { TEN_QUESTIONS } from '../../src/games/trivia/ten/questions';
import { explanationMs, readingMs, TIMING } from '../../src/games/trivia/timing';

const VOICE = path.join(__dirname, '../../../frontend/public/voice');
const nameOf = (file: string) => file.replace('.mp3', '');
const recordings = (folder: string) => readdirSync(folder).filter(file => file.endsWith('.mp3'));
// The bit rate of the recordings is constant (64 and 40 kbit/s), so the size of a file tells its length
const lengthOf = (file: string, kilobits: number) => (statSync(file).size * 8) / kilobits;

describe('the lengths of the recordings', () => {
  it('knows every line of the host', () => {
    expect(recordings(VOICE).map(nameOf).sort()).toEqual(Object.keys(LINE_MS).sort());
    for (const line of Object.keys(LINE_MS) as Line[]) expect(Math.abs(LINE_MS[line] - lengthOf(path.join(VOICE, `${line}.mp3`), 64)), line).toBeLessThan(20);
  });
  it('knows every recorded question', () => {
    expect(recordings(path.join(VOICE, 'q')).map(nameOf).sort()).toEqual(Object.keys(QUESTION_MS).sort());
    for (const [name, ms] of Object.entries(QUESTION_MS)) expect(Math.abs(ms - lengthOf(path.join(VOICE, 'q', `${name}.mp3`), 40)), name).toBeLessThan(20);
  });
});

describe('the explanations of the answers', () => {
  const facts = [...Object.values(QUESTIONS).flat().flatMap(q => q.fact ?? []), ...TEN_QUESTIONS.map(q => q.fact)];
  it('knows every recorded explanation, and there is one for nearly every question', () => {
    expect(recordings(path.join(VOICE, 'e')).map(nameOf).sort()).toEqual(Object.keys(FACT_MS).sort());
    for (const [name, ms] of Object.entries(FACT_MS)) expect(Math.abs(ms - lengthOf(path.join(VOICE, 'e', `${name}.mp3`), 40)), name).toBeLessThan(20);
    const spoken = facts.filter(fact => explanationMs(fact) > 0);
    expect(spoken).toHaveLength(Object.keys(FACT_MS).length);
    expect(spoken.length / facts.length).toBeGreaterThan(0.95);
    expect(explanationMs(undefined)).toBe(0);
  });

  it('are heard to the end, and nothing else is said on top of them', () => {
    const pot = { kind: 'choice' as const, last: false, outcome: 'won' as const, secrets: 0 };
    for (const alone of [true, false]) for (const potSize of [0, 100]) for (const boosts of [0, 1]) {
      const plain = revealSteps({ ...pot, alone, potSize, boosts, fact: 100 });
      const aloud = revealSteps({ ...pot, alone, potSize, boosts, fact: 100, explainMs: 7_000 });
      expect(plain.explain).toBeNull();
      // After the verdict of the host, whichever it is
      expect(aloud.explain!).toBeGreaterThanOrEqual(aloud.answer + VERDICT_MS + saidOne('partly', 'nobody-knew', 'wrong-1'));
      for (const next of [aloud.players, aloud.boost, aloud.pot, aloud.standings, aloud.end]) if (next !== null) expect(next).toBeGreaterThanOrEqual(aloud.explain! + 7_000);
      // The show gets longer by no more than the time that it takes to say it
      expect(aloud.end - plain.end).toBeLessThanOrEqual(7_000 + 450);
    }
  });
});

describe('the host has time to finish', () => {
  it('reads the question and tells what to do before the clock starts', () => {
    for (const { text, kind } of Object.values(QUESTIONS).flat()) {
      const file = path.join(VOICE, `${voiceOf(text)}.mp3`);
      const reading = existsSync(file) ? lengthOf(file, 40) : 0;
      expect(readingMs(text, kind, false, true), text).toBeGreaterThan(reading + 1_000);
    }
    const long = 'Which of these sports are played with a ball?';
    expect(readingMs(long, 'pick', true, false) - readingMs(long, 'pick', false, false)).toBe(said('pick-right'));
    // A player alone has nobody to be closer than
    expect(readingMs(long, 'number', true, true)).toBe(readingMs(long, 'number', false, true));
  });

  it('Ten Bowls: reads the question and the rules before the first turn, and finishes the last word before the standings', () => {
    for (const { text, fact } of TEN_QUESTIONS) {
      expect(existsSync(path.join(VOICE, `${voiceOf(text)}.mp3`)), text).toBe(true);
      expect(readingMs(text), text).toBeGreaterThan(lengthOf(path.join(VOICE, `${voiceOf(text)}.mp3`), 40) + 500);
      for (const explainMs of [0, explanationMs(fact)]) {
        const steps = tableSteps({ alone: false, last: false, letters: fact.length, explainMs });
        expect(steps.standings! - steps.rest).toBeGreaterThanOrEqual(saidOne('ten-rest', 'ten-all') + explainMs);
        // Time to read it, also when the host does not
        expect(steps.end - steps.fact).toBeGreaterThan(1_500 + fact.length * 50);
      }
    }
    for (const alone of [true, false]) expect(rulesOfTen(alone)).toHaveLength(2);
    // The next player may begin while the host still ends a sentence, but time running out is told to the end
    expect(TIMING.ten.after.slow).toBeGreaterThan(said('time-up'));
  });

  it('opens the show and tells the rules', () => {
    expect(TIMING.start).toBeGreaterThan(said('welcome'));
    expect(TIMING.rules).toBeGreaterThan(said('rules-1', 'rules-2'));
    expect(TIMING.secretRules).toBeGreaterThan(said('chips-first'));
    expect(TIMING.raised).toBeGreaterThan(saidOne('boost-me', 'too-slow'));
  });

  it('goes on to the question as soon as the host has said a word about the topic', () => {
    const comments = saidOne('pick-safe-2', 'pick-mid-2', 'pick-big-2');
    expect(TIMING.picked).toBeGreaterThan(comments);
    expect(TIMING.picked).toBeLessThan(comments + 500);
  });

  const base = { kind: 'choice' as const, last: false, potSize: 100, secrets: 0, boosts: 0 };
  const PRIZE: Record<PotOutcome, Line[]> = { won: ['pot-mine', 'pot-theirs'], stolen: ['pot-i-steal', 'pot-stolen'], kept: ['pot-kept'], lost: ['pot-kept-last'] };
  it.each([true, false])('says who gets the pot before the reveal goes on (alone: %s)', alone => {
    for (const outcome of Object.keys(PRIZE) as PotOutcome[]) {
      const steps = revealSteps({ ...base, alone, outcome });
      for (const line of PRIZE[outcome]) expect((steps.standings ?? steps.end) - steps.prize!, line).toBeGreaterThan(said(line));
    }
  });
  it('leaves the explanation on the page long enough to read it', () => {
    for (const alone of [true, false]) for (const potSize of [0, 100]) for (const last of [true, false]) {
      const steps = revealSteps({ ...base, alone, last, potSize, outcome: 'won', fact: 160 });
      expect(steps.end - steps.fact).toBeGreaterThanOrEqual(9_000);
      expect(steps.players).toBeGreaterThan(steps.fact);
    }
    // A round with a lot to show does not get any longer
    const busy = { ...base, alone: false, outcome: 'won' as const, secrets: 2, boosts: 1 };
    expect(revealSteps({ ...busy, fact: 160 }).end).toBe(revealSteps(busy).end);
  });
  it('says the verdict, the boost and the secret chips before the next part', () => {
    const steps = revealSteps({ ...base, alone: false, outcome: 'won', secrets: 1, boosts: 1 });
    expect(steps.boost! - steps.answer).toBeGreaterThanOrEqual(VERDICT_MS + said('partly'));
    expect(steps.pot! - steps.boost!).toBeGreaterThan(said('streak-3'));
    expect(steps.prize! - steps.pot!).toBeGreaterThan(potSuspenseMs(false) + SECRETS_FOUND_MS);
  });
});
