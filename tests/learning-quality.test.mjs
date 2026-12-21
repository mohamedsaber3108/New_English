// ADM-12 learning-quality report (server/quality.js + repo.learningQuality). Real SQL on PGlite with seeded records:
// completion and drop-off per lesson, question difficulty, repeated review errors; small counts hidden as "<5";
// no learner id or typed text in the output; a failing query is an error, not zeros; users.read only.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {qualityReport, learners, KNOWN_LESSONS, KNOWN_WORDS, SUPPRESS_BELOW, IDLE_DAYS} from '../server/quality.js';
import {gradeAssessment} from '../server/engine.js';
import {learnerDay} from '../server/learning.js';
import {readClient} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

console.log('-- small counts');
ok(JSON.stringify(learners(0)) === '{"value":0,"suppressed":false}' && [1, 2, 3, 4].every(n => learners(n).value === null && learners(n).suppressed) && learners(5).value === 5, 'learner counts 1-4 are hidden; 0 and 5+ are shown');
ok(SUPPRESS_BELOW === 5 && IDLE_DAYS === 14 && KNOWN_LESSONS.includes('cafe') && KNOWN_LESSONS.includes('coach') && !KNOWN_LESSONS.includes('other'), 'threshold 5, idle 14 days, known lessons from the app');

console.log('-- report on seeded records');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const now = Date.parse('2026-12-01T10:00:00Z'), DAY = 86400000;
const day = ago => learnerDay(now - ago * DAY), at = ago => new Date(now - ago * DAY).toISOString();
let seq = 0;
const SECRET_REF = 'my-private-ref', SECRET_WORD = 'zebra-private-word', SECRET_TEXT = 'my secret summary text';
const act = (u, ref, ago, kind = 'simulation') => db.query(`INSERT INTO learning_activities (id, user_id, kind, ref, title, skill, summary, day, created_at) VALUES ($1,$2,$3,$4,'Title','Functional English',$5,$6,$7)`, ['a' + ++seq, u, kind, ref, SECRET_TEXT, day(ago), at(ago)]);
for (let i = 1; i <= 12; i++) await db.tx(q => repo.users.create(q, {id: 'u' + i, email: `u${i}@example.com`, name: 'Learner ' + i, password: 'x'}));
// cafe: 6 learners, 20 days ago; u1 then did hotel yesterday, so 5 stopped after cafe
for (let i = 1; i <= 6; i++) await act('u' + i, 'cafe', 20);
await act('u1', 'hotel', 1);
await act('u7', 'airport', 2); await act('u8', 'airport', 3);   // 2 learners: hidden
await act('u9', SECRET_REF, 2, 'coach');                          // unknown ref: counted as 'other'
await act('u10', 'cafe', 5, 'legacy');                            // legacy import: left out
await act('u11', 'cafe', 60);                                     // before the period
// placement: 10 learners. v1 right for 5 (share shown), g1 right for all (0 wrong: shown), g2 right for none (shown),
// r1 right for 2 (2 right: share hidden), l1 wrong for 3 (3 wrong: share hidden)
for (let i = 1; i <= 10; i++) {
  const answers = {v1: i <= 5 ? 0 : 2, g1: 1, r1: i <= 2 ? 0 : 1, l1: i <= 7 ? 0 : 1};
  await repo.learning.insertAssessment(db, {id: 'as' + i, userId: 'u' + i, kind: 'placement', answers, result: gradeAssessment(answers), createdAt: at(3)});
}
// a stored result without a detail array is skipped, not an error
await repo.learning.insertAssessment(db, {id: 'as-odd', userId: 'u11', kind: 'placement', answers: {}, result: {detail: 'not a list'}, createdAt: at(3)});
// review lapses: 'gate' (app vocabulary) forgotten twice by 5 learners: named. A typed word held by 5 learners and the
// private word held by 1 are only counted.
const card = (u, word, lapses, ts) => db.query(`INSERT INTO review_cards (user_id, word, lapses, due, last_reviewed, created_at) VALUES ($1,$2,$3,$4,$4,$4)`, [u, word, lapses, ts]);
for (let i = 1; i <= 5; i++) await card('u' + i, 'gate', 2, now - DAY);
// 'luggage' in two spellings by 5 different learners: one word with 5 learners (each spelling alone has fewer than 5)
for (let i = 6; i <= 8; i++) await card('u' + i, 'Luggage', 2, now - DAY);
for (let i = 9; i <= 10; i++) await card('u' + i, 'luggage', 2, now - DAY);
for (let i = 1; i <= 5; i++) await card('u' + i, 'my-typed-word', 2, now - DAY);
await card('u12', SECRET_WORD, 3, now - DAY);
await card('u6', 'gate', 1, now - DAY); // one lapse is not a repeated error

