// FEA-14: word entries with source rows (migration 015, server/words.js): every entry has a source row, the WordNet
// notice is stored word for word, WordNet data waits for owner approval (synonyms empty), the seed is idempotent and
// safe in parallel, the down file works, the flag is off. Also on PostgreSQL when DATABASE_URL is set.
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import * as W from '../server/words.js';
import {WORD_ENTRIES} from '../server/content/word-entries.js';
import {SCENARIOS} from '../server/scenarios/data.js';
import {createDb} from '../server/db/index.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

console.log('-- entries and source rows');
{
  const sceneWords = SCENARIOS.flatMap(s => s.vocabulary.map(v => v.word)).sort();
  ok(WORD_ENTRIES.map(e => e.lemma).sort().join() === sceneWords.join(), `one entry per scene target word (${WORD_ENTRIES.length})`);
  const problems = WORD_ENTRIES.flatMap(e => W.validateEntry(e));
  ok(problems.length === 0, `every entry is valid: gloss, collocations and examples that use the word, a mistake with its reason, in English and Arabic (${problems.join('; ') || 'no problems'})`);
  ok(WORD_ENTRIES.every(e => W.sourcesFor(e).length === W.OWN_FIELDS.length && W.sourcesFor(e).every(r => r.sourceId === 'usam-lessons')), 'every entry has a source row for each filled field (our own lesson content)');
  const noRows = structuredClone(WORD_ENTRIES[0]);
  ok(W.validateEntry(noRows, []).some(p => /has no source row/.test(p)) && W.validateEntry(noRows, [{field: 'gloss', sourceId: 'nobody'}]).some(p => /unknown source/.test(p)), 'an entry without source rows, or with an unknown source, is refused');
  ok(WORD_ENTRIES.every(e => Array.isArray(e.synonyms) && e.synonyms.length === 0), 'synonyms are empty: WordNet data is not shipped yet');
  const withSyn = {...structuredClone(WORD_ENTRIES[1]), synonyms: ['baggage']};
  ok(W.sourcesFor(withSyn).some(r => r.field === 'synonyms' && r.sourceId === 'wordnet') && W.validateEntry(withSyn).some(p => /wordnet, which waits for owner approval/.test(p)), 'schema-ready: a synonym gets a WordNet source row, and is refused while WordNet waits for owner approval');
  ok(Object.isFrozen(W.CONTENT_SOURCES) && W.CONTENT_SOURCES.every(Object.isFrozen), 'the content sources are frozen');
  let threw = false, odd = [];
  try { odd = W.validateEntry({...structuredClone(WORD_ENTRIES[0]), lemma: 'gate (', collocations: ['gate ('], examples: ['the gate ( closes']}); W.usesWord('a (b', '(b'); } catch { threw = true; }
  ok(!threw && odd.some(p => /bad lemma/.test(p)) && W.usesWord('a (b', '(b') === true && W.usesWord('a.b', '.') === false, 'a lemma with "(" or other special characters is reported ("bad lemma"), never thrown');
  ok(W.usesWord('As a result, sales went up.', 'result') && !W.usesWord('Good results matter.', 'result') && W.usesWord('Show your boarding pass.', 'boarding pass') && !W.usesWord('the boarding of passengers', 'boarding pass') && !W.usesWord('Ordering is easy.', 'order'), '"uses the word" matches whole words (all of the lemma), not parts of words');
  const by = l => WORD_ENTRIES.find(e => e.lemma === l).mistakes[0];
  ok(by('revenue').wrong === 'our revenue growed' && by('revenue').right === 'our revenue grew' && by('revenue').why.ar === 'الماضي من «grow» هو «grew».'
    && by('please').wrong === 'Give me a coffee.' && by('please').right === 'Could I have a coffee, please?' && /polite/.test(by('please').why.en) && /مهذب/.test(by('please').why.ar)
    && by('project').right === 'I worked on a project at a company' && by('project').why.en.includes('At work we usually say “work on a project”')
    && by('boarding pass').wrong === 'bording pass' && by('boarding pass').right === 'boarding pass', 'the reviewed common mistakes: grew, a polite request, work on a project, a real spelling error');
}

console.log('-- the WordNet notice');
{
  const lic = await readFile(new URL('../licenses/wordnet.txt', import.meta.url), 'utf8');
  const fetched = await readFile(new URL('../.usam-ops/plan/reviews/wordnet-3.0-LICENSE.txt', import.meta.url), 'utf8').catch(() => null);
  ok(lic.startsWith('WordNet Release 3.0') && lic.includes('WordNet 3.0 Copyright 2006 by Princeton University.  All rights reserved.') && lic.includes('may not be used in') && (fetched === null || fetched === lic), `licenses/wordnet.txt is the official WordNet 3.0 licence, word for word${fetched === null ? ' (the fetched copy is not in this checkout)' : ' (same bytes as the fetched copy)'}`);
  const wn = W.CONTENT_SOURCES.find(s => s.id === 'wordnet');
  ok(wn.notice === lic && wn.url === 'https://wordnetcode.princeton.edu/3.0/LICENSE' && wn.fetchedOn === '2026-12-04' && wn.tier === 'C' && wn.status === 'owner approval pending' && /Princeton may not be used in advertising/.test(wn.note), 'the wordnet source: the full notice, the URL, the fetch date, tier C, owner approval pending, and the no-advertising rule');
}

