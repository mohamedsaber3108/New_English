#!/usr/bin/env node
// FEA-14: loads the content sources and the word entries (server/words.js) into the database. Idempotent: running it
// again changes nothing. Runs only with WORD_ENTRIES=true. Usage: WORD_ENTRIES=true node scripts/seed-word-entries.mjs
import 'dotenv/config';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDb, pgliteDirFromEnv} from '../server/db/index.js';
import {seedWordEntries, wordEntriesEnabled} from '../server/words.js';

if (!wordEntriesEnabled()) { console.log('seed-word-entries: WORD_ENTRIES is not true - nothing loaded.'); process.exit(0); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = await createDb({dataDir: pgliteDirFromEnv(root)});
try {
  const r = await seedWordEntries(db);
  console.log(`seed-word-entries: ${r.entries} entries checked, ${r.added} new.`);
} finally { await db.close(); }
