import jwt from 'jsonwebtoken';
import { io, type Socket } from 'socket.io-client';

// The players of the load test, in a process of their own. The main script tells how many rooms to add, and every room has two
// players who play one game after another: they think for a while, answer, throw and start again.

const url = process.env.LOAD_URL!;
const secret = process.env.LOAD_SECRET!;
const GAMES = ['flags', 'trivia', 'shuffleboard'] as const;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Message = any;

let received = 0;
let broken = 0;
let rooms = 0;
// When something last happened in each room, so that a room that has stopped does not count as a game
const lastMove = new Map<number, number>();
const STOPPED_MS = 45_000;
const think = (from: number, to: number, act: () => void) => setTimeout(act, from + Math.random() * (to - from));

async function player(userId: number, game: (typeof GAMES)[number], room: number): Promise<Socket> {
  const token = jwt.sign({ userId, username: `Bot${userId}`, tv: 0 }, secret, { algorithm: 'HS256', expiresIn: '1h' });
  const socket = io(`${url}/${game}`, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false });
  socket.onAny(() => { received += 1; lastMove.set(room, performance.now()); });
  socket.on('disconnect', () => { broken += 1; });
  await new Promise<void>((done, fail) => { socket.once('connect', done); socket.once('connect_error', fail); });
  return socket;
}

const PLAY = {
  flags(s: Socket) {
    s.on('fq:question', ({ index, options }: Message) => think(1500, 7000, () => s.emit('fq:answer', { index, value: options ? Math.floor(Math.random() * options.length) : 'Finland' })));
  },
  trivia(s: Socket, me: number) {
    s.on('tv:opening', (o: Message) => think(o.introMs + 1000, o.introMs + 4000, () => s.emit('tv:openingAnswer', { value: 20 })));
    s.on('tv:chips', () => think(500, 2500, () => s.emit('tv:chipsDone')));
    s.on('tv:topics', (o: Message) => { if (o.chooserId === me) think(1000, 4000, () => s.emit('tv:pickTopic', { topic: o.topics[0] })); });
    s.on('tv:question', ({ index, options, stick }: Message) => think(2500, 9000, () => s.emit('tv:answer', { index, value: stick ? stick.min : options ? 0 : true })));
  },
  shuffleboard(s: Socket) {
    let table: Message = null;
    // Both try: the server takes the throw only from the one whose turn it is
    const turn = () => { if (table) think(2000, 6000, () => s.emit('sb:throw', { index: table.index, shot: [0, 1000, Math.round(Math.random() * 60 - 30), 2500 + Math.round(Math.random() * 900), 0] })); };
    s.on('sb:started', (d: Message) => { table = d.table; turn(); });
    s.on('sb:thrown', (d: Message) => { const { index } = d; table = d.next; think(3000, 4500, () => s.emit('sb:shown', { index })); if (table) setTimeout(turn, 4500); });
  },
};
const PREFIX = { flags: 'fq', trivia: 'tv', shuffleboard: 'sb' } as const;

async function openRoom(number: number) {
  const game = GAMES[number % GAMES.length]!;
  const prefix = PREFIX[game];
  const ids = [number * 2 + 1, number * 2 + 2];
  const [host, guest] = await Promise.all(ids.map(id => player(id, game, number)));
  PLAY[game](host!, ids[0]!);
  PLAY[game](guest!, ids[1]!);
  const { roomCode } = await host!.emitWithAck(`${prefix}:create`, {});
  const joined = Promise.all([host!, guest!].map(s => new Promise(done => { s.once(`${prefix}:state`, done); })));
  host!.emit(`${prefix}:join`, { roomCode });
  guest!.emit(`${prefix}:join`, { roomCode });
  await joined;
  const start = () => host!.emit(`${prefix}:start`, {});
  host!.on(`${prefix}:over`, () => think(1500, 3000, start));
  start();
  rooms += 1;
}

process.on('message', async ({ from, count }: { from: number; count: number }) => {
  // A few at a time: making the rooms is not what is measured
  const numbers = Array.from({ length: count }, (_, i) => from + i);
  const open = async () => { for (let n = numbers.shift(); n !== undefined; n = numbers.shift()) await openRoom(n).catch(() => { broken += 1; }); };
  await Promise.all(Array.from({ length: 12 }, open));
  process.send!({ ready: true });
});
setInterval(() => {
  const now = performance.now();
  process.send!({ received, broken, rooms, stopped: [...lastMove.values()].filter(at => now - at > STOPPED_MS).length });
}, 500);