const r = await qualityReport({db: async () => db, repo, days: 30, now});
const lesson = ref => r.lessons.find(l => l.ref === ref);
ok(r.period.days === 30 && r.period.to === day(0) && r.timezone === 'Africa/Cairo', 'the period is 30 Cairo days ending today');
ok(r.activeLearners.value === 9, `active learners in the period: 9 (legacy and older rows left out; got ${r.activeLearners.value})`);
ok(lesson('cafe')?.learners.value === 6 && lesson('cafe').completions === 6 && lesson('cafe').completionShare === Math.round(6 / 9 * 1000) / 1000, 'completion: cafe finished by 6 of 9 active learners');
ok(lesson('cafe').stopped.value === 5 && lesson('cafe').dropOffShare === Math.round(5 / 6 * 1000) / 1000, `drop-off: 5 of the 6 stopped after cafe (${IDLE_DAYS}+ days idle); u1 went on to another lesson`);
ok(lesson('airport')?.learners.suppressed && lesson('airport').learners.value === null && lesson('airport').completions === null && lesson('airport').completionShare === null && lesson('airport').dropOffShare === null, 'a lesson with 2 learners is shown as <5, with no numbers or shares');
ok(lesson('hotel')?.learners.suppressed && !!lesson('other') && !r.lessons.some(l => l.ref === SECRET_REF), "an unknown ref is counted as 'other', never by name");
const inv = lesson('investor');
ok(KNOWN_LESSONS.every(ref => lesson(ref)) && inv?.learners.value === 0 && inv.completions === 0 && inv.completionShare === 0 && inv.stopped.value === 0 && inv.dropOffShare === null, 'every known lesson is listed; one nobody finished shows 0 (investor)');
const q = id => r.questions.find(x => x.id === id);
ok(q('v1').learners.value === 10 && q('v1').attempts === 10 && q('v1').correctShare === 0.5 && q('v1').skill === 'Vocabulary' && q('v1').level === 'A1', 'difficulty: v1 answered right by 5 of 10 (0.5), with skill and level');
ok(q('g1').correctShare === 1 && q('g2').correctShare === 0 && r.questions.length === 6, 'all right (g1) and none right (g2) are shown; every question is listed');
ok(q('r1').correctShare === null && q('r1').shareSuppressed && q('l1').correctShare === null && q('l1').shareSuppressed && q('r1').attempts === 10, 'the share is hidden when the right (r1: 2) or the wrong answers (l1: 3) are 1-4');
ok(r.repeatedErrors.words.map(w => w.word).join() === 'gate,luggage', `a word stored with capitals ('Luggage') is grouped as 'luggage' and matches the app vocabulary (${r.repeatedErrors.words.map(w => w.word).join()})`);
ok(r.repeatedErrors.words[0].word === 'gate' && r.repeatedErrors.words[0].learners.value === 5 && r.repeatedErrors.words[0].lapses === 10 && r.repeatedErrors.hiddenWords === 2, 'repeated errors: gate (app vocabulary, 5 learners, 10 lapses) is named; a typed word (even with 5 learners) and the 1-learner word are only counted');
ok(KNOWN_WORDS.has('gate') && KNOWN_WORDS.has('boarding pass') && !KNOWN_WORDS.has('my-typed-word'), 'the vocabulary is the scenario words of the app');
const text = JSON.stringify(r);
ok(!/"u\d+"/.test(text) && !text.includes('@example.com') && !text.includes('Learner ') && !text.includes(SECRET_TEXT) && !text.includes(SECRET_WORD) && !text.includes('my-typed-word') && !text.includes(SECRET_REF), 'no learner id, email, name, typed summary, typed or private word, or unknown ref in the report');
ok(Object.keys(r.definitions).join() === 'completion,dropOff,difficulty,repeatedErrors' && /finished activities are recorded/.test(r.definitions.completion), 'each measure has a definition (completion says starts are not recorded)');

