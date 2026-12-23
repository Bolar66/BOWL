import 'dotenv/config';
import { Client } from 'pg';
import { strictTls } from '../db/url';
import { formatFaults, formatUsageReport, parseDays, type FaultRow, type UsageRow } from './report';

// npm run stats [-- days]: prints the anonymous usage totals and the faults in browsers. Reads STATS_DATABASE_URL if it is set (e.g. a
// read-only production connection), otherwise the development database. The session is read-only either way.
async function main() {
  const connectionString = process.env.STATS_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Set DATABASE_URL or STATS_DATABASE_URL in backend/.env');
  const days = parseDays(process.argv[2]);

  const client = new Client({ connectionString: strictTls(connectionString), connectionTimeoutMillis: 10_000 });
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
    const faults = await client.query<FaultRow>(
      `SELECT kind, message, places, page, device, version, count, to_char(last_seen, 'YYYY-MM-DD') AS last_seen
         FROM client_faults WHERE last_seen > now() - make_interval(days => $1) ORDER BY count DESC, last_seen DESC LIMIT 20`,
      [days]
    );
    console.log(`\n${formatFaults(faults.rows)}`);
  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
