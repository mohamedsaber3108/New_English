// K5 tests: per-lesson numbers for the Control Center (finished, reached, drop-off), counts only.
import {randomUUID} from 'node:crypto';
import express from 'express';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {lessonStats} from '../server/stage3/dropoff.js';
import {registerControlRoutes, CONTROL_ROUTES} from '../server/stage3/admin-routes.js';
import {ALL_LESSONS} from '../client/src/course/courseData.js';
import {adminEn} from '../client/src/i18n/areas/admin.en.js';
import {readFile} from 'node:fs/promises';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const NOW = Date.parse('2026-12-22T10:00:00Z');
const [L1, L2, L3] = ALL_LESSONS;

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const mk = id => db.tx(q => repo.users.create(q, {id, email: `${id}@example.com`, name: id, password: 'x', emailVerified: true}));
  const act = (userId, ref, day, {kind = 'course', xp = 10} = {}) => db.query(`INSERT INTO learning_activities (id, user_id, kind, ref, title, skill, xp, day) VALUES ($1,$2,$3,$4,'t','s',$5,$6)`, [randomUUID(), userId, kind, ref, xp, day]);
  console.log('-- empty');
  const none = await lessonStats(db, {now: NOW});
  ok(none.lessons.length === ALL_LESSONS.length && none.lessons.every(l => l.finished === 0 && l.attempts === 0) && none.totals.activeLearners === 0, 'no activity: every lesson has zero and the list follows the course order');
  ok(none.lessons[0].id === L1.id && none.lessons[1].id === L2.id, 'lessons come in course order');

  for (const u of ['a', 'b', 'c', 'd', 'e']) await mk(u);
  await act('a', 'lesson-' + L1.id, '2026-12-20'); await act('a', 'lesson-' + L1.id, '2026-12-21'); // a retry: 2 attempts, 1 learner
  await act('a', 'lesson-' + L2.id, '2026-12-21'); await act('a', 'lesson-' + L3.id, '2026-12-10');
  await act('b', 'lesson-' + L1.id, '2026-12-01'); await act('b', 'lesson-' + L2.id, '2026-12-02');
  await act('c', 'lesson-' + L1.id, '2026-12-21');
  await act('d', 'practice-x', '2026-12-21', {kind: 'simulation'}); // active, no lesson
  await act('e', 'lesson-' + L1.id, '2026-12-05', {kind: 'legacy'}); // legacy rows never count
  await act('e', 'lesson-not-in-the-course', '2026-12-21'); // an unknown lesson is ignored
  console.log('-- numbers');
  const r = await lessonStats(db, {now: NOW});
  const [s1, s2, s3] = r.lessons;
  ok(r.totals.activeLearners === 5 && r.totals.lessonLearners === 3, 'totals: 5 learners with non-legacy activity (e has an activity on an unknown lesson), 3 with a finished lesson');
  ok(s1.finished === 3 && s1.attempts === 4 && s1.reached === 5 && s1.dropOff === 2 && s1.dropOffPct === 40, 'lesson 1: 3 finished, 4 attempts (legacy left out), 5 reached (everyone active), 2 dropped (40%)');
  ok(s2.finished === 2 && s2.reached === 3 && s2.dropOff === 1 && s2.dropOffPct === 33, 'lesson 2: reached = finished lesson 1 or 2 (a, b, c), 2 finished, 1 dropped (33%)');
  ok(s3.finished === 1 && s3.reached === 2 && s3.dropOff === 1 && s3.dropOffPct === 50, 'lesson 3: reached = finished lesson 2 or 3 (a, b), 1 finished (50% dropped)');
  ok(s1.last7 === 2 && s2.last7 === 1 && s3.last7 === 0 && s3.lastDay === '2026-12-10', 'last 7 days counts learners, and the last day is kept');
  ok(r.lessons[3].finished === 0 && r.lessons[3].reached === 1 && r.lessons[3].dropOffPct === 100, 'a lesson nobody finished shows its reached count and 100% drop-off');
  ok(!JSON.stringify(r).includes('example.com') && !JSON.stringify(r).includes('"a"'), 'no learner id, name or email is in the answer');
  ok(r.truncated === false, 'not truncated on a small database');

  console.log('-- route and texts');
  ok(CONTROL_ROUTES['GET /admin/control/lessons'] === 'dashboard.read', 'the route is in the permission table as dashboard.read');
  const app = express(); const seen = [];
  const router = express.Router();
  registerControlRoutes(router, {stage3: {}, requireAdmin: perm => (req, res, next) => { seen.push(perm); next(); }, stepUp: (q, s, n) => n(), reasonOf: () => '', audit: async () => {}, actorOf: () => ({}), fail: (res, e) => res.status(503).json({error: 'x'}), db: async () => db});
  app.use('/api', router);
  const srv = await new Promise(rs => { const x = app.listen(0, '127.0.0.1', () => rs(x)); });
  const res = await fetch(`http://127.0.0.1:${srv.address().port}/api/admin/control/lessons`);
  const body = await res.json();
  ok(res.status === 200 && seen.includes('dashboard.read') && res.headers.get('cache-control') === 'no-store' && body.lessons.length === ALL_LESSONS.length, 'the route answers 200, needs dashboard.read, and is not cached');
  srv.close();
  const src = await readFile(new URL('../client/src/AdminControl.jsx', import.meta.url), 'utf8');
  const used = [...src.matchAll(/t\('(control\.lessons\.\d+)'/g)].map(m => m[1]);
  ok(used.length >= 8 && used.every(k => adminEn[k]), 'every lesson-stats text key used by the screen exists in the English table');
  ok(Object.keys(adminEn).filter(k => k.startsWith('control.lessons.')).every(k => used.includes(k)), 'no lesson-stats text key is left unused');
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll lesson stats tests passed.');
process.exit(failures ? 1 : 0);