// 7, 30 and 90 days: drop-off only when the period can hold 14 idle days
const r7 = await qualityReport({db: async () => db, repo, days: 7, now}), r90 = await qualityReport({db: async () => db, repo, days: 90, now});
ok(r7.dropOffAvailable === false && r7.lessons.every(l => l.stopped === null && l.dropOffShare === null), '7 days: no drop-off figure (null, shown as "--"), never a made-up 0, also for a lesson with hidden learners');
const r14 = await qualityReport({db: async () => db, repo, days: 14, now}), r15 = await qualityReport({db: async () => db, repo, days: 15, now});
ok(r14.dropOffAvailable === false && r14.lessons.every(l => l.stopped === null) && r15.dropOffAvailable === true && r15.lessons.find(l => l.ref === 'investor').stopped.value === 0, '14 days: no drop-off (the idle window is empty); 15 days: drop-off is available');
ok(r.minDropOffDays === 15 && /15 days or more/.test(r.definitions.dropOff) && !/shorter than 14/.test(r.definitions.dropOff), 'the definition and the response say the real rule: 15 days or more');
ok(r7.lessons.find(l => l.ref === 'cafe').learners.value === 0 && r7.activeLearners.suppressed, '7 days: cafe (20 days ago) is 0; 4 active learners are hidden as <5');
ok(r.dropOffAvailable === true && r90.dropOffAvailable === true, '30 and 90 days: drop-off is available');
const cafe90 = r90.lessons.find(l => l.ref === 'cafe');
ok(r90.activeLearners.value === 10 && cafe90.learners.value === 7 && cafe90.stopped.value === 6 && cafe90.dropOffShare === Math.round(6 / 7 * 1000) / 1000, '90 days: cafe by 7 (60-day-old row counted), 6 stopped after it');
const empty = await qualityReport({db: async () => db, repo, days: 30, now: now + 400 * DAY});
ok(empty.activeLearners.value === 0 && empty.lessons.length === KNOWN_LESSONS.length && empty.lessons.every(l => l.learners.value === 0 && l.completionShare === null) && empty.questions.every(x => x.learners.value === 0 && x.correctShare === null), 'a period with no records gives zeros and no shares (not made-up numbers)');
let failed = null;
try { await qualityReport({db: async () => db, repo: {learningQuality: async () => { throw Error('db down'); }}, now}); } catch (e) { failed = e; }
ok(failed?.message === 'db down', 'a failing query is an error (the route answers 5xx), never zeros');
await db.close();

