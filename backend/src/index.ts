import 'dotenv/config';
import { createServer } from 'http';
import { pool } from './db/pool';
import { app } from './app';
import { createSocketServer } from './realtime/socketServer';
import { purgeExpiredVerifications } from './auth/emailVerification';

// Käynnistys: ympäristön tarkistus, HTTP- ja Socket.IO-palvelin samaan porttiin, hallittu sammutus.
// Sovelluksen osat: app.ts (REST ja frontend), realtime/ (yhteydet), games/ (pelit).

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  console.error('JWT_SECRET ja DATABASE_URL pitää asettaa ympäristömuuttujiin');
  process.exit(1);
}

const httpServer = createServer(app);
const io = createSocketServer(httpServer);

// Odottamaton virhe kirjataan lokiin sen sijaan että koko palvelin kaatuisi
process.on('unhandledRejection', err => console.error('Käsittelemätön virhe:', err));
process.on('uncaughtException', err => console.error('Odottamaton virhe:', err));

// Vahvistamatta jääneet sähköpostiosoitteet poistetaan tunnin välein (voimassa vuorokauden)
setInterval(() => {
  purgeExpiredVerifications().catch(err => console.error('Vahvistusten siivous epäonnistui', err));
}, 60 * 60 * 1000).unref();

const PORT = process.env.PORT || 3001;
httpServer.listen(PORT, () => console.log(`Server running on port ${PORT}`));

// Hallittu sammutus (esim. Render julkaisee uuden version): suljetaan yhteydet siististi
process.on('SIGTERM', () => {
  console.log('SIGTERM: sammutetaan palvelin');
  io.close();
  httpServer.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
});

// Integraatiotestit käynnistävät palvelimen satunnaisessa portissa (PORT=0) ja tarvitsevat sen osoitteen
export { app, httpServer, io };
