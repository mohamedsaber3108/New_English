// Import English-Arabic example sentences from a Tatoeba export (K2).
//
//   node scripts/import-tatoeba.mjs path/to/ara.txt [--dry-run] [--max 20000]
//
// Input: the tab separated Tatoeba pair file (ara-eng download from manythings.org/anki, built from Tatoeba):
//   English sentence <TAB> Arabic sentence <TAB> CC-BY 2.0 (France) Attribution: tatoeba.org #1234 (author) & #5678 (author)
// A row without that attribution is skipped, because the licence needs it. Rows are filtered for length and script.
// Uses the same database as the server (DATABASE_URL, else the PGlite data directory; stop the server first for PGlite).
// Safe to run again: existing sentence ids are skipped.
import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join, dirname} from 'node:path';
import {createDb, pgliteDirFromEnv} from '../server/db/index.js';
import {tokenize} from '../server/sentences.js';

const ARABIC = /[\u0600-\u06FF]/;
const ATTR = /#(\d+)\s*\(([^)]*)\)\s*&\s*#(\d+)\s*\(([^)]*)\)/;
const clean = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();

// One input line -> a row, or {skip: reason}.
export function parseLine(line) {
  const parts = String(line).replace(/\r$/, '').split('\t');
  if (parts.length < 3) return {skip: 'no_attribution'};
  const en = clean(parts[0]), ar = clean(parts[1]);
  const m = ATTR.exec(parts[2]);
  if (!m) return {skip: 'no_attribution'};
  const words = en.split(' ').length;
  if (words < 3 || words > 14 || en.length > 120) return {skip: 'english_length'};
  if (ar.length < 3 || ar.length > 240 || !ARABIC.test(ar)) return {skip: 'arabic_text'};
  if (/https?:|www\.|@|\d{4,}/i.test(en + ' ' + ar)) return {skip: 'link_or_number'};
  const author = s => clean(s).slice(0, 60);
  return {id: Number(m[1]), arId: Number(m[3]), en, ar, enAuthor: author(m[2]), arAuthor: author(m[4]), words: tokenize(en)};
}

export function parseFile(text, max = Infinity) {
  const rows = [], skipped = {}, seen = new Set();
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    const r = parseLine(line);
    if (r.skip) { skipped[r.skip] = (skipped[r.skip] || 0) + 1; continue; }
    if (!Number.isSafeInteger(r.id) || !Number.isSafeInteger(r.arId) || seen.has(r.id)) { skipped.duplicate = (skipped.duplicate || 0) + 1; continue; }
    seen.add(r.id); rows.push(r);
    if (rows.length >= max) break;
  }
  return {rows, skipped};
}

export async function insertRows(db, rows) {
  let added = 0;
  for (let i = 0; i < rows.length; i += 200) {
    await db.tx(async q => {
      for (const r of rows.slice(i, i + 200)) {
        const ins = await q.query('INSERT INTO sentences (id, ar_id, en, ar, en_author, ar_author) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING RETURNING id', [r.id, r.arId, r.en, r.ar, r.enAuthor, r.arAuthor]);
        if (!ins.rows.length) continue;
        added++;
        for (const w of r.words) await q.query('INSERT INTO sentence_words (word, sentence_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [w, r.id]);
      }
    });
  }
  return added;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith('--') && a !== args[args.indexOf('--max') + 1]);
  const maxArg = args.indexOf('--max'), max = maxArg >= 0 ? Number(args[maxArg + 1]) : Infinity;
  if (!file || !(max > 0)) { console.error('Usage: node scripts/import-tatoeba.mjs FILE [--dry-run] [--max N]'); process.exit(2); }
  const {rows, skipped} = parseFile(await readFile(file, 'utf8'), max);
  console.log(`Read ${rows.length} usable pairs. Skipped:`, JSON.stringify(skipped));
  if (args.includes('--dry-run')) { console.log('Dry run: nothing written.'); process.exit(0); }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const db = await createDb({databaseUrl: process.env.DATABASE_URL || '', dataDir: pgliteDirFromEnv(root)});
  try { console.log(`Added ${await insertRows(db, rows)} new sentences.`); } finally { await db.close?.(); }
}
