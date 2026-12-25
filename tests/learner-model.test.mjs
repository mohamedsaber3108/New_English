// FEA-6: the learner model. Estimates move the right way with good and bad activity, confidence grows with data,
// evidence fades with age, error patterns group correctly, the summary holds no PII, and it reads existing rows only.
import {readFile, readdir} from 'node:fs/promises';
import {PATTERNS, scoreOf, PLACEMENT_PATTERN, KIND_SKILLS, SKILLS, adminSummary, buildModel, classifyText, learnerModel, MAX_LAPSES_PER_CARD} from '../server/learnermodel.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const NOW = Date.parse('2026-12-04T12:00:00Z');
const daysAgo = d => new Date(NOW - d * 86400000).toISOString();
const act = (kind, {score, at = daysAgo(1), patterns, ref = kind} = {}) => ({kind, ref, createdAt: at, metrics: {...(score !== undefined ? {score} : {}), ...(patterns ? {patterns} : {})}});
const m = input => buildModel({now: NOW, ...input});

console.log('-- the 8 skills');
const empty = m({});
ok(Object.keys(empty.skills).join() === SKILLS.join() && SKILLS.join() === 'listening,reading,spoken-interaction,spoken-production,writing,online-interaction,mediation,strategies', 'the model has the 8 skills of the CEFR descriptors');
const cefr = await import('../server/cefr.js').catch(e => { if (e?.code === 'ERR_MODULE_NOT_FOUND') return null; throw e; }); // FEA-4 lives on its own branch until it merges
if (cefr) ok(cefr.SKILLS.join() === SKILLS.join(), 'the skills match server/cefr.js SKILLS');
else console.log('  (server/cefr.js is not on this branch yet; the skill list is checked against its known value)');
ok(SKILLS.every(s => empty.skills[s].estimate === 50 && empty.skills[s].confidence === 0 && empty.skills[s].lastUpdated === null), 'with no data: estimate 50, confidence 0, never updated');

console.log('-- estimates move the right way');
const good = m({activities: Array.from({length: 6}, () => act('writing', {score: 0.95}))});
const bad = m({activities: Array.from({length: 6}, () => act('writing', {score: 0.1}))});
ok(good.skills.writing.estimate > 75 && bad.skills.writing.estimate < 25, `good writing raises the estimate (${good.skills.writing.estimate}), poor writing lowers it (${bad.skills.writing.estimate})`);
const mixed = m({activities: [...Array.from({length: 3}, () => act('writing', {score: 0.95})), ...Array.from({length: 3}, () => act('writing', {score: 0.1}))]});
ok(mixed.skills.writing.estimate > bad.skills.writing.estimate && mixed.skills.writing.estimate < good.skills.writing.estimate, `mixed results land in between (${mixed.skills.writing.estimate})`);
ok(m({activities: [act('writing', {score: 80})]}).skills.writing.estimate === m({activities: [act('writing', {score: 0.8})]}).skills.writing.estimate, 'a score of 80 (0..100) counts like 0.8');
const done = m({activities: [act('story'), act('story')]});
ok(done.skills.reading.estimate > 50 && done.skills.reading.estimate < good.skills.writing.estimate, `a finished activity without a score counts as a fairly good outcome (${done.skills.reading.estimate})`);
ok(good.skills.reading.estimate === 50 && good.skills.reading.confidence === 0, 'activity in one skill does not move another');
const sim = m({activities: [act('simulation', {score: 1, at: new Date(NOW).toISOString()})]});
ok(sim.skills['spoken-interaction'].evidence === 0.5 && sim.skills.listening.evidence === 0.25, 'a scene is mostly typed today: weak spoken evidence (0.5 for spoken interaction, 0.25 for listening; default taken)');
const placement = m({assessments: [{id: 'a1', createdAt: daysAgo(2), result: {level: 'A2', detail: [{id: 'r1', skill: 'Reading', correct: true}, {id: 'l1', skill: 'Listening', correct: false}, {id: 'g1', skill: 'Grammar', correct: false}]}}]});
ok(placement.skills.reading.estimate > 50 && placement.skills.listening.estimate < 50, 'placement answers move reading up (right) and listening down (wrong)');
ok(placement.globalLevel === 'A2', 'the global level is derived from the latest placement');

