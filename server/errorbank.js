// Step 2.6 (ERROR_BANK=on): one matcher for the mistakes that come from Arabic. Rules only, no AI. Silence is better than a
// wrong correction: a pattern is short and strict, one item at most is shown for a turn, and the tests require zero alarms on
// every correct sentence of the course.
// A pattern is words with spaces: "a|b" either word, "#" any number, "##" a number of two digits or more, "*" one word (not
// since, until, from, than), "^" the start of the sentence, "$" its end, "?" at the end: only when the sentence is a question.
import {normalise} from './stage3/pronounce.js';
import {ERROR_BANK} from './content/error-bank.js';
import {WORD_ENTRIES} from './content/word-entries.js';
import {feedbackPolicy, LEVELS} from './feedback.js';

export const errorBankOn = (env = process.env) => env.ERROR_BANK === 'on';
// These phrases from word-entries.js are right in another place, so they are taught there and never flagged.
const NOT_ALWAYS_WRONG = new Set(['in the gate', 'Give me a coffee.', 'I did a project in a company']);
const fromWords = WORD_ENTRIES.flatMap(e => e.mistakes.filter(m => !NOT_ALWAYS_WRONG.has(m.wrong)).map((m, i) => ({id: 'w-' + e.lemma.replace(/[^a-z]+/g, '-') + (i || ''), level: e.cefr, type: 'word-choice', ar: '', wrong: m.wrong, right: m.right, why: m.why, match: [normalise(m.wrong).join(' ')], fromWords: true})));
export const ALL_ITEMS = [...ERROR_BANK, ...fromWords];

// The error pattern of the feedback policy (server/feedback.js) for each type.
const PATTERN = {grammar: 'subject-verb-agreement', tense: 'verb-tense', article: 'articles', preposition: 'prepositions', 'word-choice': 'vocabulary', 'false-friend': 'vocabulary', politeness: 'vocabulary'};
export const patternOf = item => PATTERN[item.type] || 'vocabulary';
export const TYPES = Object.keys(PATTERN);

