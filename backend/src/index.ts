import 'dotenv/config';
import { createServer } from 'http';
import { pool } from './db/pool';
import { app } from './app';
import { createSocketServer, tellAboutUpdate } from './realtime/socketServer';
import { startCleanUps } from './db/cleanup';
import { alertCrash, countTrouble } from './monitoring/alerts';
import { leaveRoomsToNextServer, saveRooms } from './games/savedRooms';
import { sendWaitingReports } from './games/trivia/reports';
import { checkMail, mailAvailable } from './utils/mailer';
import { logger, watchErrors } from './utils/logger';

// Start-up: checks the environment, runs HTTP and Socket.IO on the same port, shuts down cleanly. Parts of
// the app: app.ts (REST and frontend), realtime/ (connections), games/ (the games).

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  logger.error('JWT_SECRET and DATABASE_URL must be set as environment variables');
  process.exit(1);
}

watchErrors(() => countTrouble('server_error'));

const httpServer = createServer(app);
const io = createSocketServer(httpServer);

// Stops the server so that the games go on in the next one: the rooms are saved, and only then the connections are closed,
// because the devices of the players connect again at once.
let stopping = false;
async function stop({ crashed }: { crashed: boolean }) {
  if (stopping) return;
  stopping = true;
  // Whatever happens, the process ends
  setTimeout(() => process.exit(crashed ? 1 : 0), 8_000).unref();
  const told = crashed ? alertCrash().catch(err => logger.error({ err }, 'telling about the crash failed')) : null;
  // A server that has crashed is started again as it was
  if (!crashed) tellAboutUpdate(io);
  leaveRoomsToNextServer();
  try {
    logger.info({ rooms: await saveRooms({ crashed }) }, 'rooms saved');
  } catch (err) { logger.error({ err }, 'saving the rooms failed'); }
  io.close();
  httpServer.close();
  await Promise.all([told, sendWaitingReports()]);
  // A result that is being saved gets a moment
  await new Promise(resolve => setTimeout(resolve, 500));
  await pool.end().catch(err => logger.error({ err }, 'closing the database connections failed'));
  process.exit(crashed ? 1 : 0);
}

// A promise that nobody waited for has failed: usually one message or query of one player, so the server goes on
process.on('unhandledRejection', err => logger.error({ err }, 'unhandled rejection'));
// An error that nothing caught: the state of the program is not known any more, so the server is started again. Render does it
// when the process ends.
process.on('uncaughtException', err => {
  logger.fatal({ err }, 'uncaught exception: starting again');
  void stop({ crashed: true });
});

startCleanUps();

void checkMail();
setInterval(() => { if (!mailAvailable()) void checkMail(); }, 60 * 60 * 1000).unref();

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => logger.info({ port: PORT }, 'server running'));

// Render is releasing a new version, which is already running
process.on('SIGTERM', () => {
  logger.info('SIGTERM: shutting down');
  void stop({ crashed: false });
});

// The integration tests start the server on a random port (PORT=0) and need its address
export { app, httpServer, io };
