import { randomBytes } from 'crypto';
import { io, type Socket } from 'socket.io-client';
import { PHYSICS, TABLE } from '../../shared/shuffleboard';
import { startOwnServer } from './ownServer';

// npm run attack: starts a server on this computer, tries to cheat in the games and to break into the server, and tells what
// stopped each attempt. The players it makes are deleted at the end. It ends with an error if any attempt succeeds.

const TTY = process.stdout.isTTY || !!process.env.FORCE_COLOR;
const paint = (code: string) => (text: string) => (TTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const [bold, dim, lime, red] = [paint('1'), paint('2'), paint('38;5;190'), paint('1;31')];

const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
// The messages of the server are read as they are
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Message = any;
interface Guest { id: number; name: string; token: string }
// What the server did, and whether that was right
interface Outcome { stopped: boolean; answer: string }

async function run() {
  console.log(dim('Starting a server of its own on this computer…'));
  const server = await startOwnServer();
  const { url } = server;
  const sockets: Socket[] = [];
  const accounts: { token: string; password?: string }[] = [];
  const results: boolean[] = [];

  const api = async (path: string, { method = 'POST', token, body }: { method?: string; token?: string; body?: unknown } = {}) => {
    const res = await fetch(`${url}/api${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as Message };
  };
  const tag = randomBytes(3).toString('hex');
  const guest = async (role: string): Promise<Guest> => {
    const { status, body } = await api('/auth/guest', { body: { username: `${role}${tag}` } });
    if (status !== 201) throw new Error(`Making a player failed: ${status} ${JSON.stringify(body)}`);
    accounts.push({ token: body.token });
    return { id: body.user.id, name: body.user.username, token: body.token };
  };
  const connect = async (player: Guest, game: 'flags' | 'shuffleboard') => {
    const socket = io(`${url}/${game}`, { auth: { token: player.token }, transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(socket);
    await new Promise<void>((done, fail) => { socket.once('connect', done); socket.once('connect_error', fail); });
    return socket;
  };
  const next = (socket: Socket, event: string, ms = 20_000) => new Promise<Message>((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`${event} did not come`)), ms);
    socket.once(event, data => { clearTimeout(timer); done(data); });
  });
  // True when the message does not come
  const silence = (socket: Socket, event: string, ms = 700) => next(socket, event, ms).then(() => false, () => true);

  const attempt = async (what: string, protection: string, file: string, act: () => Promise<Outcome>) => {
    const { stopped, answer } = await act().catch((err: Error) => ({ stopped: false, answer: `the attempt broke: ${err.message}` }));
    results.push(stopped);
    console.log(`\n${stopped ? lime('■ stopped') : red('■ GOT THROUGH')}  ${bold(what)}\n   ${answer}\n   ${dim(`${protection} (${file})`)}`);
  };

  try {
    const [cheater, victim] = [await guest('Cheater'), await guest('Victim')];

    // ---------- Cheating in a game ----------
    console.log(`\n${bold('Cheating in a game')}`);
    const solo = await connect(cheater, 'flags');
    const seen: { name: string; data: Message }[] = [];
    solo.onAny((name: string, data: Message) => seen.push({ name, data }));
    const { roomCode } = await solo.emitWithAck('fq:create', { solo: true });
    solo.emit('fq:join', { roomCode });
    await next(solo, 'fq:state');
    let question = next(solo, 'fq:question');
    solo.emit('fq:start', {});
    await question;

    await attempt('Look for the right answer in the messages before the reveal', 'The answer leaves the server only at the reveal', 'src/games/flags/rooms.ts', async () => {
      await wait(300);
      const leak = seen.find(m => /"(correctOption|truth|code)":/.test(JSON.stringify(m.data)));
      return { stopped: !leak, answer: leak ? `${leak.name} has the answer` : `${seen.length} messages, none of them tells which option is right` };
    });

    const reveal = next(solo, 'fq:reveal');
    solo.emit('fq:answer', { index: 0, value: 0 });
    const shown = await reveal;
    await attempt('See the right answer, and then change the own answer to it', 'The first answer counts, and only while the question is open', 'src/games/flags/game.ts', async () => {
      const before = shown.results[0].points;
      question = next(solo, 'fq:question');
      const room = next(solo, 'fq:room');
      solo.emit('fq:answer', { index: 0, value: shown.correctOption });
      const quiet = await silence(solo, 'fq:answered');
      const { players } = await room;
      return { stopped: quiet && players[0].score === before, answer: `The late answer was ignored. Points before: ${before}, after: ${players[0].score}` };
    });

    await question;
    await attempt('Claim that the answer took one millisecond and is worth 9999 points', 'The server measures the time and counts the points itself. Extra fields are thrown away', 'src/realtime/schemas.ts', async () => {
      await wait(1200);
      const [answered, end] = [next(solo, 'fq:answered'), next(solo, 'fq:reveal')];
      solo.emit('fq:answer', { index: 1, value: 0, elapsedMs: 1, points: 9999 });
      const { elapsedMs } = await answered;
      const { points } = (await end).results[0];
      return { stopped: elapsedMs > 1000 && points < 1000, answer: `The server measured ${elapsedMs} ms, and gave ${points} points` };
    });

    const host = await connect(victim, 'flags');
    const { roomCode: shared } = await host.emitWithAck('fq:create', {});
    host.emit('fq:join', { roomCode: shared });
    await next(host, 'fq:state');
    const thief = await connect(cheater, 'flags');
    thief.emit('fq:join', { roomCode: shared });
    await next(thief, 'fq:state');

    await attempt('Flood the room with a thousand messages', 'Every connection may send 15 messages a second (a burst of 30)', 'src/realtime/tokenBucket.ts', async () => {
      let through = 0;
      host.on('fq:room', () => { through += 1; });
      for (let i = 0; i < 1000; i++) host.emit('fq:settings', { settings: { hints: i % 3 } });
      await wait(900);
      return { stopped: through < 100, answer: `${Math.min(through, 1000)} of 1000 were handled${through < 1000 ? ', the rest were dropped' : ''}` };
    });

    await wait(2200);
    const open = next(thief, 'fq:question');
    host.emit('fq:start', {});
    await open;
    await attempt('Answer for another player', 'The player comes from the login of the connection, never from the message', 'src/realtime/socketAuth.ts', async () => {
      const answered = next(host, 'fq:answered');
      thief.emit('fq:answer', { index: 0, value: 0, userId: victim.id });
      const { userId } = await answered;
      return { stopped: userId === cheater.id, answer: `The answer was counted for ${userId === cheater.id ? `the cheater (${cheater.name}), not for ${victim.name}` : victim.name}` };
    });

    await attempt('Throw a weight faster than a hand can', 'The server calculates the throw, and refuses one that a hand could not make', 'src/games/shuffleboard/game.ts', async () => {
      const table = await connect(cheater, 'shuffleboard');
      const { roomCode: code } = await table.emitWithAck('sb:create', { solo: true });
      table.emit('sb:join', { roomCode: code });
      await next(table, 'sb:state');
      // The bot may begin, so both are sent until it is the own turn: first the impossible throw, and right after it an
      // ordinary one. The one that is played tells which of them was accepted.
      const own = new Promise<number[]>(done => { table.on('sb:thrown', ({ shot, byOtto }: { shot: number[]; byOtto: boolean }) => { if (!byOtto) done(shot); }); });
      const front = Math.round(TABLE.foul * 1000);
      // The numbers of a message end at 20 000
      const impossible = [0, front, 0, 20_000, 0];
      let played: number[] | null = null;
      void own.then(shot => { played = shot; });
      table.emit('sb:start', {});
      for (let i = 0; i < 90 && !played; i++) {
        for (const shot of [impossible, [0, front, 0, 3000, 0]]) for (const index of [0, 1]) table.emit('sb:throw', { index, shot });
        await wait(300);
      }
      if (!played) return { stopped: false, answer: 'It was never the turn of the cheater' };
      const speed = played[3]! / 1000;
      if (speed !== 3) return { stopped: false, answer: `A throw of ${speed} m/s was played` };
      return { stopped: true, answer: `A hand can throw ${PHYSICS.top} m/s. The throw of ${impossible[3]! / 1000} m/s was refused, and an ordinary one (${speed} m/s) was played` };
    });

    // ---------- Breaking into the server ----------
    console.log(`\n\n${bold('Breaking into the server')}`);
    await attempt('Forge a login', 'The signature is checked, and only HS256 is accepted', 'src/auth/tokens.ts', async () => {
      const part = (data: unknown) => Buffer.from(JSON.stringify(data)).toString('base64url');
      const claims = { ...JSON.parse(Buffer.from(cheater.token.split('.')[1]!, 'base64url').toString()), userId: victim.id };
      const unsigned = `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.`;
      const changed = `${cheater.token.split('.')[0]}.${part(claims)}.${cheater.token.split('.')[2]}`;
      const answers = [await api('/profile/me', { method: 'GET', token: unsigned }), await api('/profile/me', { method: 'GET', token: changed })].map(r => r.status);
      return { stopped: answers.every(status => status === 401 || status === 403), answer: `Without a signature: ${answers[0]}. With the player changed to ${victim.name}: ${answers[1]}` };
    });

    await attempt('Guess room codes', '15 different wrong codes in ten minutes for each player', 'src/realtime/joinGuard.ts', async () => {
      const guesser = await connect(cheater, 'flags');
      for (let tries = 1; tries <= 60; tries++) {
        const rejected = next(guesser, 'fq:joinRejected');
        guesser.emit('fq:join', { roomCode: `Z${String(tries).padStart(3, '0')}` });
        const { message } = await rejected;
        if (/Too many/.test(message)) return { stopped: true, answer: `Guess ${tries}: “${message}” There are about a million codes` };
        await wait(70);
      }
      return { stopped: false, answer: '60 guesses, and nobody stopped them' };
    });

    const secret = randomBytes(12).toString('base64url');
    const target = `Target${tag}`;
    const { status, body } = await api('/auth/register', { body: { username: target, password: secret } });
    if (status !== 201) throw new Error(`Making an account failed: ${status} ${JSON.stringify(body)}`);
    accounts.push({ token: body.token, password: secret });
    await attempt('Guess a password', 'The account is locked after wrong passwords, and an address may try 30 times in 15 minutes', 'src/middleware/loginGuard.ts', async () => {
      for (let tries = 1; tries <= 40; tries++) {
        const res = await api('/auth/login', { body: { username: target, password: `password${tries}` } });
        if (res.status === 429) {
          const right = await api('/auth/login', { body: { username: target, password: secret } });
          return { stopped: right.status === 429, answer: `Guess ${tries}: “${res.body.error}” Even the right password has to wait` };
        }
      }
      return { stopped: false, answer: '40 guesses, and nobody stopped them' };
    });

    await attempt('Write SQL into a login', 'Values never become a part of a query: $1, $2', 'src/routes/auth.ts', async () => {
      const answers: number[] = [];
      for (const username of [`' OR '1'='1`, `x'; DROP TABLE users; --`]) answers.push((await api('/auth/login', { body: { username, password: `' OR '1'='1` } })).status);
      const still = await api('/profile/me', { method: 'GET', token: victim.token });
      return { stopped: answers.every(s => s === 401) && still.status === 200, answer: `Two tries, answers ${answers.join(' and ')}. The table of users is still there` };
    });

    await attempt('Send a message that is too big', 'A connection that sends over 16 kB is closed', 'src/realtime/socketServer.ts', async () => {
      const big = await connect(cheater, 'flags');
      const closed = next(big, 'disconnect', 3000);
      big.emit('fq:join', { roomCode: 'x'.repeat(5_000_000) });
      const reason = await closed.catch(() => null);
      const alive = await api('/health', { method: 'GET' });
      return { stopped: reason !== null && alive.status === 200, answer: reason ? `5 MB sent. The connection was closed (${reason}), and the server is well` : '5 MB sent, and the connection is still open' };
    });

    await attempt('Make the server call an address inside its own network', 'Push messages go only to the push services of the browsers', 'src/utils/pushEndpoint.ts', async () => {
      const res = await api('/push/subscribe', { token: cheater.token, body: { subscription: { endpoint: 'http://169.254.169.254/latest/meta-data', keys: { p256dh: 'x'.repeat(87), auth: 'x'.repeat(22) } } } });
      return { stopped: res.status === 400, answer: `Answer ${res.status}: “${res.body.error}”` };
    });

    // ---------- What the server noticed ----------
    const events = new Map<string, number>();
    for (const line of server.log) {
      try {
        const { security, event } = JSON.parse(line);
        if (security) events.set(event, (events.get(event) ?? 0) + 1);
      } catch { /* not a line of JSON */ }
    }
    const noticed = [...events].map(([event, count]) => `${event} ${count}`).join(', ');
    if (noticed) console.log(`\n\n${bold('Security log of the server')}\n   ${noticed}`);
  } finally {
    sockets.forEach(s => s.disconnect());
    for (const { token, password } of accounts) {
      const res = await api('/profile/me', { method: 'DELETE', token, body: password ? { currentPassword: password } : {} }).catch(() => null);
      if (res?.status !== 200) console.log(red(`   Deleting a test player failed (${res?.status})`));
    }
    await server.stop();
  }
  const through = results.filter(stopped => !stopped).length;
  console.log(`\n${through ? red(`${through} of ${results.length} got through`) : lime(bold(`${results.length} attempts, all stopped.`))} ${dim('The players of this run were deleted.')}\n`);
  process.exitCode = through ? 1 : 0;
}

run().catch(err => { console.error(err); process.exit(1); });
