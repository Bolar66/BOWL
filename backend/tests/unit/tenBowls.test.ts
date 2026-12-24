import { describe, expect, it } from 'vitest';
import { drawTen } from '../../src/games/trivia/ten/phase';
import { TEN_QUESTIONS, type TenQuestion } from '../../src/games/trivia/ten/questions';
import { isRight, newTable, nextWorth, openBowl, orderAt, passTurn, solutionOf, stopAt, type Table } from '../../src/games/trivia/ten/table';
import { BOWLS, tableSteps } from '../../../shared/ten';
import { TOPICS } from '../../../shared/trivia';

const QUESTION: TenQuestion = {
  id: 'ten-test-a', topic: 'world', text: 'Which?', right: ['R1', 'R2', 'R3', 'R4'], wrong: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'], sources: [], fact: 'Because.',
};
const everyone = (table: Table) => new Set(table.seats.map(s => s.userId));
function tableFor(...players: number[]) {
  const table = newTable(QUESTION, players);
  table.turnId = players[0]!;
  return table;
}
const bowl = (table: Table, right: boolean) => table.options.findIndex((_, i) => isRight(table, i) === right && !table.opened.some(o => o.option === i));
const state = (table: Table) => table.seats.map(s => `${s.userId} ${s.state} ${s.points}`);
// The player whose turn it is opens a right or a wrong bowl, or stops, and the turn goes on
function play(table: Table, what: 'right' | 'wrong' | 'stop', present = everyone(table)) {
  const move = what === 'stop' ? stopAt(table) : openBowl(table, bowl(table, what === 'right'));
  if (!table.over) passTurn(table, present);
  return move;
}

describe('Ten Bowls: one table', () => {
  it('has the ten answers in a new order, and knows which of them are right', () => {
    const table = newTable(QUESTION, [1], max => max - 1);
    expect(table.options).toHaveLength(BOWLS);
    expect(solutionOf(table).map(i => table.options[i])).toEqual(QUESTION.right);
    expect(new Set(Array.from({ length: 20 }, () => newTable(QUESTION, [1]).options.join())).size).toBeGreaterThan(10);
  });

  it('every answer that is found makes the next one more valuable for everyone', () => {
    const table = tableFor(1, 2);
    expect(nextWorth(table)).toBe(20);
    expect(play(table, 'right')).toMatchObject({ kind: 'right', userId: 1, points: 20 });
    expect(table.turnId).toBe(2);
    expect(play(table, 'right')).toMatchObject({ userId: 2, points: 30 });
    expect(play(table, 'right')).toMatchObject({ userId: 1, points: 40 });
    expect(state(table)).toEqual(['1 in 60', '2 in 30']);
  });

  it('a wrong one takes the points of the table and the turns, and the others go on', () => {
    const table = tableFor(1, 2);
    play(table, 'right');
    play(table, 'right');
    expect(play(table, 'wrong')).toMatchObject({ kind: 'wrong', userId: 1, points: -20 });
    expect(state(table)).toEqual(['1 out 0', '2 in 30']);
    play(table, 'right');
    expect([table.turnId, table.over]).toEqual([2, false]);
    play(table, 'stop');
    expect(state(table)).toEqual(['1 out 0', '2 safe 70']);
    expect(table.over).toBe(true);
  });

  it('is over when everything has been found, and whoever still plays keeps the points', () => {
    const table = tableFor(1, 2);
    play(table, 'stop');
    for (let i = 0; i < 4; i++) play(table, 'right');
    expect(table.over).toBe(true);
    expect(state(table)).toEqual(['1 safe 0', '2 safe 140']);
  });

  it('a bowl can be opened only once, and only when it is there', () => {
    const table = tableFor(1, 2);
    const option = bowl(table, true);
    openBowl(table, option);
    for (const bad of [option, -1, BOWLS, 1.5]) expect(openBowl(table, bad)).toBeNull();
    table.turnId = null;
    expect(openBowl(table, bowl(table, true))).toBeNull();
    expect(stopAt(table)).toBeNull();
  });

  it('nobody waits for those who have left: they keep what they have', () => {
    const table = tableFor(1, 2, 3);
    for (let i = 0; i < 3; i++) play(table, 'right');
    play(table, 'stop', new Set([1, 3]));
    expect(table.turnId).toBe(3);
    expect(state(table)).toEqual(['1 safe 20', '2 safe 30', '3 in 40']);
    // Everyone is away for a moment: the table waits
    expect(passTurn(table, new Set())).toBe(true);
    expect(table.turnId).toBe(3);
  });

  it('another player starts at every table', () => {
    expect([0, 1, 2, 3].map(i => orderAt([7, 8, 9], i, 5).join(''))).toEqual(['789', '897', '978', '789']);
    // Three tables for six players: everyone is once among the first two
    expect([0, 1, 2].map(i => orderAt([1, 2, 3, 4, 5, 6], i, 3).join(''))).toEqual(['123456', '345612', '561234']);
  });
});