const NOT_ANY = new Set(['since', 'until', 'till', 'from', 'than', 'before', 'by']);
const fits = (token, word) => token === '##' ? /^\d{2,}$/.test(word) : token === '*' ? !NOT_ANY.has(word) : token.split('|').some(t => t === '#' ? /^\d+$/.test(word) : t === word);
export function patternHits(pattern, words, question) {
  let p = String(pattern).split(' ').filter(Boolean);
  if (p.at(-1) === '?') { if (!question) return false; p = p.slice(0, -1); }
  const start = p[0] === '^', end = p.at(-1) === '$';
  p = p.slice(start ? 1 : 0, end ? -1 : undefined);
  if (!p.length) return false;
  for (let i = 0; i + p.length <= words.length; i++) {
    if (start && i > 0) break;
    if (end && i + p.length !== words.length) continue;
    if (p.every((t, j) => fits(t, words[i + j]))) return true;
  }
  return false;
}
export const sentencesOf = text => String(text || '').slice(0, 3000).split(/(?<=[.!?\n])\s+|\n/).map(s => s.trim()).filter(Boolean);
export function findErrors(text, items = ALL_ITEMS) {
  const out = new Map();
  for (const s of sentencesOf(text)) {
    const words = normalise(s), question = /\?["')\s]*$/.test(s);
    if (words.length) for (const it of items) if (!out.has(it.id) && (it.match || []).some(p => patternHits(p, words, question))) out.set(it.id, it);
  }
  return [...out.values()];
}
// What the learner sees now (one item, or null when the policy says "later") and everything found, for the review.
export function noteFor(text, level, items = ALL_ITEMS) {
  const found = findErrors(text, items);
  if (!found.length) return {note: null, found};
  const pol = feedbackPolicy(LEVELS.includes(level) ? level : null, found.map(patternOf)), first = pol.raise[0];
  const it = first && found.find(x => patternOf(x) === first.pattern);
  return {note: it ? {id: it.id, wrong: it.wrong, right: it.right, why: it.why} : null, found};
}

const cardWord = it => { const w = it.right.toLowerCase().replace(/[.!?]+$/, '').trim(); return w.length <= 40 ? w : null; };
// The mistake goes into the normal review cards (they come back after a day, then a week, then longer) and is counted.
export async function keepErrors(db, repo, userId, items, source, {right = false} = {}) {
  if (!items.length) return;
  const now = Date.now();
  await db.tx(async q => {
    for (const it of items.slice(0, 3)) {
      await q.query('INSERT INTO error_events (user_id, item_id, source, was_right) VALUES ($1,$2,$3,$4)', [userId, it.id, source, right]);
      const word = right ? null : cardWord(it);
      if (word && await repo.learning.cardCount(q, userId) < 500) await repo.learning.upsertCard(q, userId, {word, reps: 0, interval: 1, ease: 2.5, due: now + 86400000, lapses: 0}, now, {onlyIfMissing: true});
    }
  });
}
// One line for the learner's turn: finds, stores, answers. Never throws into the caller's work.
export async function learnerNote({getDb, repo, items, user, text, level, source, log = () => {}}) {
  const {note, found} = noteFor(text, level, items);
  if (found.length && user) { try { await keepErrors(await getDb(), repo, user.id, found, source); } catch (e) { log('warn', 'error note not stored', {error: String(e?.message || e).slice(0, 120)}); } }
  return note;
}

// The drill: 8 items, the learner's own missed ones first, then their level and below, in a new order each day.
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
export function pickDrill(items, {level = 'A2', missed = [], day = '', n = 8} = {}) {
  const pool = items.filter(i => i.ar && !i.fromWords), top = Math.max(1, LEVELS.indexOf(level));
  const near = i => Math.abs(LEVELS.indexOf(i.level) - top) + (LEVELS.indexOf(i.level) > top ? 2 : 0);
  return pool.map(i => ({i, m: missed.indexOf(i.id)})).sort((a, b) => (b.m >= 0) - (a.m >= 0) || a.m - b.m || near(a.i) - near(b.i) || hash(day + a.i.id) - hash(day + b.i.id)).slice(0, n)
    .map(({i}) => ({id: i.id, level: i.level, ar: i.ar, options: hash(day + i.id + 'o') % 2 ? [i.right, i.wrong.replace(/ \(meaning now\)/, '')] : [i.wrong.replace(/ \(meaning now\)/, ''), i.right]}));
}
export async function missedIds(q, userId) {
  return (await q.query(`SELECT item_id FROM (SELECT DISTINCT ON (item_id) item_id, was_right, id FROM error_events WHERE user_id = $1 AND created_at > now() - interval '90 days' ORDER BY item_id, id DESC) x WHERE NOT was_right ORDER BY id DESC LIMIT 20`, [userId])).rows.map(r => r.item_id);
}
export const answerIsRight = (item, answer) => { const a = normalise(answer).join(' '), r = normalise(item.right).join(' '); return a === r || a === r.replace(/ please$/, ''); };

export function validateErrorItem(x) {
  const s = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max, out = [];
  for (const k of ['wrong', 'right', ...(x?.ar ? ['ar'] : [])]) if (!s(x?.[k], 160)) out.push(`${k}: text, up to 160 characters.`);
  if (!s(x?.why?.en, 300) || !s(x?.why?.ar, 300)) out.push('why: English and Arabic, up to 300 characters.');
  if (!LEVELS.includes(x?.level)) out.push('level: A1 to C2.');
  if (!TYPES.includes(x?.type)) out.push(`type: ${TYPES.join(', ')}.`);
  if (!Array.isArray(x?.match) || x.match.length > 8 || !x.match.every(m => s(m, 200))) out.push('match: up to 8 patterns.');
  // the rule of this step: an item may never flag its own right sentence
  else if (typeof x.right === 'string' && findErrors(x.right, [x]).length) out.push('match: a pattern also finds the right sentence.');
  return out;
}

export function registerErrorBank(router, {customer, stage3, repo, fail}) {
  const guard = fn => async (req, res) => {
    if (!errorBankOn()) return res.status(404).json({error: 'This drill is not open yet.'});
    try { res.setHeader('Cache-Control', 'private, no-store'); const db = await customer.db(); await fn(req, res, db, await stage3.content.resolve(db, 'errors')); } catch (e) { fail(res, e); }
  };
  router.get('/platform/errors/drill', customer.requireUser, guard(async (req, res, db, items) => {
    res.json({items: pickDrill(items, {level: req.customer.profile?.level, missed: await missedIds(db, req.customer.id), day: new Date().toISOString().slice(0, 10)})});
  }));
  router.post('/platform/errors/answer', customer.requireUser, guard(async (req, res, db, items) => {
    const it = items.find(x => x.id === req.body?.id), answer = String(req.body?.answer || '').slice(0, 300);
    if (!it) return res.status(404).json({error: 'That sentence was not found.'});
    const right = answerIsRight(it, answer); await keepErrors(db, repo, req.customer.id, [it], 'drill', {right});
    res.json({right, correct: it.right, why: it.why});
  }));
}
