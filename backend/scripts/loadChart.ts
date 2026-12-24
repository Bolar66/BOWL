// The picture of the load test: the time of an answer, how busy the server is and its memory, over the same number of games

export interface Step { rooms: number; messages: number; half: number; most: number; busy: number; memoryMb: number; broken: number }

// The biggest number of games before the server got slow
export const lastGood = (steps: readonly Step[], slowMs: number) => steps.filter(s => s.most <= slowMs && !s.broken).slice(-1)[0];

// What the free service of the app gives
export const FREE = { core: 0.1, memoryMb: 512 };

const [INK, SOFT, LINE, PAPER, BLUE] = ['#14170F', '#5B614E', '#DADDCF', '#F7F8F1', '#2563A8'];
const [WIDTH, LEFT, RIGHT, HEIGHT] = [820, 64, 756, 112];
const TOPS = [142, 312, 482];
const BOTTOM = TOPS[2]! + HEIGHT;
const text = (x: number, y: number, content: string, { size = 14, fill = SOFT, anchor = 'start', weight = 400 } = {}) =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}">${content}</text>`;
const nice = (max: number) => [2, 4, 10, 20, 40, 60, 100, 200, 400, 1000, 2000, 4000].find(n => n >= max) ?? max;
const thousands = (n: number) => n.toLocaleString('en-GB');

export function drawLoad(steps: readonly Step[], { slowMs, computer, node }: { slowMs: number; computer: string; node: string }): string {
  const widest = steps[steps.length - 1]!.rooms;
  const good = lastGood(steps, slowMs)!;
  const x = (rooms: number) => LEFT + (rooms / widest) * (RIGHT - LEFT);
  const panel = (top: number, title: string, unit: string, value: (s: Step) => number, limit?: { at: number; name: string }) => {
    const max = nice(Math.max(...steps.map(value), limit?.at ?? 0));
    const y = (v: number) => top + HEIGHT - (v / max) * HEIGHT;
    const grid = [0, 0.5, 1].map(k => `<line x1="${LEFT}" x2="${RIGHT}" y1="${y(k * max)}" y2="${y(k * max)}" stroke="${LINE}"/>${text(LEFT - 10, y(k * max) + 5, thousands(k * max), { anchor: 'end', size: 13 })}`);
    return [
      text(LEFT, top - 14, `${title}, ${unit}`, { fill: INK, weight: 600 }), ...grid,
      limit ? `<line x1="${LEFT}" x2="${RIGHT}" y1="${y(limit.at)}" y2="${y(limit.at)}" stroke="${INK}" stroke-dasharray="2 5"/>${text(LEFT + 8, y(limit.at) - 7, limit.name, { size: 13 })}` : '',
      `<polyline points="${steps.map(s => `${x(s.rooms).toFixed(1)},${y(value(s)).toFixed(1)}`).join(' ')}" fill="none" stroke="${BLUE}" stroke-width="2" stroke-linejoin="round"/>`,
      ...steps.map(s => `<circle cx="${x(s.rooms).toFixed(1)}" cy="${y(value(s)).toFixed(1)}" r="4" fill="${BLUE}" stroke="${PAPER}" stroke-width="2"/>`),
      text(RIGHT + 8, y(value(steps[steps.length - 1]!)) + 5, thousands(Math.round(value(steps[steps.length - 1]!))), { fill: INK, weight: 600 }),
    ].join('');
  };
  const games = thousands(good.rooms);
  const slowed = good !== steps[steps.length - 1];
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(k => text(x(k * widest), BOTTOM + 24, thousands(Math.round(k * widest)), { anchor: 'middle', size: 13 }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} 690" font-family="Inter, 'Segoe UI', system-ui, sans-serif" role="img" aria-label="One server had ${games} games at the same time and answered in ${good.most.toFixed(0)} milliseconds">
<rect width="${WIDTH}" height="690" rx="18" fill="${PAPER}"/>
${text(LEFT - 30, 50, slowed ? `The server got slow after ${games} games at the same time` : `${games} games at the same time, and still an answer in ${good.most.toFixed(0)} ms`, { size: 25, fill: INK, weight: 700 })}
${text(LEFT - 30, 77, `${thousands(good.rooms * 2)} players in three games, and ${thousands(good.messages)} messages a second to them, from one process.`)}
${text(LEFT - 30, 97, slowed ? `Slower than ${slowMs} ms can be felt in a game.` : 'The test ends here, because one computer cannot open many more connections to itself.')}
${panel(TOPS[0]!, 'Time of an answer (95 % are faster)', 'ms', s => s.most)}
${panel(TOPS[1]!, 'How much of the time the server is busy', '%', s => s.busy * 100, { at: FREE.core * 100, name: 'The free service of the app has a tenth of a core' })}
${panel(TOPS[2]!, 'Memory', 'MB', s => s.memoryMb, { at: FREE.memoryMb, name: `The free service has ${FREE.memoryMb} MB` })}
${ticks.join('')}
${text((LEFT + RIGHT) / 2, BOTTOM + 48, 'Games at the same time, two players in each', { anchor: 'middle', fill: INK })}
${text(LEFT - 30, 674, `Measured on one computer (${computer}, Node ${node}), without the network and the database.`, { size: 12 })}
</svg>
`;
}
