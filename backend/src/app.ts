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
import triviaRoutes from './routes/trivia';
import practiceRoutes from './routes/practice';
import dailyRoutes from './routes/daily';
import pictureRoutes from './routes/pictures';
import faultRoutes from './routes/faults';
import { contentSecurityPolicy } from '../../shared/csp';
import { frontendOrigins, serveLegacyOrigin } from './web/frontendOrigin';
import { FRONTEND_DIR } from './web/paths';
import { apiLimit } from './middleware/rateLimit';
import { requestLogger } from './utils/logger';

// The HTTP side: security headers, the REST API and, in production, the frontend build.
const isProduction = process.env.NODE_ENV === 'production';

export const app = express();
// Render (like other hosts) forwards requests through a proxy, so this is needed to get the real IP for rate
// limiting
app.set('trust proxy', 1);
// One JSON log line per request (method, path, status, duration); errors are logged with req.log
app.use(requestLogger);
// CORS: only the app's own frontend may call the API from another origin in a browser. Without FRONTEND_URL
// only the same origin is allowed (in development through the Vite proxy).
const allowedOrigins = frontendOrigins();
app.use(cors({ origin: allowedOrigins }));
// Basic security headers: no embedding on other sites, no MIME sniffing, no referrer leaks
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProduction) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});
// The API returns only JSON and pictures: a browser must not run anything from its responses (e.g. a
// script inside an SVG), and other sites must not embed them. Some flags have a style of their own inside the picture.
app.use(['/api', '/socket.io'], (req, res, next) => {
  const styles = req.path.startsWith('/flags/img/') ? "; style-src 'unsafe-inline'" : '';
  res.setHeader('Content-Security-Policy', `default-src 'none'${styles}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
  next();
});
app.disable('x-powered-by');
// PostgreSQL refuses the NUL character and no text of a player needs it, so such a request is stopped here and not in a query
const withoutNul = (_key: string, value: unknown) => {
  if (typeof value === 'string' && value.includes('\0')) throw new SyntaxError('a NUL character');
  return value;
};
// Maximum request size: editing a profile has to fit the profile and cover pictures, a small limit is enough
// elsewhere. A low limit keeps large requests from filling the memory.
app.use('/api/profile', express.json({ limit: '700kb', reviver: withoutNul }));
app.use(express.json({ limit: '16kb', reviver: withoutNul }));

app.use('/api', apiLimit);
app.use('/api/games', gameRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/flags', flagRoutes);
app.use('/api/trivia', triviaRoutes);
app.use('/api/practice', practiceRoutes);
app.use('/api/daily', dailyRoutes);
app.use('/api/pictures', pictureRoutes);
app.use('/api/faults', faultRoutes);

// Invalid JSON, a request that is too large or an error nobody expected: a clear answer without any server internals
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  // body-parser marks its own errors with a type field
  const type = err && typeof err === 'object' && 'type' in err ? err.type : undefined;
  if (type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large' });
  if (type === 'entity.parse.failed' || err instanceof URIError) return res.status(400).json({ error: 'Invalid request' });
  if (res.headersSent) return next(err);
  req.log.error({ err }, 'server error');
  res.status(500).json({ error: 'Server error. Please try again.' });
});

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({ status: 'ok', dbTime: result.rows[0].now });
  } catch (err) {
    req.log.error({ err }, 'server error');
    res.status(500).json({ status: 'error', message: 'Database connection failed' });
  }
});

// The frontend has its own address: pages at this address redirect there (old links and installs). Otherwise
// the backend serves the frontend build, and the whole game works from one address.
const frontendDist = path.join(FRONTEND_DIR, 'dist');
if (allowedOrigins[0]) {
  serveLegacyOrigin(app, allowedOrigins[0]);
// eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the server's own build, not user input
} else if (fs.existsSync(frontendDist)) {
  app.use((_req, res, next) => {
    // An unknown address of the API comes here too, and keeps the stricter policy it already has
    if (!res.hasHeader('Content-Security-Policy')) res.setHeader('Content-Security-Policy', contentSecurityPolicy(undefined));
    next();
  });
  // Hashed files (assets/) can be cached for a long time; index.html is always fetched fresh
  app.use(express.static(frontendDist, {
    index: false,
    setHeaders: (res, filePath) => {
      if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path, not user input
  const indexHtml = fs.readFileSync(path.join(frontendDist, 'index.html'), 'utf8');
  app.get(/^\/(?!api\/|socket\.io\/).*/, (req, res) => {
    // The link preview image needs an absolute URL
    const origin = `${req.protocol}://${req.get('host')}`;
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(indexHtml.split('__ORIGIN__').join(origin));
  });
}

// The page that Express would send tells what it is and lacks some of the headers above
app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