console.log('-- database (default store)');
async function dbChecks(db, tag) {
  const t = m => `${tag}: ${m}`;
  ok(db.applied.includes('015_word_entries.sql') || (await db.query("SELECT 1 FROM schema_migrations WHERE name = '015_word_entries.sql'")).rows.length === 1, t('migration 015 is applied'));
  const first = await W.seedWordEntries(db), again = await W.seedWordEntries(db);
  const count = async sql => Number((await db.query(sql)).rows[0].n);
  const [nEntries, nRows, nSources] = [await count('SELECT count(*) AS n FROM word_entries'), await count('SELECT count(*) AS n FROM word_entry_sources'), await count('SELECT count(*) AS n FROM content_sources')];
  ok(first.added === WORD_ENTRIES.length && again.added === 0 && nEntries === WORD_ENTRIES.length && nRows === WORD_ENTRIES.length * W.OWN_FIELDS.length && nSources === 2, t(`the seed is idempotent: run twice, ${nEntries} entries, ${nRows} source rows, ${nSources} sources`));
  ok(await count('SELECT count(*) AS n FROM word_entries e WHERE NOT EXISTS (SELECT 1 FROM word_entry_sources s WHERE s.entry_id = e.id)') === 0, t('every stored entry has a source row'));
  const n = await W.storedNotice(db, 'wordnet');
  ok(n?.notice === W.WORDNET_NOTICE && n.url === 'https://wordnetcode.princeton.edu/3.0/LICENSE' && n.fetched_on === '2026-12-04', t('the WordNet licence notice is stored word for word, with its URL and fetch date'));
  const e = await W.entryByLemma(db, 'Luggage');
  ok(e?.gloss.ar && e.mistakes[0].why.ar && e.synonyms.length === 0 && e.sources.map(s => s.field).join() === 'collocations,examples,gloss,lemma,mistakes' && e.sources.every(s => s.sourceId === 'usam-lessons'), t('an entry reads back with its fields and its source rows'));
  ok(await count("SELECT count(*) AS n FROM word_entry_sources WHERE source_id = 'wordnet'") === 0, t('no stored field comes from WordNet yet'));
  // parallel seeds: still one row per entry and field
  await Promise.all([...Array(4)].map(() => W.seedWordEntries(db)));
  ok(await count('SELECT count(*) AS n FROM word_entries') === WORD_ENTRIES.length && await count('SELECT count(*) AS n FROM word_entry_sources') === WORD_ENTRIES.length * W.OWN_FIELDS.length, t('4 parallel seeds leave exactly one row per entry and per field'));
  // updated_at moves only when the content changes
  const iso = v => v instanceof Date ? v.toISOString() : String(v);
  const at = async lemma => iso((await db.query('SELECT updated_at FROM word_entries WHERE lemma = $1', [lemma])).rows[0].updated_at);
  const srcAt = async () => iso((await db.query("SELECT updated_at FROM content_sources WHERE id = 'wordnet'")).rows[0].updated_at);
  const g0 = await at('gate'), s0 = await srcAt();
  await new Promise(r => setTimeout(r, 20));
  await W.seedWordEntries(db);
  const g1 = await at('gate'), s1 = await srcAt();
  const changed = WORD_ENTRIES.map(e => e.lemma === 'gate' ? {...structuredClone(e), gloss: {en: 'the door at an airport where you board the plane', ar: e.gloss.ar}} : e);
  await new Promise(r => setTimeout(r, 20));
  await W.seedWordEntries(db, changed);
  const g2 = await at('gate'), other = await at('luggage');
  ok(g1 === g0 && s1 === s0 && g2 !== g1 && Date.parse(g2) > Date.parse(g1), t('a re-seed with the same content keeps updated_at; changed content moves it'));
  await W.seedWordEntries(db);
  ok(other === await at('luggage'), t('an unchanged entry keeps its updated_at when another one changes'));
}
// an invalid entry stops the seed on a fresh database: nothing at all is written
async function freshInvalid(db, tag) {
  let refused = false;
  try { await W.seedWordEntries(db, [...WORD_ENTRIES, {...structuredClone(WORD_ENTRIES[0]), lemma: 'gatex', examples: []}]); } catch { refused = true; }
  const n = async table => Number((await db.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n);
  ok(refused && await n('word_entries') === 0 && await n('word_entry_sources') === 0 && await n('content_sources') === 0, `${tag}: on a fresh database, an invalid entry stops the seed and leaves 0 rows`);
}
{
  const fresh = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try { await freshInvalid(fresh, 'embedded'); } finally { await fresh.close(); }
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try { await dbChecks(db, 'embedded'); } finally { await db.close(); }
  // the down file
  const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    await W.seedWordEntries(plain);
    await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/015_word_entries.down.sql', import.meta.url), 'utf8')));
    const left = (await plain.query("SELECT table_name FROM information_schema.tables WHERE table_name IN ('word_entries', 'word_entry_sources', 'content_sources')")).rows;
    ok(left.length === 0 && (await plain.query("SELECT 1 FROM schema_migrations WHERE name = '015_word_entries.sql'")).rows.length === 0, 'the down file removes the three tables and the migration record');
  } finally { await plain.close(); }
}
if (process.env.DATABASE_URL) {
  const {default: pg} = await import('pg');
  const admin = new pg.Client({connectionString: process.env.DATABASE_URL}); await admin.connect();
  const name = 'usam_words_' + Date.now();
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name;
  const pgdb = await createDb({databaseUrl: u.toString()});
  try { await freshInvalid(pgdb, 'postgres'); await dbChecks(pgdb, 'postgres'); }
  finally { await pgdb.close(); await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await admin.end(); }
} else console.log('  (DATABASE_URL not set: the database checks also run on PostgreSQL in CI)');

