// ADM-12 learning-quality report (server/quality.js + repo.learningQuality). Real SQL on PGlite with seeded records:
// completion and drop-off per lesson, question difficulty, repeated review errors; small counts hidden as "<5";
// no learner id or typed text in the output; a failing query is an error, not zeros; users.read only.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {qualityReport, learners, KNOWN_LESSONS, SUPPRESS_BELOW, IDLE_DAYS} from '../server/quality.js';
import {gradeAssessment} from '../server/engine.js';
import {learnerDay} from '../server/learning.js';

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
// placement: 6 learners; v1 right for 3 of them; g1 answered by all
for (let i = 1; i <= 6; i++) {
  const answers = {v1: i <= 3 ? 0 : 2, g1: 1};
  await repo.learning.insertAssessment(db, {id: 'as' + i, userId: 'u' + i, kind: 'placement', answers, result: gradeAssessment(answers), createdAt: at(3)});
}
// review lapses: 'gate' forgotten twice by 5 learners (named); the private word by 1 learner (not named)
for (let i = 1; i <= 5; i++) await db.query(`INSERT INTO review_cards (user_id, word, lapses, due, last_reviewed, created_at) VALUES ($1,'gate',2,$2,$2,$2)`, ['u' + i, now - DAY]);
await db.query(`INSERT INTO review_cards (user_id, word, lapses, due, last_reviewed, created_at) VALUES ('u12',$1,3,$2,$2,$2)`, [SECRET_WORD, now - DAY]);
await db.query(`INSERT INTO review_cards (user_id, word, lapses, due, last_reviewed, created_at) VALUES ('u6','gate',1,$1,$1,$1)`, [now - DAY]); // one lapse is not a repeated error

const r = await qualityReport({db: async () => db, repo, days: 30, now});
const lesson = ref => r.lessons.find(l => l.ref === ref);
ok(r.period.days === 30 && r.period.to === day(0) && r.timezone === 'Africa/Cairo', 'the period is 30 Cairo days ending today');
ok(r.activeLearners.value === 9, `active learners in the period: 9 (legacy and older rows left out; got ${r.activeLearners.value})`);
ok(lesson('cafe')?.learners.value === 6 && lesson('cafe').completions === 6 && lesson('cafe').completionShare === Math.round(6 / 9 * 1000) / 1000, 'completion: cafe finished by 6 of 9 active learners');
ok(lesson('cafe').stopped.value === 5 && lesson('cafe').dropOffShare === Math.round(5 / 6 * 1000) / 1000, `drop-off: 5 of the 6 stopped after cafe (${IDLE_DAYS}+ days idle); u1 went on to another lesson`);
ok(lesson('airport')?.learners.suppressed && lesson('airport').learners.value === null && lesson('airport').completions === null && lesson('airport').completionShare === null && lesson('airport').dropOffShare === null, 'a lesson with 2 learners is shown as <5, with no numbers or shares');
ok(lesson('hotel')?.learners.suppressed && !!lesson('other') && !r.lessons.some(l => l.ref === SECRET_REF), "an unknown ref is counted as 'other', never by name");
const v1 = r.questions.find(q => q.id === 'v1'), g1 = r.questions.find(q => q.id === 'g1'), g2 = r.questions.find(q => q.id === 'g2');
ok(v1.learners.value === 6 && v1.attempts === 6 && v1.correctShare === 0.5 && g1.correctShare === 1 && v1.skill === 'Vocabulary' && v1.level === 'A1', 'difficulty: v1 answered right by half, g1 by all, with skill and level');
ok(r.questions.length === 6 && g2.learners.value === 6 && g2.correctShare === 0, 'every placement question is listed (g2: nobody right)');
ok(r.repeatedErrors.words.length === 1 && r.repeatedErrors.words[0].word === 'gate' && r.repeatedErrors.words[0].learners.value === 5 && r.repeatedErrors.words[0].lapses === 10 && r.repeatedErrors.hiddenWords === 1, 'repeated errors: gate (5 learners, 10 lapses) is named; the 1-learner word is only counted');
const text = JSON.stringify(r);
ok(!/"u\d+"/.test(text) && !text.includes('@example.com') && !text.includes('Learner ') && !text.includes(SECRET_TEXT) && !text.includes(SECRET_WORD) && !text.includes(SECRET_REF), 'no learner id, email, name, typed summary, private word or unknown ref in the report');
ok(Object.keys(r.definitions).join() === 'completion,dropOff,difficulty,repeatedErrors' && /finished activities are recorded/.test(r.definitions.completion), 'each measure has a definition (completion says starts are not recorded)');
const empty = await qualityReport({db: async () => db, repo, days: 1, now: now + 400 * DAY});
ok(empty.activeLearners.value === 0 && empty.lessons.length === 0 && empty.questions.every(q => q.learners.value === 0 && q.correctShare === null), 'a period with no records gives zeros and no shares (not made-up numbers)');
let failed = null;
try { await qualityReport({db: async () => db, repo: {learningQuality: async () => { throw Error('db down'); }}, now}); } catch (e) { failed = e; }
ok(failed?.message === 'db down', 'a failing query is an error (the route answers 5xx), never zeros');
await db.close();

console.log('-- route and screen');
// the live 401 / 403 per role for this route runs in tests/route-permissions.test.mjs
const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/router\.get\('\/admin\/learning-quality', requireAdmin\('users\.read'\)/.test(admin), 'GET /admin/learning-quality needs users.read');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const screen = jsx.slice(jsx.indexOf('function LearningQualityScreen'), jsx.indexOf('function SettingsScreen'));
ok(/<ErrorState message=\{err\} onRetry=\{load\}\/>/.test(screen) && /c\?\.suppressed \? '<5'/.test(jsx), 'the screen shows an error with retry on failure, and "<5" for hidden counts');
ok(/\{id: 'learning', label: 'جودة التعلّم', icon: GraduationCap, perm: 'users\.read'\}/.test(jsx), 'the console has a learning-quality section (users.read)');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## Learning quality \(ADM-12\)/.test(doc) && /<5/.test(doc), 'docs/ADMIN_OPERATIONS.md documents the report');

if (failures) { console.error(`\nLearning-quality tests FAILED (${failures}).`); process.exit(1); }
console.log('\nLearning-quality tests passed.');
process.exit(0);
