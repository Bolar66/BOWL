import { fork, type ChildProcess } from 'child_process';
import { randomBytes } from 'crypto';
import { writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';
import { drawLoad, lastGood, type Step } from './loadChart';
import { startOwnServer } from './ownServer';
import type { Vitals } from './withoutDatabase';

// npm run load: fills a server on this computer with rooms of two bots until it gets slow or the computer cannot open more
// connections to itself (Windows has about 16,000), and draws docs/load-test.svg. The
// rooms play the Flag Quiz, Brain Bowl and Shuffleboard in equal numbers. The server uses one core of the processor, and the
// bots are in processes of their own.

const STEPS = [100, 300, 600, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7000];
// Slower than this can be felt in a game
const SLOW_MS = 100;
const WORKERS = 5;
const MEASURE_MS = 5_000;
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

async function run() {
  const secret = randomBytes(32).toString('hex');
  const server = await startOwnServer({ preload: './scripts/withoutDatabase.ts', env: { JWT_SECRET: secret, DATABASE_URL: 'postgres://nobody@127.0.0.1:1/nothing', LOG_LEVEL: 'error' } });
  let vitals: Vitals = { busyMs: 0, idleMs: 0, memoryMb: 0 };
  server.process.on('message', data => { vitals = data as Vitals; });

  const workers = Array.from({ length: WORKERS }, () => fork(path.join(__dirname, 'loadBots.ts'), { env: { ...process.env, LOAD_URL: server.url, LOAD_SECRET: secret }, execArgv: ['--import', 'tsx'] }));
  const counts = new Map<ChildProcess, { received: number; broken: number; rooms: number; stopped: number }>();
  for (const worker of workers) worker.on('message', data => { if ('received' in (data as object)) counts.set(worker, data as never); });
  const total = (key: 'received' | 'broken' | 'rooms' | 'stopped') => [...counts.values()].reduce((sum, c) => sum + c[key], 0);

  // These only ask what time it is, as every device does during a game. This process has nothing else to do, so the time is that
  // of the server and not of a busy bot.
  const askers = await Promise.all(Array.from({ length: 6 }, async (_, i) => {
    const token = jwt.sign({ userId: 9_000_000 + i, username: `Asker${i}`, tv: 0 }, secret, { algorithm: 'HS256' });
    const socket = io(`${server.url}/flags`, { auth: { token }, transports: ['websocket'], forceNew: true });
    await new Promise<void>(done => { socket.once('connect', done); });
    return socket;
  }));
  let times: number[] = [];
  const asking = setInterval(() => askers.forEach((socket, i) => setTimeout(() => {
    const asked = performance.now();
    socket.emit('fq:time', () => { times.push(performance.now() - asked); });
  }, i * 16)), 100);

  console.log(`${os.cpus()[0]!.model.trim()}, Node ${process.version}. Two bots in every room.\n`);
  console.log('rooms  players  messages/s  half of answers  95 % of answers  server busy  memory');
  const steps: Step[] = [];
  try {
    let open = 0;
    for (const target of STEPS) {
      const each = (target - open) / WORKERS;
      await Promise.all(workers.map((worker, i) => new Promise<void>(done => {
        const ready = (data: unknown) => { if ((data as { ready?: boolean }).ready) { worker.off('message', ready); done(); } };
        worker.on('message', ready);
        const from = open + Math.round(each * i);
        worker.send({ from, count: open + Math.round(each * (i + 1)) - from });
      })));
      open = target;
      await wait(1_500);
      times = [];
      const [before, receivedBefore] = [vitals, total('received')];
      await wait(MEASURE_MS);
      const sorted = [...times].sort((a, b) => a - b);
      const step: Step = {
        rooms: total('rooms'), messages: Math.round((total('received') - receivedBefore) / (MEASURE_MS / 1000)), half: percentile(sorted, 0.5), most: percentile(sorted, 0.95),
        busy: (vitals.busyMs - before.busyMs) / (vitals.busyMs + vitals.idleMs - before.busyMs - before.idleMs), memoryMb: vitals.memoryMb, broken: total('broken') + total('stopped'),
      };
      steps.push(step);
      console.log([
        String(step.rooms).padStart(5), String(step.rooms * 2).padStart(8), String(step.messages).padStart(11), `${step.half.toFixed(1)} ms`.padStart(16), `${step.most.toFixed(1)} ms`.padStart(16),
        `${Math.round(step.busy * 100)} %`.padStart(12), `${Math.round(step.memoryMb)} MB`.padStart(7),
      ].join(' ') + (step.broken ? `  ${total('broken')} connections broke, ${total('stopped')} rooms stopped` : ''));
      if (step.most > SLOW_MS || step.broken > 0) break;
    }
  } finally {
    clearInterval(asking);
    askers.forEach(s => s.disconnect());
    workers.forEach(worker => worker.kill());
    await server.stop();
  }
  const good = lastGood(steps, SLOW_MS);
  if (!good) throw new Error('Even the first step was slow');
  const file = path.join(__dirname, '../../docs/load-test.svg');
  writeFileSync(file, drawLoad(steps, { slowMs: SLOW_MS, computer: os.cpus()[0]!.model.trim().replace(/\(R\)|\(TM\)|\d+th Gen /g, '').trim(), node: process.version }));
  console.log(`\n${good.rooms} games (${good.rooms * 2} players) at the same time: 95 % of the answers came in ${good.most.toFixed(0)} ms. Drawn in docs/load-test.svg.`);
}

run().then(() => process.exit(0), err => { console.error(err); process.exit(1); });