console.log('-- what counts as a score');
ok(scoreOf({score: 0.8}) === 0.8 && scoreOf({score: '0.8'}) === 0.8 && scoreOf({score: ' 80 '}) === 0.8 && scoreOf({score: 80}) === 0.8, 'real numbers and numeric strings are scores (80 counts as 0.8)');
ok(scoreOf({score: 1}) === 1 && scoreOf({score: '1'}) === 1, 'a score of 1 means 100%');
ok(scoreOf({score: 0}) === 0 && scoreOf({score: 150}) === 1 && scoreOf({score: -5}) === 0, '0 is a real (bad) score; values are clamped to 0..1');
ok(scoreOf({score: -0.4}) === 0 && scoreOf({score: '-20'}) === 0 && scoreOf({score: -1000}) === 0, 'decided: a negative score (number or numeric string) is clamped to 0, not dropped as unscored');
for (const [v, why] of [[null, 'null'], [undefined, 'undefined'], ['', "''"], ['  ', 'spaces'], [true, 'true'], [false, 'false'], ['high', 'text'], [[0.9], 'an array'], [{v: 1}, 'an object'], [NaN, 'NaN'], [Infinity, 'Infinity'], ['1e2', 'exponent text']]) ok(scoreOf({score: v}) === null, `score ${why} means unscored`);
ok(scoreOf({}) === null && scoreOf(null) === null, 'no metrics or no score: unscored');
const unscored = m({activities: [act('writing', {score: null}), act('writing', {score: ''})]}), completed = m({activities: [act('writing'), act('writing')]});
ok(unscored.skills.writing.estimate === completed.skills.writing.estimate && unscored.skills.writing.estimate > 50, 'score null or empty uses the 0.7 completion default, like no score at all (null was 0 before)');

console.log('-- measuredShare: the share of scored evidence');
ok(m({}).skills.writing.measuredShare === 0, 'no evidence: measuredShare 0');
ok(m({activities: [act('writing'), act('writing')]}).skills.writing.measuredShare === 0, 'only unscored completions: 0');
ok(m({activities: [act('writing', {score: 0.9}), act('writing', {score: 0.4})]}).skills.writing.measuredShare === 1, 'only scored activities: 1');
const half = m({activities: [act('writing', {score: 0.9, at: new Date(NOW).toISOString()}), act('writing', {at: new Date(NOW).toISOString()})]}).skills.writing.measuredShare;
ok(half === 0.5, `one scored and one unscored (same age): 0.5 (${half})`);
ok(m({assessments: [{id: 'a', createdAt: new Date(NOW).toISOString(), result: {detail: [{id: 'r1', skill: 'Reading', correct: false}]}}]}).skills.reading.measuredShare === 1, 'placement answers are measured evidence');

console.log('-- confidence grows with data, evidence fades with age');
const c = n => m({activities: Array.from({length: n}, () => act('pronunciation', {score: 0.8}))}).skills['spoken-production'].confidence;
ok(c(1) < c(4) && c(4) < c(12) && c(12) < 1 && c(1) > 0, `confidence grows with more activity (1: ${c(1)}, 4: ${c(4)}, 12: ${c(12)})`);
const fresh = m({activities: [act('writing', {score: 0.1, at: daysAgo(1)}), act('writing', {score: 0.95, at: daysAgo(200)})]});
ok(fresh.skills.writing.estimate < 50, `recent results weigh more than old ones (recent poor, old good: ${fresh.skills.writing.estimate})`);
ok(m({activities: [act('writing', {at: daysAgo(3)}), act('writing', {at: daysAgo(1)})]}).skills.writing.lastUpdated === daysAgo(1), 'lastUpdated is the newest evidence');
ok(m({activities: [{kind: 'legacy', ref: 'legacy', createdAt: daysAgo(1), metrics: {}}]}).activities === 0, 'legacy import rows are not evidence');