describe('Ten Bowls: which question comes', () => {
  const none = new Map();
  it('not one that has been here, then one that the players have not had, and the topics take turns', () => {
    const [seenOnce, ...others] = TEN_QUESTIONS.filter(q => q.topic === 'food').slice(0, 3);
    const questions = [seenOnce!, ...others];
    const seen = new Map([[seenOnce!.id, { players: 1, times: 1 }]]);
    for (let i = 0; i < 20; i++) expect(drawTen({ used: new Set([others[0]!.id]), seen, asked: [], players: 1 }, undefined, questions).id).toBe(others[1]!.id);
    // Everything has been here: it starts again
    expect(questions).toContain(drawTen({ used: new Set(questions.map(q => q.id)), seen: none, asked: [], players: 1 }, undefined, questions));
  });

  it('seven tables have seven topics', () => {
    const asked: TenQuestion[] = [];
    for (let i = 0; i < 7; i++) asked.push(drawTen({ used: new Set(asked.map(q => q.id)), seen: none, asked, players: 2 }));
    expect(new Set(asked.map(q => q.topic)).size).toBe(7);
  });

  it('there is a right answer for everyone at the table', () => {
    const asked: TenQuestion[] = [];
    for (let i = 0; i < 40; i++) asked.push(drawTen({ used: new Set(asked.map(q => q.id)), seen: none, asked, players: 6 }));
    expect(asked.filter(q => q.right.length < 6)).toEqual([]);
    expect(new Set(asked).size).toBe(40);
  });
});

describe('Ten Bowls: the end of a table', () => {
  it('everything is told in its order, and the standings come only between the tables of a group', () => {
    const steps = tableSteps({ alone: false, last: false, letters: 80, explainMs: 5_000 });
    expect(steps.rest).toBeLessThan(steps.fact);
    expect(steps.fact).toBeLessThan(steps.explain!);
    expect(steps.explain! + 5_000).toBeLessThan(steps.standings!);
    expect(steps.standings!).toBeLessThan(steps.end);
    for (const over of [{ alone: true, last: false }, { alone: false, last: true }]) expect(tableSteps({ ...over, letters: 80, explainMs: 0 })).toMatchObject({ explain: null, standings: null });
  });
});

describe('the questions of Ten Bowls', () => {
  const failing = (isBad: (q: TenQuestion) => boolean) => TEN_QUESTIONS.filter(isBad).map(q => q.id);
  const different = (texts: string[]) => new Set(texts.map(t => t.toLowerCase())).size === texts.length;

  it('there are ten in every topic', () => {
    for (const topic of TOPICS) expect(TEN_QUESTIONS.filter(q => q.topic === topic)).toHaveLength(10);
  });

  it('each has ten different answers that fit under the bowls, and four to seven of them are right', () => {
    expect(failing(q => q.right.length + q.wrong.length !== BOWLS || q.right.length < 4 || q.right.length > 7)).toEqual([]);
    expect(failing(q => !different([...q.right, ...q.wrong]))).toEqual([]);
    expect(failing(q => [...q.right, ...q.wrong].some(o => o.trim() !== o || o.length < 2 || o.length > 24))).toEqual([]);
  });

  it('the texts are whole sentences, and nothing is there twice', () => {
    expect(failing(q => q.text.length > 80 || !q.text.endsWith('?'))).toEqual([]);
    expect(failing(q => q.fact.length < 30 || q.fact.length > 170 || !/^\p{Lu}.*[.!]$/u.test(q.fact))).toEqual([]);
    for (const key of ['id', 'text', 'fact'] as const) expect(different(TEN_QUESTIONS.map(q => q[key]))).toBe(true);
  });

  it('every question has a source on the web', () => {
    expect(failing(q => q.sources.length === 0 || !q.sources.every(s => URL.canParse(s) && s.startsWith('https://')))).toEqual([]);
  });
});
