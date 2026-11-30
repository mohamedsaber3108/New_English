// SEC-6: readRevision picks the deployed git sha (REVISION file, then APP_REVISION, else 'unknown') and never throws.
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readRevision} from '../server/revision.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const A = 'a'.repeat(40), B = '0123456789abcdef0123456789abcdef01234567';
const dir = await mkdtemp(join(tmpdir(), 'usam-rev-'));
try {
  ok(readRevision({root: dir, env: {}}) === 'unknown', 'no file, no env -> unknown');
  ok(readRevision({root: dir, env: {APP_REVISION: B}}) === B, 'no file -> APP_REVISION');
  await writeFile(join(dir, 'REVISION'), A + '\n');
  ok(readRevision({root: dir, env: {APP_REVISION: B}}) === A, 'REVISION file wins over APP_REVISION (newline trimmed)');
  await writeFile(join(dir, 'REVISION'), A.toUpperCase());
  ok(readRevision({root: dir, env: {}}) === A, 'upper-case sha is accepted and lower-cased');
  for (const bad of ['abc123', 'z'.repeat(40), A + 'ff', '', '"><script>', A.slice(0, 39)]) {
    await writeFile(join(dir, 'REVISION'), bad);
    ok(readRevision({root: dir, env: {APP_REVISION: bad}}) === 'unknown', `not a 40-hex sha is ignored (${JSON.stringify(bad)})`);
  }
  await writeFile(join(dir, 'REVISION'), 'short');
  ok(readRevision({root: dir, env: {APP_REVISION: B}}) === B, 'a bad file falls back to a good APP_REVISION');
  ok(readRevision({root: join(dir, 'missing'), env: {}}) === 'unknown', 'missing directory -> unknown');
  ok(readRevision({root: dir, env: {}, read: () => { throw Error('EACCES'); }}) === 'unknown', 'a read error never throws');
  ok(readRevision() === readRevision({root: undefined}) && typeof readRevision() === 'string', 'no arguments: still a string');
} finally { await rm(dir, {recursive: true, force: true}); }
if (failures) { console.error(`\nRevision tests FAILED (${failures}).`); process.exit(1); }
console.log('\nRevision tests passed.');
