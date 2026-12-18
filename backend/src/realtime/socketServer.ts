import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { authenticateSocket, type AuthedSocket } from './socketAuth';
import { attachPresence, userConnected, userDisconnected } from './presence';
import { attachFlagQuiz } from '../games/flags/handlers';
import { attachKpsl } from '../games/kpsl/handlers';
import { frontendOrigins } from '../web/frontendOrigin';

// Reaaliaikayhteydet. Jokainen nimiavaruus vaatii kirjautumisen (JWT):
//   /          kivi-paperi-sakset
//   /flags     lippuvisa
//   /presence  sovelluksen laajuinen paikallaolo ja ilmoitukset (kutsut, kaveripyynnöt)
export function createSocketServer(httpServer: HttpServer): Server {
  // Sama CORS-rajaus kuin REST-rajapinnalla. Yhteydet tunnistetaan JWT:llä (ei evästeitä),
  // joten vieraan sivun avaama yhteys ei pääse käyttäjän tunnuksiin käsiksi.
  const io = new Server(httpServer, { cors: { origin: frontendOrigins() } });
  io.use(authenticateSocket);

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

  attachKpsl(io.of('/'));
  return io;
}
