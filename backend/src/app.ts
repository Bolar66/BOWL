import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { pool } from './db/pool';
import authRoutes from './routes/auth';
import gameRoutes from './routes/games';
import profileRoutes from './routes/profile';
import feedbackRoutes from './routes/feedback';
import friendRoutes from './routes/friends';
import pushRoutes from './routes/push';
import flagRoutes from './routes/flags';
import { frontendOrigins, serveLegacyOrigin } from './web/frontendOrigin';
import { FRONTEND_DIR } from './web/paths';
import { apiLimit } from './middleware/rateLimit';
import { requestLogger } from './utils/logger';

// HTTP-puoli: tietoturvaotsakkeet, REST-rajapinta ja tuotannossa myös frontendin build.
const isProduction = process.env.NODE_ENV === 'production';

export const app = express();
// Render (ja muut palvelut) välittävät pyynnöt proxyn kautta — oikea IP pyyntörajoitusta varten
app.set('trust proxy', 1);
// Jokaisesta pyynnöstä yksi JSON-lokirivi (metodi, polku, tila, kesto); virheet kirjataan req.log-loggerilla
app.use(requestLogger);
// CORS: vain oma frontend saa kutsua rajapintaa selaimesta toisesta osoitteesta.
// Ilman FRONTEND_URL:ia sallitaan vain sama osoite (kehityksessä Viten proxy).
const allowedOrigins = frontendOrigins();
app.use(cors({ origin: allowedOrigins }));
// Perustason tietoturvaotsakkeet: ei upotusta muiden sivuille, ei MIME-arvailua, ei viittaajan vuotamista
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProduction) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});
// Rajapinta palauttaa vain JSONia ja lippukuvia: selain ei saa ajaa sen vastauksista mitään
// (esim. skriptiä SVG-kuvan sisällä), eikä niitä saa upottaa muille sivuille.
app.use(['/api', '/socket.io'], (_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  next();
});
app.disable('x-powered-by');
// Pyynnön enimmäiskoko: profiilin muokkaukseen mahtuvat profiili- ja taustakuva, muualle riittää pieni.
// Pieni raja estää muistin tulvittamisen isoilla pyynnöillä.
app.use('/api/profile', express.json({ limit: '700kb' }));
app.use(express.json({ limit: '16kb' }));

app.use('/api', apiLimit);
app.use('/api/games', gameRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/flags', flagRoutes);

// Virheellinen JSON tai liian suuri pyyntö: selkeä vastaus ilman palvelimen sisäisiä tietoja
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  // body-parser merkitsee omat virheensä type-kentällä
  const type = err && typeof err === 'object' && 'type' in err ? err.type : undefined;
  if (type === 'entity.too.large') return res.status(413).json({ error: 'Pyyntö on liian suuri' });
  if (type === 'entity.parse.failed') return res.status(400).json({ error: 'Virheellinen pyyntö' });
  next(err);
});

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({ status: 'ok', dbTime: result.rows[0].now });
  } catch (err) {
    req.log.error({ err }, 'Palvelinvirhe');
    res.status(500).json({ status: 'error', message: 'Database connection failed' });
  }
});

// Frontend omassa osoitteessaan: tämän osoitteen sivut ohjaavat sinne (vanhat linkit ja asennukset).
// Muuten backend tarjoilee frontendin buildin, jolloin koko peli toimii yhdestä osoitteesta.
const frontendDist = path.join(FRONTEND_DIR, 'dist');
if (allowedOrigins[0]) {
  serveLegacyOrigin(app, allowedOrigins[0]);
// eslint-disable-next-line security/detect-non-literal-fs-filename -- kiinteä polku palvelimen omaan buildiin, ei käyttäjän syötettä
} else if (fs.existsSync(frontendDist)) {
  // Hashatut tiedostot (assets/) voi välimuistittaa pitkään; index.html haetaan aina tuoreena
  app.use(express.static(frontendDist, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- kiinteä polku, ei käyttäjän syötettä
  const indexHtml = fs.readFileSync(path.join(frontendDist, 'index.html'), 'utf8');
  app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => {
    // Linkin esikatselukuva tarvitsee täydellisen osoitteen
    const origin = `${req.protocol}://${req.get('host')}`;
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(indexHtml.split('__ORIGIN__').join(origin));
  });
}
