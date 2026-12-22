// Send the weekly progress email now (K4). Run once a week, for example Monday morning, from a systemd timer or cron:
//
//   node scripts/send-weekly.mjs
//
// Needs WEEKLY_EMAIL=on, WEEKLY_EMAIL_SECRET (24 or more characters), SITE_ORIGIN, and the email settings of
// docs/EMAIL.md (EMAIL_PROVIDER=ses ...). It is safe to run twice in a week: each learner gets one email per week.
// Uses the same database as the server (DATABASE_URL, else the PGlite data directory; stop the server first for PGlite).
import 'dotenv/config';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDb, pgliteDirFromEnv} from '../server/db/index.js';
import {runWeekly} from '../server/weekly.js';

const {createMailer} = await import('../server/email/index.js'); // the K1 mailer (PR 156)
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = await createDb({databaseUrl: process.env.DATABASE_URL || '', dataDir: pgliteDirFromEnv(root)});
try {
  const result = await runWeekly({db, mailer: createMailer()});
  console.log('Weekly email:', JSON.stringify(result));
  process.exitCode = result.failed ? 1 : 0;
} finally { await db.close?.(); }
