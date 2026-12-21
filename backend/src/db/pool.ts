import { Pool } from 'pg';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';

dotenv.config();

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  connectionTimeoutMillis: 10_000,
});

// A dropped database connection must not crash the server (pg throws the error from an idle connection)
pool.on('error', err => logger.error({ err }, 'database connection error'));