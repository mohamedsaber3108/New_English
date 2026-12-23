// STATUS 4.9 tests: the lesson editor (stored lessons, draft and publish, admin routes, learner list). Memory database.
import express from 'express';
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {validateLesson, listAll, listPublished, saveLesson, setStatus, removeLesson, learnerLesson, lessonsRouter, MAX_LESSONS} from '../server/coursecms.js';
import {registerControlRoutes, CONTROL_ROUTES} from '../server/stage3/admin-routes.js';
import {ALL_LESSONS, COURSE} from '../client/src/course/courseData.js';
import {adminEn} from '../client/src/i18n/areas/admin.en.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const good = () => ({id: 'custom-at-the-bank', unit: 'everyday', title: 'At the bank', goal: 'Open an account and ask about fees.',
  words: [['account', 'حساب', 'I want to open an account.'], ['deposit', 'إيداع', 'I would like to make a deposit.'], ['fee', 'رسوم', 'Is there a monthly fee?'], ['balance', 'رصيد', 'What is my balance?'], ['transfer', 'تحويل', 'I need to transfer money.']].map(([en, ar, ex]) => ({en, ar, ex})),
  pattern: {form: 'I would like to ___.', examples: ['I would like to open an account.', 'I would like to check my balance.']}, speak: 'I would like to open an account, please.', practice: {kind: 'situation', id: 'bank-visit'}});

console.log('-- validation');
ok(validateLesson(good()).lesson?.id === 'custom-at-the-bank', 'a good lesson passes');
const bads = [
  [{...good(), id: 'f1'}, 'the id must start with custom-'],
  [{...good(), id: ALL_LESSONS[0].id}, 'a built-in id is refused'],
  [{...good(), id: 'custom-Bad Id'}, 'spaces and capitals are refused in the id'],
  [{...good(), unit: 'nope'}, 'an unknown unit is refused'],
  [{...good(), title: 'ab'}, 'a short title is refused'],
  [{...good(), words: good().words.slice(0, 3)}, 'fewer than 4 words is refused'],
  [{...good(), words: [...good().words, ...good().words]}, 'more than 8 words is refused'],
  [{...good(), words: good().words.map((w, i) => i === 0 ? {...w, ar: 'account'} : w)}, 'a meaning without Arabic is refused'],
  [{...good(), words: good().words.map((w, i) => i === 0 ? {...w, en: 'acc0unt'} : w)}, 'a word with digits is refused'],
  [{...good(), words: good().words.map((w, i) => i === 1 ? {...w, en: 'account'} : w)}, 'a repeated word is refused'],
  [{...good(), words: good().words.map(w => ({...w, ex: 'Nothing here at all.'}))}, 'examples that do not contain their words are refused'],
  [{...good(), pattern: {form: 'I would like to ___.', examples: ['One only.']}}, 'fewer than 2 pattern examples is refused'],
  [{...good(), practice: {kind: 'video', id: 'x'}}, 'an unknown practice kind is refused'],
  [{...good(), title: 'At <b>the</b> bank'}, 'angle brackets are refused'],
  [null, 'no body is refused']];