console.log('-- error patterns');
ok(PATTERNS.join() === 'verb-tense,subject-verb-agreement,articles,prepositions,word-order,spelling,punctuation,vocabulary', 'a small fixed set of pattern ids');
const cases = [
  ['Yesterday I go to the market.', 'verb-tense'], ['I see him last week.', 'verb-tense'],
  ['They is happy.', 'subject-verb-agreement'], ['He have a car.', 'subject-verb-agreement'],
  ['I ate a apple.', 'articles'], ['A apple a day is enough.', 'articles'], ['She is a urgent case.', 'articles'], ['She is an teacher.', 'articles'],
  ['See you in Monday.', 'prepositions'], ['We will discuss about it.', 'prepositions'], ['I arrive to the airport.', 'prepositions'],
  ['Always I drink tea.', 'word-order'],
  ['I will recieve it tommorow.', 'spelling'],
];
for (const [text, id] of cases) ok(classifyText(text).includes(id), `"${text}" -> ${id}`);
// the Reviewer's false positives, and more correct sentences: none of these may give a pattern
const CORRECT = [
  'Vitamin A is good for you.', 'Plan A is better.', 'He got an A in maths. Grade A is the top.', 'It is a utility bill.', 'It was a unique day.', 'She took a urine test.',
  'I was tired after work.', 'If she were here, she would help.', 'I wish it were Friday.',
  'Sometimes I walk to work.', 'Usually we eat at seven.', 'Often they call me in the evening.',
  "Yesterday I didn't go to class.", 'Yesterday we decided to go home early.', 'Last week I went to Alexandria.', 'Two days ago she called me.',
  'He works at an FBI office.', 'She has an MBA.', 'It runs on an SQL database.', 'I saw a UFO.', 'It is an honour.', 'He is a European.',
  'Does he have a car?', 'Can she go now?', 'Let it go.', 'Why does it do that?', 'I made him do it.',
  'ok see you later', 'thanks a lot', 'sounds good to me', 'i think we can meet tomorrow', 'lol that was funny',
  'We are happy.', 'They were late.', 'You were right.', 'An hour later we left.',
];
const fired = CORRECT.map(t => [t, classifyText(t)]).filter(([, p]) => p.length);
ok(fired.length === 0, `${CORRECT.length} correct sentences give no pattern (fired: ${fired.map(([t, p]) => `"${t}" -> ${p}`).join('; ') || 'none'})`);
ok(!classifyText('I like learning English with my friends').includes('punctuation') && !PATTERNS.some(p => p === 'punctuation' && classifyText('hello there my good friend how are you').includes(p)), 'no punctuation pattern on normal chat (the rule is dropped)');
ok(classifyText('You was late.').includes('subject-verb-agreement') && classifyText('Never I go there.').includes('word-order') && classifyText('Yesterday I go to work.').includes('verb-tense'), 'the narrowed rules still catch the clear errors');
for (const text of ['Yesterday I went to the market.', 'They are happy.', 'I ate an apple.', 'She is a university teacher.', 'See you on Monday.', 'I always drink tea.', 'An hour later we left.', 'Hi.']) ok(classifyText(text).length === 0, `correct text has no pattern: "${text}"`);
const pm = m({
  assessments: [{id: 'a1', createdAt: daysAgo(5), result: {detail: [{id: 'g1', skill: 'Grammar', correct: false}, {id: 'g2', skill: 'Grammar', correct: false}, {id: 'v1', skill: 'Vocabulary', correct: true}]}}],
  activities: [act('writing', {patterns: ['articles', 'not-a-pattern'], ref: 'writing', at: daysAgo(1)})],
  cards: [{word: 'gate', lapses: 2, lastReviewed: NOW - 3 * 86400000}, {word: 'luggage', lapses: 0}],
});
const by = id => pm.errorPatterns.find(p => p.id === id);
ok(by('verb-tense').count === 2 && by('vocabulary').count === 2 && by('articles').count === 1 && by('prepositions').count === 0, 'patterns are counted from wrong placement answers, activity pattern ids and review lapses');
ok(!pm.errorPatterns.some(p => p.id === 'not-a-pattern'), 'an unknown pattern id is ignored');
ok(by('verb-tense').examples.every(e => e.source === 'placement' && ['g1', 'g2'].includes(e.ref) && e.at) && by('verb-tense').examples.length <= 3, 'recent examples name the source and item, not learner text (at most 3)');
ok(by('articles').lastSeen === daysAgo(1), 'lastSeen is the newest occurrence');
ok(Object.keys(PLACEMENT_PATTERN).every(id => /^[gv]\d$/.test(id)), 'only grammar and vocabulary placement items map to patterns');

{
  const flood = buildModel({cards: [{word: 'gate', lapses: 1e9, lastReviewed: NOW}], now: NOW});
  ok(flood.errorPatterns.find(p => p.id === 'vocabulary').count === MAX_LAPSES_PER_CARD && MAX_LAPSES_PER_CARD === 20, 'lapses are capped at 20 per card (a huge value cannot flood the vocabulary pattern)');
}

