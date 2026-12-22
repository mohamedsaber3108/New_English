// K2: example sentences for a word (Tatoeba English-Arabic pairs, CC BY 2.0 FR). Off unless SENTENCES=on.
// GET /api/platform/sentences?word=cat -> {word, sentences: [{id, en, ar, by, license, url}], attribution}
import express from 'express';

export const sentencesEnabled = (env = process.env) => String(env.SENTENCES || '').toLowerCase() === 'on';
export const ATTRIBUTION = 'Sentences from Tatoeba.org, licensed CC BY 2.0 FR (https://creativecommons.org/licenses/by/2.0/fr/). Authors are named on each sentence.';
export const MAX_LIMIT = 10;

// Words in an English sentence, lower case, unique. Used by the importer and by the lookup.
export function tokenize(text) {
  const out = new Set();
  for (const m of String(text || '').toLowerCase().matchAll(/[a-z]+(?:'[a-z]+)?/g)) { const w = m[0]; if (w.length >= 1 && w.length <= 40) out.add(w); }
  return [...out];
}

// The word the learner asked about, cleaned. Returns '' when it is not a single English word.
export function cleanWord(raw) {
  const w = String(raw ?? '').trim().toLowerCase();
  return /^[a-z]+(?:'[a-z]+)?$/.test(w) && w.length <= 40 ? w : '';
}

// The word and its simple forms (cats, walked, walking), so a lesson word finds sentences using it.
export function wordForms(word) {
  const forms = new Set([word, word + 's', word + 'es', word + 'ed', word + 'd', word + 'ing']);
  if (word.endsWith('e')) forms.add(word.slice(0, -1) + 'ing');
  for (const suffix of ['ing', 'ed', 'es', 's']) if (word.endsWith(suffix) && word.length - suffix.length >= 3) forms.add(word.slice(0, -suffix.length));
  return [...forms];
}

export async function findSentences(db, word, limit = 5) {
  const w = cleanWord(word);
  if (!w) return [];
  const n = Math.max(1, Math.min(MAX_LIMIT, Math.trunc(Number(limit)) || 5));
  const forms = wordForms(w);
  const {rows} = await db.query(
    `SELECT s.id, s.ar_id, s.en, s.ar, s.en_author, s.ar_author, s.license
       FROM sentences s
      WHERE s.id IN (SELECT sentence_id FROM sentence_words WHERE word = ANY($1))
      ORDER BY (s.en ~* ('(^|[^a-z])' || $2 || '([^a-z]|$)')) DESC, char_length(s.en), s.id
      LIMIT $3`, [forms, w, n]);
  return rows.map(r => ({
    id: String(r.id), en: r.en, ar: r.ar,
    by: [r.en_author && `${r.en_author} (English)`, r.ar_author && `${r.ar_author} (Arabic)`].filter(Boolean).join(', ') || 'Tatoeba contributors',
    license: r.license, url: `https://tatoeba.org/sentences/show/${r.id}`
  }));
}

export function sentencesRouter(customer, {log = () => {}, env = process.env} = {}) {
  const router = express.Router();
  const off = (req, res, next) => sentencesEnabled(env) ? next() : res.status(404).json({error: 'Not found.'});
  router.get('/platform/sentences', off, customer.requireUser, async (req, res) => {
    const word = cleanWord(req.query.word);
    if (!word) return res.status(400).json({error: 'Send one English word, for example ?word=cat.'});
    try {
      const db = await customer.db();
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.json({word, sentences: await findSentences(db, word, req.query.limit), attribution: ATTRIBUTION});
    } catch (e) {
      log('error', 'sentences lookup failed', {error: String(e?.message || e).slice(0, 200)});
      res.status(503).json({error: 'This service is not available right now. Please try again.'});
    }
  });
  return router;
}
