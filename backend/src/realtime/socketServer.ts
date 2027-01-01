import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { authenticateSocket, type AuthedSocket } from './socketAuth';
import { attachPresence, userConnected, userDisconnected } from './presence';
import { attachFlagQuiz } from '../games/flags/handlers';
import { attachKpsl } from '../games/kpsl/handlers';
import { attachKnockout } from '../games/knockout/handlers';
import { attachFiftyTwo } from '../games/fiftyTwo/handlers';
import { attachHoldem } from '../games/holdem/handlers';
import { attachLastCard } from '../games/lastCard/handlers';
import { attachShuffleboard } from '../games/shuffleboard/handlers';
import { attachTrivia } from '../games/trivia/handlers';
import { frontendOrigins } from '../web/frontendOrigin';
import { onTokensRevoked } from '../auth/tokens';
import { limitConnections } from './connectionLimit';

// Real-time connections. Every namespace requires a login (JWT):
// /              rock-paper-scissors
// /flags         flag quiz
// /trivia        trivia quiz
// /shuffleboard  shuffleboard
// /knockout      a knockout cup of rock-paper-scissors
// /last-card     Last Card, a card game
// /fifty-two     52, a card game with poker hands and tricks
// /holdem        Texas hold'em, poker with play chips
// /presence      app-wide presence and notices (invites, friend requests)
const NAMESPACES = ['/', '/flags', '/trivia', '/shuffleboard', '/knockout', '/last-card', '/fifty-two', '/holdem', '/presence'];

export function createSocketServer(httpServer: HttpServer): Server {
  // The same CORS limit as in the REST API. Connections are authenticated with a JWT (no cookies), so a
  // connection opened by another site cannot use the visitor's account. Game messages are small: 16 kB is
  // plenty (the default of 1 MB would let someone flood the memory)
  const io = new Server(httpServer, { cors: { origin: frontendOrigins() }, maxHttpBufferSize: 16 * 1024 });
  io.use(authenticateSocket);

  // Connections of a login that has ended (logging out, password change or reset, account deletion) are closed at once
  onTokensRevoked((userId, sessionId) => {
    for (const ns of io._nsps.values()) {
      for (const socket of ns.sockets.values() as Iterable<AuthedSocket>) {
        if (socket.userId === userId && (sessionId === undefined || socket.sessionId === sessionId)) socket.disconnect(true);
      }
    }
  });

  const presenceNs = io.of('/presence');
  presenceNs.use(authenticateSocket);
  presenceNs.on('connection', (socket: AuthedSocket) => {
    const userId = socket.userId!;
    socket.join(`user:${userId}`);
    userConnected(userId);
    socket.on('disconnect', () => userDisconnected(userId));
  });
  attachPresence(presenceNs);

  const flagsNs = io.of('/flags');
  flagsNs.use(authenticateSocket);
  attachFlagQuiz(flagsNs);

  const triviaNs = io.of('/trivia');
  triviaNs.use(authenticateSocket);
  attachTrivia(triviaNs);

  const shuffleboardNs = io.of('/shuffleboard');
  shuffleboardNs.use(authenticateSocket);
  attachShuffleboard(shuffleboardNs);

  const knockoutNs = io.of('/knockout');
  knockoutNs.use(authenticateSocket);
  attachKnockout(knockoutNs);

  const lastCardNs = io.of('/last-card');
  lastCardNs.use(authenticateSocket);
  attachLastCard(lastCardNs);

  const fiftyTwoNs = io.of('/fifty-two');
  fiftyTwoNs.use(authenticateSocket);
  attachFiftyTwo(fiftyTwoNs);

  const holdemNs = io.of('/holdem');
  holdemNs.use(authenticateSocket);
  attachHoldem(holdemNs);

  attachKpsl(io.of('/'));
  for (const name of NAMESPACES) limitConnections(io.of(name));
  return io;
}

// A new version takes over. The apps can then tell why the connection goes away for a moment.
export function tellAboutUpdate(io: Server) {
  for (const name of NAMESPACES) io.of(name).emit('server:updating');
}
