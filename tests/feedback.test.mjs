// FEA-7: the feedback policy table by level. The table covers every level and pattern with limits in range; A1 is
// direct, B1 uses hints, C1 is about style; a turn never corrects everything; the result is ordered and deterministic.
import {readFile, readdir} from 'node:fs/promises';
import {ACTIONS, LANGUAGES, LEVELS, LEVEL_POLICY, MAX_PER_TURN, PATTERNS, TABLE, TONES, feedbackPolicy, validatePolicy, FALLBACK_LEVEL} from '../server/feedback.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const clone = v => JSON.parse(JSON.stringify(v));

console.log('-- the table');
const v = validatePolicy();
ok(v.ok, `the table is valid (${v.errors.join('; ') || 'no errors'})`);
ok(LEVELS.join() === 'A1,A2,B1,B2,C1,C2' && PATTERNS.length === 8, 'levels A1 to C2, the 8 error patterns');
const lm = await import('../server/learnermodel.js').catch(() => null); // FEA-6 lives on its own branch until it merges
if (lm) ok(lm.PATTERNS.join() === PATTERNS.join(), 'the patterns match server/learnermodel.js PATTERNS');
else ok(PATTERNS.join() === 'verb-tense,subject-verb-agreement,articles,prepositions,word-order,spelling,punctuation,vocabulary', 'the patterns are the 8 ids of the learner model (checked against server/learnermodel.js once it is on main)');
ok(LEVELS.every(l => PATTERNS.every(p => ACTIONS.includes(TABLE[l][p].action))) && LEVELS.length * PATTERNS.length === 48, 'every level and pattern has a cell (48)');
ok(LEVELS.every(l => LEVEL_POLICY[l].maxPerTurn >= MAX_PER_TURN.min && LEVEL_POLICY[l].maxPerTurn <= MAX_PER_TURN.max), 'at most 1 to 3 corrections per turn at every level');
ok(LEVEL_POLICY.A1.maxPerTurn === 2 && LEVEL_POLICY.A1.explain === 'ar' && LEVEL_POLICY.A2.explain === 'ar' && ['B1', 'B2', 'C1', 'C2'].every(l => LEVEL_POLICY[l].explain === 'en'), 'A1 and A2 explain in Arabic, at most 2 at A1; B1 and above explain in English');

console.log('-- the matrix rule: A1 direct, B1 hints, C1 style');
const share = (l, a) => PATTERNS.filter(p => TABLE[l][p].action === a).length;
ok(share('A1', 'CORRECT') >= 4 && share('A1', 'HINT') === 0, `A1 corrects directly (${share('A1', 'CORRECT')} CORRECT, no hints)`);
ok(share('B1', 'HINT') >= 4 && share('B1', 'CORRECT') === 0, `B1 uses hints (${share('B1', 'HINT')} HINT, no direct corrections)`);
ok(share('C1', 'REFORMULATE') >= 4 && share('C1', 'CORRECT') === 0, `C1 is about style: it reformulates (${share('C1', 'REFORMULATE')}), never corrects directly`);
ok(LEVELS.every(l => TABLE[l]['word-order'].priority === 1 && TABLE[l].vocabulary.priority === 1 && TABLE[l].punctuation.priority === 3), 'errors that block meaning (word order, vocabulary) come first at every level; punctuation last');

