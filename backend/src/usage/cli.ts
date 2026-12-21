import 'dotenv/config';
import { Client } from 'pg';
import { formatUsageReport, parseDays, type UsageRow } from './report';

// npm run stats [-- days]: prints the anonymous usage totals. Reads STATS_DATABASE_URL if it is set (e.g. a
// read-only production connection), otherwise the development database. The session is read-only either way.
async function main() {
  const connectionString = process.env.STATS_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Set DATABASE_URL or STATS_DATABASE_URL in backend/.env');
  const days = parseDays(process.argv[2]);

  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query<UsageRow>(
      `SELECT to_char(day, 'YYYY-MM-DD') AS day, metric, count FROM usage_daily
       WHERE day > (now() AT TIME ZONE 'Europe/Helsinki')::date - $1::int ORDER BY day, metric`,
      [days]
    );
    // Shown so that development numbers are not mistaken for production numbers
    console.log(`Database: ${process.env.STATS_DATABASE_URL ? 'STATS_DATABASE_URL' : 'DATABASE_URL (development)'}`);
    console.log(formatUsageReport(rows, days));
  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