console.log('-- flag, seed script, docs');
{
  ok(W.wordEntriesEnabled({}) === false && W.wordEntriesEnabled({WORD_ENTRIES: 'true'}) === true, 'WORD_ENTRIES is off by default');
  const dir = await mkdtemp(join(tmpdir(), 'usam-words-'));
  try {
    const run = env => new Promise(r => { const p = spawn(process.execPath, ['scripts/seed-word-entries.mjs'], {env: {...process.env, DATABASE_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), ...env}, stdio: ['ignore', 'pipe', 'pipe']}); let o = ''; p.stdout.on('data', d => { o += d; }); p.on('exit', code => r({code, o})); });
    const off = await run({WORD_ENTRIES: ''}), on1 = await run({WORD_ENTRIES: 'true'}), on2 = await run({WORD_ENTRIES: 'true'});
    ok(off.code === 0 && /nothing loaded/.test(off.o) && on1.code === 0 && new RegExp(`${WORD_ENTRIES.length} new`).test(on1.o) && /, 0 new/.test(on2.o), `the seed script loads nothing with the flag off, then ${WORD_ENTRIES.length} entries, then none again`);
  } finally { await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); }
  // the seed script uses the production database: createDb takes DATABASE_URL when no URL is passed
  const script = await readFile(new URL('../scripts/seed-word-entries.mjs', import.meta.url), 'utf8'), dbIndex = await readFile(new URL('../server/db/index.js', import.meta.url), 'utf8');
  ok(/createDb\(\{dataDir: pgliteDirFromEnv\(root\)\}\)/.test(script) && !/databaseUrl/.test(script) && /export async function createDb\(\{databaseUrl = process\.env\.DATABASE_URL/.test(dbIndex), 'the seed script reads DATABASE_URL (PostgreSQL in production), else the embedded database');
  // the deploy ships licenses/: scripts/deploy.sh unpacks `git archive`, and the notice file is tracked and not export-ignored
  const {execFileSync} = await import('node:child_process');
  const repo = new URL('..', import.meta.url).pathname;
  let tracked = '', attr = '';
  try { tracked = execFileSync('git', ['-C', repo, 'ls-files', 'licenses/wordnet.txt'], {encoding: 'utf8'}).trim(); attr = execFileSync('git', ['-C', repo, 'check-attr', 'export-ignore', '--', 'licenses/wordnet.txt'], {encoding: 'utf8'}); } catch {}
  const deploy = await readFile(new URL('../scripts/deploy.sh', import.meta.url), 'utf8');
  ok(/git -C repo archive "\$sha" \| tar -x -C "\$rel"/.test(deploy) && (tracked === '' || tracked === 'licenses/wordnet.txt') && !/export-ignore: set/.test(attr), `the deploy release (git archive) includes licenses/wordnet.txt (tracked: ${tracked || 'not yet committed'}; ${attr.trim() || 'no attributes'})`);
  const doc = await readFile(new URL('../docs/WORD_ENTRIES.md', import.meta.url), 'utf8');
  ok(/WORD_ENTRIES=true/.test(doc) && /015_word_entries/.test(doc) && /owner approval pending/.test(doc) && /Princeton/.test(doc) && /every entry has a source row/i.test(doc) && /no route and no screen/i.test(doc), 'docs/WORD_ENTRIES.md: the flag, the migration, the WordNet status and notice, source rows, no route');
}

if (failures) { console.error(`\nWord entries tests FAILED (${failures}).`); process.exit(1); }
console.log('\nWord entries tests passed.');
process.exit(0);