console.log('-- feedbackPolicy()');
const all = l => feedbackPolicy(l, PATTERNS);
for (const l of LEVELS) {
  const r = all(l);
  ok(r.raise.length <= r.maxPerTurn && r.raise.length < PATTERNS.length && r.raise.length + r.later.length + r.ignored.length === PATTERNS.length, `${l}: with all 8 errors it raises ${r.raise.length} now (max ${r.maxPerTurn}), keeps ${r.later.length} for later, ignores ${r.ignored.length}: never corrects everything`);
}
const a1 = feedbackPolicy('A1', ['spelling', 'verb-tense', 'word-order', 'punctuation', 'articles']);
ok(a1.raise.map(e => e.pattern).join() === 'word-order,verb-tense' && a1.raise.map(e => e.order).join() === '1,2', `A1: word order first, then verb tense (${a1.raise.map(e => e.pattern)})`);
ok(a1.raise.every(e => e.action === 'CORRECT') && a1.explain === 'ar' && a1.tone === 'encouraging', 'A1: direct corrections, explained in Arabic, encouraging');
ok(a1.later.map(e => e.pattern).join() === 'articles,spelling' && a1.ignored.join() === 'punctuation', 'A1: articles and spelling wait for the summary, punctuation is not raised');
const b1 = feedbackPolicy('B1', ['verb-tense', 'subject-verb-agreement', 'vocabulary']);
ok(b1.raise.length === 2 && b1.raise[0].pattern === 'vocabulary' && b1.raise.every(e => ['HINT', 'ASK_RETRY'].includes(e.action)) && b1.explain === 'en', `B1: hints or a retry, in English (${b1.raise.map(e => e.pattern + ':' + e.action)})`);
ok(b1.later.length === 1 && b1.later[0].pattern === 'subject-verb-agreement' && b1.later[0].action === 'DELAY', 'B1: a third error over the limit is kept for later (DELAY), not dropped');
const c1 = feedbackPolicy('C1', ['prepositions', 'word-order']);
ok(c1.raise.every(e => e.action === 'REFORMULATE') && c1.tone === 'collegial', 'C1: reformulations, collegial tone');
ok(JSON.stringify(feedbackPolicy('B2', ['articles', 'vocabulary', 'verb-tense'])) === JSON.stringify(feedbackPolicy('B2', ['verb-tense', 'articles', 'vocabulary', 'vocabulary'])), 'the same errors in any order (or repeated) give the same result');
const u = feedbackPolicy('A2', ['made-up', 'verb-tense']);
ok(u.unknown.join() === 'made-up' && u.raise.length === 1, 'an unknown pattern id is reported in unknown and not raised');
ok(feedbackPolicy('A1', []).raise.length === 0 && feedbackPolicy('A1', 'oops').raise.length === 0, 'no errors (or a bad list): nothing raised');
let threw = false; try { feedbackPolicy('D1', ['verb-tense']); } catch { threw = true; }
ok(threw, 'an unknown level throws');
const fb = [null, undefined, ''].map(l => feedbackPolicy(l, ['verb-tense']));
ok(fb.every(p => p.level === 'A2' && p.levelFallback === true && JSON.stringify({...p, levelFallback: false}) === JSON.stringify(feedbackPolicy('A2', ['verb-tense']))) && feedbackPolicy('B1', []).levelFallback === false && FALLBACK_LEVEL === 'A2', 'a missing level (null, undefined or empty) falls back to the A2 policy and says so (levelFallback)');

console.log('-- the validator refuses');
const bad = (mut, re, why) => { const t = clone(TABLE), lp = clone(LEVEL_POLICY); mut(t, lp); const r = validatePolicy(t, lp); ok(!r.ok && r.errors.some(e => re.test(e)), `refuses ${why}`); };
bad(t => { delete t.B2.articles; }, /B2 articles: missing/, 'a missing cell');
bad(t => { delete t.C2; }, /C2: no table row/, 'a missing level');
bad(t => { t.A1.spelling.action = 'SHOUT'; }, /unknown action/, 'an unknown action');
bad(t => { t.A1.spelling.timing = 'never'; }, /unknown timing/, 'an unknown timing');
bad(t => { t.A1.spelling.priority = 7; }, /priority 7/, 'a priority out of range');
bad(t => { t.A1.spelling = {action: 'DELAY', timing: 'now', priority: 3}; }, /DELAY must be later/, 'a DELAY that is not later');
bad(t => { t.A1.slang = {action: 'IGNORE', timing: 'later', priority: 3}; }, /unknown pattern "slang"/, 'an unknown pattern');
bad(t => { t.Z9 = {}; }, /unknown level "Z9"/, 'an unknown level');
bad((t, lp) => { lp.A1.maxPerTurn = 0; }, /maxPerTurn 0/, 'zero corrections per turn');
bad((t, lp) => { lp.B2.maxPerTurn = 5; }, /maxPerTurn 5/, 'more than 3 corrections per turn');
bad((t, lp) => { lp.A1.explain = 'fr'; }, /unknown explanation language/, 'an unknown explanation language');
bad((t, lp) => { lp.A1.tone = 'harsh'; }, /unknown tone/, 'an unknown tone');
ok(LANGUAGES.join() === 'ar,en' && TONES.length === 4, 'languages ar and en; four tones');

console.log('-- not wired yet');
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8'), ai = await readFile(new URL('../server/ai.js', import.meta.url), 'utf8');
const client = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|mjs)$/.test(f));
let inClient = false; for (const f of client) if (/feedback\.js|feedbackPolicy/.test(await readFile(new URL('../client/src/' + f.split('\\').join('/'), import.meta.url), 'utf8'))) inClient = true;
ok(!/feedbackPolicy|\.\/feedback\.js/.test(index) && !/feedbackPolicy/.test(ai) && !inClient, 'not used by the coach, any AI prompt or any screen yet');

const doc = await readFile(new URL('../docs/FEEDBACK_POLICY.md', import.meta.url), 'utf8');
ok(/default taken, owner may change/i.test(doc) && ACTIONS.every(a => doc.includes('`' + a + '`')) && /feedbackPolicy/.test(doc) && /validatePolicy/.test(doc), 'docs/FEEDBACK_POLICY.md: actions, functions, and the pedagogy marked as defaults the owner may change');
const src = await readFile(new URL('../server/feedback.js', import.meta.url), 'utf8');
ok(/DEFAULT TAKEN, OWNER MAY CHANGE/.test(src), 'the code marks the pedagogy as defaults too');

if (failures) { console.error(`\nfeedback policy tests FAILED (${failures}).`); process.exit(1); }
console.log('\nfeedback policy tests passed.');
