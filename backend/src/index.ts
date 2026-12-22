import 'dotenv/config';
import { createServer } from 'http';
import { pool } from './db/pool';
import { app } from './app';
import { createSocketServer } from './realtime/socketServer';
import { purgeExpiredVerifications } from './auth/emailVerification';
import { purgeExpiredResets } from './auth/passwordReset';
import { purgeExpiredSessions } from './auth/tokens';
import { purgeGamesWithoutPlayers, purgeUnusedGuests } from './auth/guests';
import { purgeOldSecurityEvents } from './security/events';
import { purgeOldRequests } from './db/friendRequests';
import { purgeOldFaults } from './monitoring/clientFaults';
import { alertCrash, countTrouble } from './monitoring/alerts';
import { leaveRoomsToNextServer, purgeSavedRooms, saveRooms } from './games/savedRooms';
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
  leaveRoomsToNextServer();
  try {
    logger.info({ rooms: await saveRooms({ crashed }) }, 'rooms saved');
  } catch (err) { logger.error({ err }, 'saving the rooms failed'); }
  io.close();
  httpServer.close();
  await told;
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

// Every hour: expired logins, guest accounts that have not been used for 90 days, e-mail addresses that were never
// verified (valid for a day), reset links (valid for an hour), security events older than 90 days and faults that have not been seen and friend requests that have been answered for
// 30 days are deleted (privacy: nothing is kept without a reason)
setInterval(() => {
  purgeExpiredSessions().catch(err => logger.error({ err }, 'cleaning up logins failed'));
  purgeUnusedGuests().then(purgeGamesWithoutPlayers).catch(err => logger.error({ err }, 'cleaning up guest accounts failed'));
  purgeExpiredVerifications().catch(err => logger.error({ err }, 'cleaning up verifications failed'));
  purgeExpiredResets().catch(err => logger.error({ err }, 'cleaning up reset links failed'));
  purgeOldSecurityEvents().catch(err => logger.error({ err }, 'cleaning up security events failed'));
  purgeSavedRooms().catch(err => logger.error({ err }, 'cleaning up saved rooms failed'));
  purgeOldFaults().catch(err => logger.error({ err }, 'cleaning up faults failed'));
  purgeOldRequests().catch(err => logger.error({ err }, 'cleaning up friend requests failed'));
  if (!mailAvailable()) void checkMail();
}, 60 * 60 * 1000).unref();

void checkMail();
// The rooms of the previous server that nobody came back to
setTimeout(() => purgeSavedRooms().catch(err => logger.error({ err }, 'cleaning up saved rooms failed')), 6 * 60 * 1000).unref();

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => logger.info({ port: PORT }, 'server running'));

// Render is releasing a new version, which is already running
process.on('SIGTERM', () => {
  logger.info('SIGTERM: shutting down');
  void stop({ crashed: false });
});

// The integration tests start the server on a random port (PORT=0) and need its address
export { app, httpServer, io };
