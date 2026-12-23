import { Pool } from 'pg';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';
import { strictTls } from './url';

dotenv.config();

export const pool = new Pool({
  connectionString: strictTls(process.env.DATABASE_URL),
  max: 10,
  connectionTimeoutMillis: 10_000,
  // A query that gets stuck must not keep its connection for ever. The limit is here and not in the database, because
  // Neon's connection pooler ignores statement_timeout.
  query_timeout: 30_000,
});

// A dropped database connection must not crash the server (pg throws the error from an idle connection)
pool.on('error', err => logger.error({ err }, 'database connection error'));