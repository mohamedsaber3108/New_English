// FEA-14: word entries as a content object with licence and source (migration 015), behind WORD_ENTRIES=true.
// Every filled field of an entry has a source row; a source that needs a notice (WordNet) has its full notice stored.
// No route and no screen yet. See docs/WORD_ENTRIES.md.
//
// WordNet: the licence text is kept word for word in licenses/wordnet.txt and stored as the notice of the 'wordnet'
// content source, with its URL and fetch date. The source stays tier C with status "owner approval pending" (the
// standing default for tier C), so no WordNet data (synonyms) is seeded yet: the synonym field is empty, schema-ready
// and tested. The licence also says the name of Princeton University or Princeton may not be used in advertising or
// publicity pertaining to distribution.
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {WORD_ENTRIES} from './content/word-entries.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const FIELDS = ['lemma', 'gloss', 'synonyms', 'collocations', 'examples', 'mistakes'];
export const APPROVAL_PENDING = 'owner approval pending';
export const WORDNET_NOTICE = readFileSync(new URL('../licenses/wordnet.txt', import.meta.url), 'utf8');
export const CONTENT_SOURCES = Object.freeze([
  Object.freeze({id: 'usam-lessons', name: 'USAM lesson content', licence: 'own work (written in this repo; owner confirmation pending)', tier: 'A', status: 'in use', notice: null, url: null, fetchedOn: null, note: null}),
  Object.freeze({id: 'wordnet', name: 'WordNet 3.0 (Princeton University)', licence: 'WordNet 3.0 licence: use, copy, modify and distribute with the notice on all copies', tier: 'C', status: APPROVAL_PENDING,
    notice: WORDNET_NOTICE, url: 'https://wordnetcode.princeton.edu/3.0/LICENSE', fetchedOn: '2026-12-04',
    note: 'The name of Princeton University or Princeton may not be used in advertising or publicity pertaining to distribution (licence). No WordNet data is seeded until the owner approves.'}),
]);
const sourceById = id => CONTENT_SOURCES.find(s => s.id === id);
// Which source each field of our own entries comes from. Synonyms would come from WordNet.
export const OWN_FIELDS = ['lemma', 'gloss', 'collocations', 'examples', 'mistakes'];
export const SYNONYM_SOURCE = 'wordnet';

const AR = /[\u0600-\u06FF]/;
const text2 = t => t && typeof t.en === 'string' && t.en.trim() && !AR.test(t.en) && typeof t.ar === 'string' && AR.test(t.ar);
// Whole-word match of the lemma (all its words, in order): "result" is in "as a result", not in "results".
// The lemma is escaped, so a stray character such as "(" is matched as text (and the lemma check reports it), never thrown.
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const usesWord = (text, lemma) => new RegExp(`(^|[^a-z])${String(lemma ?? '').toLowerCase().trim().split(/\s+/).map(escapeRe).join('\\s+')}([^a-z]|$)`).test(String(text ?? '').toLowerCase());

// The source rows of one entry: one per filled field.
export const sourcesFor = entry => [...OWN_FIELDS.map(field => ({field, sourceId: 'usam-lessons'})), ...(entry.synonyms?.length ? [{field: 'synonyms', sourceId: SYNONYM_SOURCE}] : [])];

// Problems with one entry and its source rows (empty = valid).
export function validateEntry(e, rows = sourcesFor(e)) {
  const out = [], at = m => out.push(`${e?.lemma || '?'}: ${m}`);
  if (!e || typeof e.lemma !== 'string' || !/^[a-z][a-z ]{0,39}$/.test(e.lemma)) at('bad lemma');
  if (!['noun', 'verb', 'adjective', 'adverb', 'phrase'].includes(e?.pos)) at('bad part of speech');
  if (!LEVELS.includes(e?.cefr)) at('bad CEFR level');
  if (!text2(e?.gloss)) at('gloss needs English and Arabic');
  if (!Array.isArray(e?.synonyms) || !e.synonyms.every(s => typeof s === 'string')) at('synonyms must be a list of words');
  if (!Array.isArray(e?.collocations) || e.collocations.length < 1 || !e.collocations.every(c => typeof c === 'string' && usesWord(c, e.lemma))) at('collocations must use the word');
  if (!Array.isArray(e?.examples) || e.examples.length < 1 || !e.examples.every(x => typeof x === 'string' && usesWord(x, e.lemma))) at('examples must use the word');
  if (!Array.isArray(e?.mistakes) || e.mistakes.length < 1 || !e.mistakes.every(m => m.wrong && m.right && m.wrong !== m.right && text2(m.why))) at('mistakes need wrong, right and a reason in English and Arabic');
  // every filled field has a source row; every source row names a known source
  for (const f of FIELDS) {
    const filled = f === 'lemma' || f === 'gloss' ? true : Array.isArray(e?.[f]) && e[f].length > 0;
    if (filled && !rows.some(r => r.field === f)) at(`field ${f} has no source row`);
  }
  for (const r of rows) {
    const s = sourceById(r.sourceId);
    if (!s) at(`unknown source ${r.sourceId}`);
    else if (s.tier === 'C' && s.status === APPROVAL_PENDING) at(`field ${r.field} uses ${s.id}, which waits for owner approval`);
    else if (s.tier !== 'A' && !s.notice) at(`${s.id} needs its notice stored`);
  }
  return out;
}

