import 'dotenv/config';
import { createServer } from 'http';
import { pool } from './db/pool';
import { app } from './app';
import { createSocketServer } from './realtime/socketServer';
import { purgeExpiredVerifications } from './auth/emailVerification';
import { purgeExpiredSessions } from './auth/tokens';
import { purgeGamesWithoutPlayers, purgeUnusedGuests } from './auth/guests';
import { purgeOldSecurityEvents } from './security/events';
import { purgeOldFaults } from './monitoring/clientFaults';
import { countTrouble } from './monitoring/alerts';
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

// An unexpected error is logged instead of bringing down the whole server
process.on('unhandledRejection', err => logger.error({ err }, 'unhandled rejection'));
process.on('uncaughtException', err => logger.error({ err }, 'uncaught exception'));

// Every hour: expired logins, guest accounts that have not been used for 90 days, e-mail addresses that were never
// verified (valid for a day), security events older than 90 days and faults that have not been seen for 30 days are
// deleted (privacy: nothing is kept without a reason)
setInterval(() => {
  purgeExpiredSessions().catch(err => logger.error({ err }, 'cleaning up logins failed'));
  purgeUnusedGuests().then(purgeGamesWithoutPlayers).catch(err => logger.error({ err }, 'cleaning up guest accounts failed'));
  purgeExpiredVerifications().catch(err => logger.error({ err }, 'cleaning up verifications failed'));
  purgeOldSecurityEvents().catch(err => logger.error({ err }, 'cleaning up security events failed'));
  purgeOldFaults().catch(err => logger.error({ err }, 'cleaning up faults failed'));
  if (!mailAvailable()) void checkMail();
}, 60 * 60 * 1000).unref();

void checkMail();

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => logger.info({ port: PORT }, 'server running'));

// Clean shutdown (e.g. Render is releasing a new version): connections are closed properly
process.on('SIGTERM', () => {
  logger.info('SIGTERM: shutting down');
  io.close();
  httpServer.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
});

// The integration tests start the server on a random port (PORT=0) and need its address
export { app, httpServer, io };
