// Seeds verified learner accounts for the pack UI browser test, straight into the embedded database (the server must
// not be running yet: PGlite allows one process). Reads SEED_USERS (JSON: [{name, email}]) and SEED_PASSWORD from the
// environment and prints the ids as JSON. Test use only.
import {randomUUID} from 'node:crypto';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDb, pgliteDirFromEnv} from '../../server/db/index.js';
import * as repo from '../../server/db/repo.js';
import {passwordHash} from '../../server/passwords.js';

// Test use only: it must never write into a real database.
if (process.env.NODE_ENV !== 'test' || process.env.DATABASE_URL) { console.error('seed-pack-ui: refuses to run unless NODE_ENV=test and DATABASE_URL is empty.'); process.exit(2); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const users = JSON.parse(process.env.SEED_USERS || '[]'), password = process.env.SEED_PASSWORD;
if (!password || !users.length) { console.error('SEED_USERS and SEED_PASSWORD are required.'); process.exit(2); }
const db = await createDb({dataDir: pgliteDirFromEnv(root)});
const ids = {};
try {
  const hash = await passwordHash(password);
  for (const u of users) {
    const id = randomUUID();
    await db.tx(q => repo.users.create(q, {id, email: u.email, name: u.name, phone: '01000000000', password: hash, status: 'active', emailVerified: true, createdAt: new Date().toISOString()}));
    // A finished placement, so the app does not open its first-time welcome over the page being tested.
    await db.tx(q => repo.learning.insertAssessment(q, {id: randomUUID(), userId: id, kind: 'placement', answers: {}, result: {level: 'A2', skills: {Speaking: 46, Listening: 55, Reading: 61, Writing: 40, Grammar: 48, Vocabulary: 52, Pronunciation: 43, Fluency: 42}}, createdAt: new Date().toISOString()}));
    ids[u.email] = id;
  }
} finally { await db.close(); }
console.log(JSON.stringify(ids));