console.log('-- summer time');
{
  // Egypt is on UTC+3 in July. A 30-day period ending 31 July starts at Cairo midnight on 2 July = 1 July 21:00 UTC.
  // A review at 21:30 UTC (00:30 Cairo, 2 July) is inside; one at 20:30 UTC (23:30 Cairo, 1 July) is outside.
  // A fixed UTC+2 start (22:00 UTC) would wrongly leave the first one out.
  const sdb = await createDb({databaseUrl: '', dataDir: 'memory://'});
  for (let i = 1; i <= 10; i++) await sdb.tx(t => repo.users.create(t, {id: 's' + i, email: `s${i}@example.com`, name: 'S ' + i, password: 'x'}));
  const summerNow = Date.parse('2026-07-31T10:00:00Z');
  const offset = (await sdb.query("SELECT extract(epoch from ('2026-07-02'::date::timestamp AT TIME ZONE 'Africa/Cairo')) * 1000 AS ms")).rows[0].ms;
  ok(Number(offset) === Date.parse('2026-07-01T21:00:00Z'), `the database knows Cairo summer time (2 July 00:00 Cairo = 1 July 21:00 UTC; got ${new Date(Number(offset)).toISOString()})`);
  for (let i = 1; i <= 5; i++) await sdb.query(`INSERT INTO review_cards (user_id, word, lapses, due, last_reviewed, created_at) VALUES ($1,'luggage',2,$2,$2,$2)`, ['s' + i, Date.parse('2026-07-01T21:30:00Z')]);
  for (let i = 6; i <= 10; i++) await sdb.query(`INSERT INTO review_cards (user_id, word, lapses, due, last_reviewed, created_at) VALUES ($1,'delayed',2,$2,$2,$2)`, ['s' + i, Date.parse('2026-07-01T20:30:00Z')]);
  const sr = await qualityReport({db: async () => sdb, repo, days: 30, now: summerNow});
  ok(sr.period.from === '2026-07-02' && sr.repeatedErrors.words.map(w => w.word).join() === 'luggage' && sr.repeatedErrors.hiddenWords === 0, 'summer: the review at 00:30 Cairo on the first day counts; the one at 23:30 the day before does not');
  await sdb.close();
}

console.log('-- route and screen');
// the live 401 / 403 per role for this route runs in tests/route-permissions.test.mjs
const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/router\.get\('\/admin\/learning-quality', requireAdmin\('users\.read'\)/.test(admin), 'GET /admin/learning-quality needs users.read');
const jsx = await readClient('Admin.jsx');
const screen = jsx.slice(jsx.indexOf('function LearningQualityScreen'), jsx.indexOf('function SettingsScreen'));
ok(/<ErrorState message=\{err\} onRetry=\{load\}\/>/.test(screen) && /c\?\.suppressed \? '<5'/.test(jsx), 'the screen shows an error with retry on failure, and "<5" for hidden counts');
ok(/\{d\.minDropOffDays\} days or more/.test(screen), 'the screen note states the real rule from the server (minDropOffDays, 15)');
ok(/r\.stopped == null \? '--'/.test(screen) && /!d\.dropOffAvailable \? '--'/.test(screen) && /!d\.dropOffAvailable && <p>/.test(screen) && /r\.shareSuppressed \?/.test(screen), 'the screen shows "--" with a note when drop-off is not available, and a hidden question share as hidden');
const repoSrc = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
ok(/AT TIME ZONE 'Africa\/Cairo'\)\) \* 1000\)::bigint/.test(repoSrc) && /jsonb_typeof\(a\.result->'detail'\) = 'array'/.test(repoSrc) && !/\+02:00/.test(await readFile(new URL('../server/quality.js', import.meta.url), 'utf8')), 'the review period start is computed in SQL for Cairo (no fixed +02:00); the detail array is type-checked');
// the section list lives in client/src/adminTabs.js; Admin.jsx gives each id its icon
const tabsSrc = await readFile(new URL('../client/src/adminTabs.js', import.meta.url), 'utf8');
ok(/\{id: 'learning', label: 'Learning quality', alias: '[^']+', perm: 'users\.read'\}/.test(tabsSrc) && /learning: GraduationCap/.test(jsx), 'the console has a learning-quality section (users.read)');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## Learning quality \(ADM-12\)/.test(doc) && /<5/.test(doc), 'docs/ADMIN_OPERATIONS.md documents the report');

if (failures) { console.error(`\nLearning-quality tests FAILED (${failures}).`); process.exit(1); }
console.log('\nLearning-quality tests passed.');
process.exit(0);
