import 'dotenv/config';
import { createServer } from 'http';
import { pool } from './db/pool';
import { app } from './app';
import { createSocketServer } from './realtime/socketServer';
import { purgeExpiredVerifications } from './auth/emailVerification';
import { purgeOldSecurityEvents } from './security/events';
import { logger } from './utils/logger';

// Käynnistys: ympäristön tarkistus, HTTP- ja Socket.IO-palvelin samaan porttiin, hallittu sammutus.
// Sovelluksen osat: app.ts (REST ja frontend), realtime/ (yhteydet), games/ (pelit).

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  logger.error('JWT_SECRET ja DATABASE_URL pitää asettaa ympäristömuuttujiin');
  process.exit(1);
}

const httpServer = createServer(app);
const io = createSocketServer(httpServer);

// Odottamaton virhe kirjataan lokiin sen sijaan että koko palvelin kaatuisi
process.on('unhandledRejection', err => logger.error({ err }, 'Käsittelemätön virhe'));
process.on('uncaughtException', err => logger.error({ err }, 'Odottamaton virhe'));

// Tunnin välein: vahvistamatta jääneet sähköpostiosoitteet (voimassa vuorokauden) ja yli 90 päivää
// vanhat tietoturvatapahtumat poistetaan (tietosuoja: ei säilytetä turhaan)
setInterval(() => {
  purgeExpiredVerifications().catch(err => logger.error({ err }, 'Vahvistusten siivous epäonnistui'));
  purgeOldSecurityEvents().catch(err => logger.error({ err }, 'Tietoturvatapahtumien siivous epäonnistui'));
}, 60 * 60 * 1000).unref();

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => logger.info({ port: PORT }, 'palvelin käynnissä'));

// Hallittu sammutus (esim. Render julkaisee uuden version): suljetaan yhteydet siististi
process.on('SIGTERM', () => {
  logger.info('SIGTERM: sammutetaan palvelin');
  io.close();
  httpServer.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
});

// Integraatiotestit käynnistävät palvelimen satunnaisessa portissa (PORT=0) ja tarvitsevat sen osoitteen
export { app, httpServer, io };