for (const [input, label] of bads) ok(Array.isArray(validateLesson(input).errors) && validateLesson(input).errors.length > 0, label);
ok(validateLesson({...good(), title: '  At   the\nbank  '}).lesson.title === 'At the bank', 'spaces and new lines in text are cleaned');

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  console.log('-- storing');
  const audits = [];
  const onSaved = (q, x, action) => { audits.push([x.id, action]); };
  ok((await listAll(db)).length === 0, 'no custom lessons at first');
  const a = await saveLesson(db, good(), {by: 'adm1'}, onSaved);
  ok(a.status === 'draft' && a.version === 1 && a.updatedBy === 'adm1' && audits.at(-1)[1] === 'created', 'a new lesson is a draft (version 1) and the audit hook runs');
  ok((await listPublished(db)).length === 0, 'a draft is not returned to learners');
  const b = await saveLesson(db, {...good(), title: 'At the bank (new)'}, {by: 'adm1'}, onSaved);
  ok(b.version === 2 && b.title === 'At the bank (new)' && b.status === 'draft' && audits.at(-1)[1] === 'updated' && (await listAll(db)).length === 1, 'saving again updates it (version 2), no copy');
  let e; try { await saveLesson(db, {...good(), title: 'x'}, {}, onSaved); } catch (x) { e = x; }
  ok(e?.status === 400 && Array.isArray(e.errors), 'a bad lesson is a 400 with the list of problems');
  const p = await setStatus(db, 'custom-at-the-bank', 'published', {by: 'adm2'}, onSaved);
  ok(p.status === 'published' && p.publishedAt && (await listPublished(db)).length === 1, 'publishing makes it available to learners');
  e = null; try { await setStatus(db, 'custom-at-the-bank', 'published', {}, onSaved); } catch (x) { e = x; }
  ok(e?.status === 409, 'publishing twice is a 409');
  const c = await saveLesson(db, {...good(), goal: 'Open an account and ask about the fees.'}, {}, onSaved);
  ok(c.status === 'published' && c.version === 3, 'editing a published lesson keeps it published');
  e = null; try { await removeLesson(db, 'custom-at-the-bank', onSaved); } catch (x) { e = x; }
  ok(e?.status === 409, 'a published lesson cannot be deleted');
  e = null; try { await setStatus(db, 'custom-nope', 'published', {}, onSaved); } catch (x) { e = x; }
  ok(e?.status === 404, 'an unknown lesson is a 404');
  const shown = learnerLesson((await listPublished(db))[0]);
  ok(shown.custom === true && shown.level === 'A2' && !('status' in shown) && !('updatedBy' in shown) && shown.words.length === 5, 'learners get the lesson shape with its level and no admin fields');
  ok(ALL_LESSONS.every(l => l.id !== shown.id) && COURSE.every(u => u.lessons.every(l => !l.id.startsWith('custom-'))), 'the built-in course is untouched');
  await setStatus(db, 'custom-at-the-bank', 'draft', {}, onSaved);
  await removeLesson(db, 'custom-at-the-bank', onSaved);
  ok((await listAll(db)).length === 0 && audits.at(-1)[1] === 'deleted', 'unpublish then delete removes it');
  for (let i = 0; i < MAX_LESSONS; i++) await saveLesson(db, {...good(), id: `custom-l${i}`}, {});
  e = null; try { await saveLesson(db, {...good(), id: 'custom-one-too-many'}, {}); } catch (x) { e = x; }
  ok(e?.status === 400 && (await listAll(db)).length === MAX_LESSONS, `at most ${MAX_LESSONS} custom lessons`);
  for (let i = 0; i < MAX_LESSONS; i++) await removeLesson(db, `custom-l${i}`);

  console.log('-- admin routes');
  const seen = [], app = express(); app.use(express.json());
  const router = express.Router();
  const audited = [];
  registerControlRoutes(router, {stage3: {}, requireAdmin: perm => (req, res, next) => { seen.push(perm); next(); }, stepUp: (q, s, n) => n(), reasonOf: req => { if (!req.body?.reason) throw Object.assign(Error('A reason is required.'), {status: 400}); return req.body.reason; }, audit: async (q, row) => { audited.push(row.event); }, actorOf: () => ({id: 'adm1'}), fail: (res, err) => res.status(err.status || 503).json({error: err.message}), db: async () => db});
  app.use('/api', router);
  const sv = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const base = `http://127.0.0.1:${sv.address().port}/api/admin/control/course-lessons`;
  const call = (path, method, body) => fetch(base + path, {method, headers: {'content-type': 'application/json'}, body: body ? JSON.stringify(body) : undefined});
  const lr = await (await call('', 'GET')).json();
  ok(lr.units.length === COURSE.length && lr.lessons.length === 0, 'GET lists the units and no lessons yet');
  ok((await call('/custom-at-the-bank', 'PUT', {lesson: good()})).status === 400, 'PUT without a reason is refused');
  ok((await call('/custom-other', 'PUT', {reason: 'x', lesson: good()})).status === 400, 'PUT with an id that does not match the address is refused');
  ok((await call('/custom-at-the-bank', 'PUT', {reason: 'add', lesson: {...good(), title: 'x'}})).status === 400, 'PUT with a bad lesson is 400');
  const put = await call('/custom-at-the-bank', 'PUT', {reason: 'add lesson', lesson: good()});
  ok(put.status === 200 && (await put.json()).lesson.status === 'draft', 'PUT saves a draft');
  ok((await call('/custom-at-the-bank/publish', 'POST', {reason: 'ready'})).status === 200, 'publish works');
  ok((await call('/custom-at-the-bank', 'DELETE', {reason: 'x'})).status === 409, 'deleting a published lesson is 409');
  ok((await call('/custom-at-the-bank/unpublish', 'POST', {reason: 'pull back'})).status === 200 && (await call('/custom-at-the-bank', 'DELETE', {reason: 'cleanup'})).status === 200, 'unpublish then delete works');
  ok(['course_lesson_saved', 'course_lesson_published', 'course_lesson_unpublished', 'course_lesson_deleted'].every(ev => audited.includes(ev)), 'every change writes an audit event');
  ok(seen.includes('content.write') && seen.includes('dashboard.read'), 'reads need dashboard.read and writes need content.write');
  ok(['GET /admin/control/course-lessons', 'PUT /admin/control/course-lessons/:id', 'POST /admin/control/course-lessons/:id/publish', 'POST /admin/control/course-lessons/:id/unpublish', 'DELETE /admin/control/course-lessons/:id'].every(k => CONTROL_ROUTES[k]), 'all five routes are in the permission table');
  sv.close();

  console.log('-- learner route');
  await saveLesson(db, good(), {}); await setStatus(db, 'custom-at-the-bank', 'published', {});
  await saveLesson(db, {...good(), id: 'custom-hidden'}, {});
  const customer = {db: async () => db, requireUser: (req, res, next) => req.get('x-user') ? next() : res.status(401).json({error: 'sign in'})};
  const lapp = express(); lapp.use('/api', lessonsRouter(customer));
  const lsv = await new Promise(r => { const x = lapp.listen(0, '127.0.0.1', () => r(x)); });
  const url = `http://127.0.0.1:${lsv.address().port}/api/customer/course-lessons`;
  ok((await fetch(url)).status === 401, 'signed out is 401');
  const lres = await fetch(url, {headers: {'x-user': 'a'}});
  const lbody = await lres.json();
  ok(lres.status === 200 && lbody.lessons.length === 1 && lbody.lessons[0].id === 'custom-at-the-bank', 'a signed-in learner gets only the published lesson');
  lsv.close();

  console.log('-- screen texts');
  const src = await readFile(new URL('../client/src/AdminControl.jsx', import.meta.url), 'utf8');
  const used = [...src.matchAll(/'(control\.lessoneditor\.\d+)'/g)].map(m => m[1]);
  ok(used.length >= 30 && used.every(k => adminEn[k]), 'every editor text key used by the screen exists in the English table');
  ok(Object.keys(adminEn).filter(k => k.startsWith('control.lessoneditor.')).every(k => used.includes(k)), 'no editor text key is left unused');
  void repo;
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll lesson editor tests passed.');
process.exit(failures ? 1 : 0);