// Loads the content sources and the entries (in one transaction). Idempotent: running it again changes nothing and
// adds no row. Refuses to load anything when one entry is invalid.
export async function seedWordEntries(db, entries = WORD_ENTRIES) {
  const problems = entries.flatMap(e => validateEntry(e));
  if (problems.length) throw new Error('word entries are not valid: ' + problems.join('; '));
  return db.tx(async q => {
    for (const s of CONTENT_SOURCES) {
      await q.query(`INSERT INTO content_sources (id, name, licence, tier, status, notice, url, fetched_on, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, licence = EXCLUDED.licence, tier = EXCLUDED.tier, status = EXCLUDED.status, notice = EXCLUDED.notice, url = EXCLUDED.url, fetched_on = EXCLUDED.fetched_on, note = EXCLUDED.note,
          updated_at = CASE WHEN (content_sources.name, content_sources.licence, content_sources.tier, content_sources.status, content_sources.notice, content_sources.url, content_sources.fetched_on, content_sources.note)
            IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.licence, EXCLUDED.tier, EXCLUDED.status, EXCLUDED.notice, EXCLUDED.url, EXCLUDED.fetched_on, EXCLUDED.note) THEN now() ELSE content_sources.updated_at END`,
        [s.id, s.name, s.licence, s.tier, s.status, s.notice, s.url, s.fetchedOn, s.note]);
    }
    let added = 0;
    for (const e of entries) {
      const r = await q.query(`INSERT INTO word_entries (id, lemma, pos, cefr, gloss_en, gloss_ar, synonyms, collocations, examples, mistakes) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb)
        ON CONFLICT (lemma) DO UPDATE SET pos = EXCLUDED.pos, cefr = EXCLUDED.cefr, gloss_en = EXCLUDED.gloss_en, gloss_ar = EXCLUDED.gloss_ar, synonyms = EXCLUDED.synonyms, collocations = EXCLUDED.collocations, examples = EXCLUDED.examples, mistakes = EXCLUDED.mistakes,
          updated_at = CASE WHEN (word_entries.pos, word_entries.cefr, word_entries.gloss_en, word_entries.gloss_ar, word_entries.synonyms, word_entries.collocations, word_entries.examples, word_entries.mistakes)
            IS DISTINCT FROM (EXCLUDED.pos, EXCLUDED.cefr, EXCLUDED.gloss_en, EXCLUDED.gloss_ar, EXCLUDED.synonyms, EXCLUDED.collocations, EXCLUDED.examples, EXCLUDED.mistakes) THEN now() ELSE word_entries.updated_at END
        RETURNING id, (xmax = 0) AS inserted`,
        [randomUUID(), e.lemma, e.pos, e.cefr, e.gloss.en, e.gloss.ar, JSON.stringify(e.synonyms), JSON.stringify(e.collocations), JSON.stringify(e.examples), JSON.stringify(e.mistakes)]);
      const id = r.rows[0].id;
      if (r.rows[0].inserted) added++;
      // the source rows match the entry exactly: stale ones go, missing ones come
      const want = sourcesFor(e);
      await q.query('DELETE FROM word_entry_sources WHERE entry_id = $1 AND NOT ((field, source_id) IN (SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(field text, source_id text)))', [id, JSON.stringify(want.map(w => ({field: w.field, source_id: w.sourceId})))]);
      for (const w of want) await q.query('INSERT INTO word_entry_sources (entry_id, field, source_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [id, w.field, w.sourceId]);
    }
    return {entries: entries.length, added};
  });
}

// One entry with its source rows, or null.
export async function entryByLemma(q, lemma) {
  const r = (await q.query('SELECT * FROM word_entries WHERE lemma = $1', [String(lemma || '').toLowerCase().trim()])).rows[0];
  if (!r) return null;
  const sources = (await q.query('SELECT s.field, s.source_id, c.name, c.licence FROM word_entry_sources s JOIN content_sources c ON c.id = s.source_id WHERE s.entry_id = $1 ORDER BY s.field, s.source_id', [r.id])).rows
    .map(x => ({field: x.field, sourceId: x.source_id, name: x.name, licence: x.licence}));
  return {lemma: r.lemma, pos: r.pos, cefr: r.cefr, gloss: {en: r.gloss_en, ar: r.gloss_ar}, synonyms: r.synonyms, collocations: r.collocations, examples: r.examples, mistakes: r.mistakes, sources};
}
export const storedNotice = async (q, sourceId) => (await q.query('SELECT notice, url, fetched_on FROM content_sources WHERE id = $1', [sourceId])).rows[0] || null;

export const wordEntriesEnabled = (env = process.env) => env.WORD_ENTRIES === 'true';
export {usesWord};