console.log('-- admin-safe summary: counts only');
const s = adminSummary(pm);
const flat = JSON.stringify(s);
ok(Object.keys(s).join() === 'skills,patterns,activities,globalLevel' && Object.values(s.patterns).every(n => Number.isInteger(n)), 'the summary has skill numbers and pattern counts');
ok(!/examples|"ref"|lastSeen|gate|luggage|userId|@/.test(flat), 'no examples, refs, words, ids or emails in the summary');
ok(Object.values(s.skills).every(v => Object.keys(v).join() === 'estimate,confidence,evidence,measuredShare'), 'each skill: estimate, confidence, evidence and measured share only');

console.log('-- reads existing rows only (embedded database)');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    await db.tx(q => repo.users.create(q, {id: 'u-lm', email: 'lm@example.com', name: 'Model Tester', password: 'x'}));
    const ins = (kind, metrics, at) => db.tx(q => repo.learning.insertActivity(q, {id: 'x' + Math.random().toString(36).slice(2), userId: 'u-lm', clientId: null, kind, ref: kind, title: 'T', skill: 'Writing', words: [], summary: 'secret learner text', metrics, xp: 25, day: at.slice(0, 10), createdAt: at}));
    await ins('writing', {score: 0.9}, daysAgo(2));
    await ins('writing', {score: 0.9}, daysAgo(1));
    await ins('simulation', {}, daysAgo(1));
    await db.tx(q => repo.learning.insertAssessment(q, {id: 'as1', userId: 'u-lm', kind: 'placement', answers: {g1: 0}, result: {level: 'A2', detail: [{id: 'g1', skill: 'Grammar', correct: false}, {id: 'r1', skill: 'Reading', correct: true}]}, createdAt: daysAgo(3)}));
    const before = (await db.query("SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = current_schema()")).rows[0].n;
    const lm = await learnerModel(db, repo, 'u-lm', {now: NOW});
    ok(lm.skills.writing.estimate > 60 && lm.skills['spoken-interaction'].evidence > 0 && lm.skills.reading.estimate > 50 && lm.globalLevel === 'A2' && lm.errorPatterns.find(p => p.id === 'verb-tense').count === 1, 'learnerModel() builds the model from learning_activities, assessments and review_cards');
    ok(!JSON.stringify(lm).includes('secret learner text'), 'the model carries no activity summary text');
    const after = (await db.query("SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = current_schema()")).rows[0].n;
    ok(before === after, 'no new table is needed or written');
  } finally { await db.close(); }
}
const migrations = await readdir(new URL('../server/db/migrations/', import.meta.url));
ok(!migrations.some(f => /pattern|mistake|coach/.test(f) || (/learner/.test(f) && f !== '023_fsrs_learner_fit.sql')) && migrations.filter(f => f.startsWith('013')).every(f => f === '013_review_cards_fsrs.sql'), 'the learner model adds no migration (013 is the FSRS card state of FEA-8; 023 is the separate per-learner review timing of C9)');

console.log('-- where it is used (step 0.5): only learning.js, for the evidence behind each skill');
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8'), learning = await readFile(new URL('../server/learning.js', import.meta.url), 'utf8');
const client = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|mjs)$/.test(f));
let inClient = false; for (const f of client) if (/learnermodel/.test(await readFile(new URL('../client/src/' + f.split('\\').join('/'), import.meta.url), 'utf8'))) inClient = true;
ok(!/learnermodel/.test(index) && /skillEvidence\(buildModel\(/.test(learning) && !inClient, 'no AI prompt or screen reads the model itself');
const lmSrc = await readFile(new URL('../server/learnermodel.js', import.meta.url), 'utf8');
ok(!/\blog\(|console\./.test(lmSrc), 'the model module logs nothing');
ok(Object.keys(KIND_SKILLS).join() === 'simulation,coach,story,writing,pronunciation', 'every activity kind the app records maps to skills');

const doc = await readFile(new URL('../docs/LEARNER_MODEL.md', import.meta.url), 'utf8');
ok(SKILLS.every(sk => doc.includes('`' + sk + '`')) && PATTERNS.every(p => doc.includes('`' + p + '`')) && /adminSummary/.test(doc) && /migration/.test(doc), 'docs/LEARNER_MODEL.md describes the skills, the patterns, the summary and the storage choice');

if (failures) { console.error(`\nlearner model tests FAILED (${failures}).`); process.exit(1); }
console.log('\nlearner model tests passed.');
