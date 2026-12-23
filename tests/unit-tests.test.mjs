// STATUS 4.6 tests: course unit tests and the level certificate. Memory database, no network.
import express from 'express';
import {randomUUID} from 'node:crypto';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {COURSE} from '../client/src/course/courseData.js';
import {unitTestsEnabled, buildTest, publicQuestions, gradeTest, passMark, unitReady, createUnitTests, unitTestsRouter, QUESTIONS, MAX_PER_DAY} from '../server/unit-tests.js';
import {issueLevel, issue, listFor, isCourseCertificate, verify} from '../server/certificates.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const unit = COURSE[0];

console.log('-- questions');
{
  const a = buildTest(unit, 'seed-1'), b = buildTest(unit, 'seed-1'), c = buildTest(unit, 'seed-2');
  ok(a.length === QUESTIONS && JSON.stringify(a) === JSON.stringify(b), `the same seed gives the same ${QUESTIONS} questions`);
  ok(JSON.stringify(a) !== JSON.stringify(c), 'another seed gives other questions');
  ok(a.every(q => q.options.length === 4 && new Set(q.options).size === 4 && q.options.includes(q.answer)), 'every question has 4 different options and one of them is the answer');
  ok(a.filter(q => q.kind === 'meaning').length === 8 && a.filter(q => q.kind === 'gap').length === 4, '8 meaning and 4 fill-the-gap questions');
  ok(a.filter(q => q.kind === 'gap').every(q => q.prompt.includes('_____')), 'a gap question shows a blank');
  ok(COURSE.every(u => buildTest(u, 'x').length === QUESTIONS), 'every unit can build a full test');
  const pub = publicQuestions(a);
  ok(pub.every(q => !('answer' in q)) && !JSON.stringify(pub).includes('"answer"'), 'the learner copy has no answers');
  ok(passMark(12) === 10 && passMark(10) === 8, 'pass mark is 80%');
  const perfect = gradeTest(a, a.map(q => q.answer));
  ok(perfect.score === 12 && perfect.passed && perfect.review.length === 0, 'all right: pass, nothing to review');
  const ten = gradeTest(a, a.map((q, i) => i < 2 ? 'wrong' : q.answer));
  ok(ten.score === 10 && ten.passed && ten.review.length === 2 && ten.review[0].answer === a[0].answer, '10 of 12 passes; the review lists the 2 misses with the right answer');
  const nine = gradeTest(a, a.map((q, i) => i < 3 ? 'wrong' : q.answer));
  ok(nine.score === 9 && !nine.passed, '9 of 12 does not pass');
  ok(gradeTest(a, undefined).score === 0 && gradeTest(a, [1, 2]).score === 0, 'missing or odd answers score 0');
}

