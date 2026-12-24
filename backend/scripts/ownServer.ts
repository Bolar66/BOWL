import { spawn, type ChildProcess } from 'child_process';
import { createServer } from 'net';
import path from 'path';

// A server of its own for a script: started on a free port of this computer, and stopped at the end. Nothing else can be given
// as the target, so these scripts cannot disturb a server that somebody uses.

const freePort = () => new Promise<number>((done, fail) => {
  const probe = createServer().once('error', fail).listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => done(port));
  });
});

export interface OwnServer { url: string; process: ChildProcess; log: string[]; stop: () => Promise<void> }

export async function startOwnServer({ preload, env = {} }: { preload?: string; env?: NodeJS.ProcessEnv } = {}): Promise<OwnServer> {
  const port = await freePort();
  const imports = ['tsx', ...(preload ? [preload] : [])].flatMap(name => ['--import', name]);
  const child = spawn(process.execPath, [...imports, 'src/index.ts'], {
    cwd: path.join(__dirname, '..'),
    // No e-mails and no pushes to phones from a server that is attacked or crowded on purpose
    env: { ...process.env, PORT: String(port), NODE_ENV: 'development', LOG_LEVEL: 'info', SMTP_PASSWORD: '', SMTP_HOST: '', FEEDBACK_EMAIL: '', ALERT_EMAIL: '', VAPID_PRIVATE_KEY: '', VAPID_PUBLIC_KEY: '', FRONTEND_URL: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const log: string[] = [];
  const keep = (data: Buffer) => { log.push(...data.toString().split('\n').filter(Boolean)); if (log.length > 5000) log.splice(0, 1000); };
  child.stdout!.on('data', keep);
  child.stderr!.on('data', keep);
  const ended = new Promise<void>(done => { child.once('exit', () => done()); });
  process.once('exit', () => { child.kill(); });

  const url = `http://127.0.0.1:${port}`;
  for (let tries = 0; ; tries++) {
    if (child.exitCode !== null || tries > 150) { child.kill(); throw new Error(`The server did not start:\n${log.slice(-5).join('\n')}`); }
    const ready = await fetch(`${url}/api/health`).then(res => res.ok, () => false);
    if (ready) break;
    await new Promise(done => setTimeout(done, 200));
  }
  return { url, process: child, log, stop: async () => { child.kill(); await ended; } };
}