console.log('-- flag');
ok(!unitTestsEnabled({}) && unitTestsEnabled({UNIT_TESTS: 'on'}) && !unitTestsEnabled({UNIT_TESTS: 'true'}), 'off unless UNIT_TESTS=on');

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const mk = id => db.tx(q => repo.users.create(q, {id, email: `${id}@example.com`, name: `Learner ${id}`, password: 'x', emailVerified: true}));
  const finish = (userId, u) => Promise.all(u.lessons.map(l => db.query(`INSERT INTO learning_activities (id, user_id, kind, ref, title, skill, xp, day) VALUES ($1,$2,'course',$3,'t','s',10,'2026-12-20')`, [randomUUID(), userId, 'lesson-' + l.id])));
  await mk('ana'); await mk('ben');
  const U = id => ({id, name: `Learner ${id}`});

  console.log('-- service');
  const svc = createUnitTests({certEnabled: () => true});
  ok(!(await unitReady(db, 'ana', unit)), 'a unit is not ready before its lessons are done');
  let err; try { await svc.start(db, U('ana'), unit.id); } catch (e) { err = e; }
  ok(err?.status === 409, 'start is refused (409) until every lesson of the unit is finished');
  err = null; try { await svc.start(db, U('ana'), 'nope'); } catch (e) { err = e; }
  ok(err?.status === 404, 'an unknown unit is a 404');
  await finish('ana', unit);
  await finish('ben', unit);
  ok((await svc.list(db, U('ana')))[0].ready === true && (await svc.list(db, U('ana')))[1].ready === false, 'the list shows which units are ready');

  const t1 = await svc.start(db, U('ana'), unit.id);
  ok(t1.questions.length === QUESTIONS && !JSON.stringify(t1).includes('"answer"'), 'start gives 12 questions and no answers');
  const key = (await db.query("SELECT value FROM meta WHERE key = 'unit-test:ana:" + unit.id + "'")).rows[0].value;
  const truth = buildTest(unit, key.active.seed);
  err = null; try { await svc.submit(db, U('ben'), unit.id, {attemptId: t1.attemptId, answers: []}); } catch (e) { err = e; }
  ok(err?.status === 409, "another learner cannot submit someone else's attempt");
  const failRes = await svc.submit(db, U('ana'), unit.id, {attemptId: t1.attemptId, answers: truth.map((q, i) => i < 4 ? 'wrong' : q.answer)});
  ok(failRes.passed === false && failRes.score === 8 && failRes.certificate === null && failRes.certificateOff === false && failRes.review.length === 4, 'a fail: 8 of 12, no certificate, 4 to review');
  err = null; try { await svc.submit(db, U('ana'), unit.id, {attemptId: t1.attemptId, answers: truth.map(q => q.answer)}); } catch (e) { err = e; }
  ok(err?.status === 409, 'the same attempt cannot be submitted twice');

  const t2 = await svc.start(db, U('ana'), unit.id);
  const truth2 = buildTest(unit, (await db.query("SELECT value FROM meta WHERE key = 'unit-test:ana:" + unit.id + "'")).rows[0].value.active.seed);
  const win = await svc.submit(db, U('ana'), unit.id, {attemptId: t2.attemptId, answers: truth2.map(q => q.answer)});
  ok(win.passed && win.score === 12 && win.certificate?.level === unit.level && /^USL-/.test(win.certificate.number), 'a pass issues a level certificate with a USL number');
  const v = await verify(db, win.certificate.number);
  ok(v.valid === true && v.level === 'A1', 'the certificate verifies publicly as valid, level A1');
  const lst = await svc.list(db, U('ana'));
  ok(lst[0].passed && lst[0].best === 12 && lst[0].certificate === win.certificate.number && lst[0].attemptsToday === 2, 'the list shows passed, best score, the certificate and today\'s attempts');

  const t3 = await svc.start(db, U('ana'), unit.id);
  const truth3 = buildTest(unit, (await db.query("SELECT value FROM meta WHERE key = 'unit-test:ana:" + unit.id + "'")).rows[0].value.active.seed);
  const again = await svc.submit(db, U('ana'), unit.id, {attemptId: t3.attemptId, answers: truth3.map(q => q.answer)});
  ok(again.certificate.number === win.certificate.number, 'passing again gives back the same certificate, not a second one');
  ok((await listFor(db, 'ana')).filter(c => isCourseCertificate(c) && c.status === 'valid').length === 1, 'only one valid certificate for the unit');

  console.log('-- the placement certificate is separate');
  await db.tx(q => q.query(`INSERT INTO assessments (id, user_id, kind, result, created_at) VALUES ($1,'ana','placement',$2::jsonb, now())`, ['as1', JSON.stringify({level: 'B1', skillLevels: {}})]));
  const placed = await issue(db, repo, {id: 'ana', name: 'Learner ana'});
  ok(placed.certificate?.level === 'B1' && !placed.certificate.assessmentId.startsWith('unit:'), 'a placement certificate is issued as before');
  const all = await listFor(db, 'ana');
  ok(all.filter(c => c.status === 'valid').length === 2 && all.every(c => c.status === 'valid'), 'the unit certificate stays valid and the placement one is a second valid certificate');
  const placed2 = await issue(db, repo, {id: 'ana', name: 'Learner ana'});
  ok(placed2.existing === true, 'asking for the placement certificate again does not touch the unit one');

  console.log('-- off switches and limits');
  const noCert = createUnitTests({certEnabled: () => false});
  await finish('ben', COURSE[0]);
  const b1 = await noCert.start(db, U('ben'), unit.id);
  const bt = buildTest(unit, (await db.query("SELECT value FROM meta WHERE key = 'unit-test:ben:" + unit.id + "'")).rows[0].value.active.seed);
  const bwin = await noCert.submit(db, U('ben'), unit.id, {attemptId: b1.attemptId, answers: bt.map(q => q.answer)});
  ok(bwin.passed && bwin.certificate === null && bwin.certificateOff === true, 'with CERTIFICATES off a pass is recorded but no certificate is issued');
  await mk('cy'); await finish('cy', unit);
  let last; for (let i = 0; i < MAX_PER_DAY; i++) last = await svc.start(db, U('cy'), unit.id);
  err = null; try { await svc.start(db, U('cy'), unit.id); } catch (e) { err = e; }
  ok(last && err?.status === 429, `the ${MAX_PER_DAY + 1}th start in a day is refused (429)`);
  err = null; const r = await issueLevel(db, U('cy'), {level: 'Z9', unitId: 'x'});
  ok(r.status === 400, 'issueLevel refuses a bad level');

  console.log('-- route');
  const customer = {db: async () => db, requireUser: (req, res, next) => { const id = req.get('x-user'); if (!id) return res.status(401).json({error: 'sign in'}); req.customer = U(id); next(); }};
  const serve = async env => { const app = express(); app.use(express.json()); app.use('/api', unitTestsRouter(customer, {env, service: svc})); const s = await new Promise(rs => { const x = app.listen(0, '127.0.0.1', () => rs(x)); }); return {s, base: `http://127.0.0.1:${s.address().port}/api/customer/unit-tests`}; };
  const off = await serve({});
  ok((await fetch(off.base, {headers: {'x-user': 'ana'}})).status === 404 && (await fetch(off.base + '/' + unit.id + '/start', {method: 'POST', headers: {'x-user': 'ana'}})).status === 404, 'off: every route answers 404');
  off.s.close();
  const on = await serve({UNIT_TESTS: 'on'});
  const hdr = {'x-user': 'ben', 'content-type': 'application/json'};
  ok((await fetch(on.base)).status === 401, 'on: signed out is 401');
  const lr = await (await fetch(on.base, {headers: hdr})).json();
  ok(lr.units.length === COURSE.length && lr.units[0].questions === QUESTIONS, 'on: the list has every unit');
  ok((await fetch(on.base + '/' + unit.id + '/submit', {method: 'POST', headers: hdr, body: JSON.stringify({attemptId: 5, answers: 'x'})})).status === 400, 'on: a bad submit body is 400');
  const sr = await fetch(on.base + '/' + unit.id + '/start', {method: 'POST', headers: hdr});
  const sb = await sr.json();
  ok(sr.status === 200 && sb.questions.length === QUESTIONS && sr.headers.get('cache-control') === 'no-store', 'on: start answers 200, not cached');
  const wrong = await fetch(on.base + '/' + unit.id + '/submit', {method: 'POST', headers: hdr, body: JSON.stringify({attemptId: sb.attemptId, answers: sb.questions.map(() => 'x')})});
  const wb = await wrong.json();
  ok(wrong.status === 200 && wb.score === 0 && wb.passed === false && wb.review.length === QUESTIONS, 'on: a wrong submit scores 0 and lists the review');
  on.s.close();
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll unit test tests passed.');
process.exit(failures ? 1 : 0);
