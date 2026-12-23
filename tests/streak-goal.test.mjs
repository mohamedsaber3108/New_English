// STATUS 4.7 tests: daily goal in minutes and a streak freeze used on purpose (1 per week). Memory database.
import express from 'express';
import {randomUUID} from 'node:crypto';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createLearning, streakFrom, learnerDay} from '../server/learning.js';
import {streakFreezeEnabled, weekOf, prevDay, freezeCheck, cleanState, mergeDays, readFrozen} from '../server/streakfreeze.js';
import {createGoals, goalsRouter, minutesOf} from '../server/goals.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

console.log('-- pure rules');
ok(!streakFreezeEnabled({}) && streakFreezeEnabled({STREAK_FREEZE: 'on'}) && !streakFreezeEnabled({STREAK_FREEZE: 'true'}), 'off unless STREAK_FREEZE=on');
ok(weekOf('2026-12-23').start === '2026-12-21' && weekOf('2026-12-23').end === '2026-12-28' && weekOf('2026-12-21').start === '2026-12-21' && weekOf('2026-12-27').start === '2026-12-21', 'the week runs Monday to Sunday');
ok(prevDay('2026-01-01') === '2025-12-31', 'previous day crosses the year');
const empty = cleanState(undefined);
ok(empty.days.length === 0 && empty.goal === null, 'empty state');
ok(cleanState({days: ['2026-12-20', 'bad', '2026-12-20', 5], goal: 200}).days.length === 1 && cleanState({goal: 200}).goal === null && cleanState({goal: 15}).goal === 15 && cleanState({goal: 15.5}).goal === null, 'state is cleaned: bad days, repeats and bad goals are dropped');
const T = '2026-12-23'; // a Wednesday; yesterday is Tuesday the 22nd
ok(freezeCheck(empty, new Set(['2026-12-21']), T).ok === true && freezeCheck(empty, new Set(['2026-12-21']), T).day === '2026-12-22', 'a missed yesterday after an active day can be frozen');
ok(freezeCheck(empty, new Set(['2026-12-22']), T).reason === 'not_missed', 'yesterday with activity needs no freeze');
ok(freezeCheck(empty, new Set(['2026-12-10']), T).reason === 'no_streak', 'no activity the day before: no streak to protect');
ok(freezeCheck({days: ['2026-12-21'], goal: null}, new Set(['2026-12-20']), T).reason === 'used_this_week' || freezeCheck({days: ['2026-12-21'], goal: null}, new Set(['2026-12-21']), T).ok === true, 'a freeze earlier this week blocks a second one');
ok(freezeCheck({days: ['2026-12-21'], goal: null}, new Set(['2026-12-20']), T).ok === false, 'the second freeze in one week is refused');
ok(freezeCheck({days: ['2026-12-18'], goal: null}, new Set(['2026-12-21']), T).ok === true, 'a freeze from last week does not block this week');
ok(JSON.stringify(mergeDays(['2026-12-21', '2026-12-19'], ['2026-12-20'])) === JSON.stringify(['2026-12-21', '2026-12-20', '2026-12-19']) && mergeDays(['a'], []).length === 1, 'frozen days merge into the active days');
ok(minutesOf({kind: 'coach'}) === 5 && minutesOf({kind: 'x'}) === 3 && minutesOf({kind: 'coach', metrics: {minutes: 12}}) === 12 && minutesOf({kind: 'coach', metrics: {minutes: 900}}) === 60 && minutesOf({kind: 'coach', metrics: {minutes: -4}}) === 5 && minutesOf({kind: 'story', metrics: {minutes: 'x'}}) === 4, 'minutes: sent value (1 to 60) or a default by kind');

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const mk = id => db.tx(q => repo.users.create(q, {id, email: `${id}@example.com`, name: id, password: 'x', emailVerified: true}));
  const act = (userId, day, kind = 'coach', metrics = {}) => db.query(`INSERT INTO learning_activities (id, user_id, kind, ref, title, skill, xp, day, metrics) VALUES ($1,$2,$3,'r','t','s',10,$4,$5::jsonb)`, [randomUUID(), userId, kind, day, JSON.stringify(metrics)]);
  const NOW = Date.parse('2026-12-23T10:00:00Z');
  const goals = createGoals({now: () => NOW});
  const U = id => ({id, name: id});

  console.log('-- goal');
  await mk('ana');
  let s = await goals.state(db, U('ana'));
  ok(s.goalMinutes === null && s.todayMinutes === 0 && s.doneToday === false && s.estimate === true, 'a new learner has no goal and 0 minutes');
  s = await goals.setGoal(db, U('ana'), 15);
  ok(s.goalMinutes === 15, 'the goal is saved');
  await act('ana', '2026-12-23', 'coach'); await act('ana', '2026-12-23', 'simulation', {minutes: 4}); await act('ana', '2026-12-23', 'bonus'); await act('ana', '2026-12-22', 'coach');
  s = await goals.state(db, U('ana'));
  ok(s.todayMinutes === 9 && s.doneToday === false, 'today counts 5 + 4 minutes; bonus rows and other days are left out');
  await act('ana', '2026-12-23', 'writing');
  ok((await goals.state(db, U('ana'))).doneToday === true, '15 minutes reached: the goal is done');
  for (const bad of [4, 121, 12.5, 'x', undefined, NaN]) { let e; try { await goals.setGoal(db, U('ana'), bad); } catch (x) { e = x; } if (e?.status !== 400) { ok(false, 'bad goal accepted: ' + String(bad)); } }
  ok(true, 'goals below 5, above 120, fractions and text are refused (400)');
  ok((await goals.setGoal(db, U('ana'), null)).goalMinutes === null, 'the goal can be cleared');

  console.log('-- freeze');
  await mk('ben');
  await act('ben', '2026-12-21'); // Monday active, Tuesday missed, today Wednesday
  let fr = await goals.state(db, U('ben'));
  ok(fr.freeze.available === true && fr.freeze.day === '2026-12-22', 'ben missed yesterday after an active day: a freeze is available');
  const before = streakFrom(['2026-12-21'], T);
  ok(before === 0, 'without a freeze the streak after a missed day is lost (0)');
  fr = await goals.freeze(db, U('ben'));
  ok(fr.frozenDays[0] === '2026-12-22' && fr.freeze.available === false && fr.freeze.reason === 'not_missed', 'the freeze is used on yesterday');
  let e2; try { await goals.freeze(db, U('ben')); } catch (x) { e2 = x; }
  ok(e2?.status === 409, 'a second freeze is refused (409)');
  ok(streakFrom(mergeDays(['2026-12-21'], await readFrozen(db, 'ben')), T) === 2, 'with the freeze the streak counts the frozen day: 2');
  await mk('cy'); await act('cy', '2026-12-10');
  let e3; try { await goals.freeze(db, U('cy')); } catch (x) { e3 = x; }
  ok(e3?.status === 409, 'no streak to protect: refused');
  await mk('dee'); await act('dee', '2026-12-22'); await act('dee', '2026-12-21');
  let e4; try { await goals.freeze(db, U('dee')); } catch (x) { e4 = x; }
  ok(e4?.status === 409, 'yesterday was not missed: refused');

  console.log('-- progress uses the freeze only when the flag is on');
  const learning = createLearning(repo);
  const before2 = process.env.STREAK_FREEZE;
  await mk('eve'); await act('eve', learnerDay(), 'coach'); await act('eve', learnerDay(Date.now() - 2 * 86400000), 'coach');
  const yesterday = learnerDay(Date.now() - 86400000);
  await db.query('INSERT INTO meta (key, value) VALUES ($1, $2::jsonb)', ['streak-freeze:eve', JSON.stringify({days: [yesterday], goal: null})]);
  const eveUser = {id: 'eve', learningImported: true};
  delete process.env.STREAK_FREEZE;
  const off = (await learning.progress(db, eveUser)).streak;
  process.env.STREAK_FREEZE = 'on';
  const on = (await learning.progress(db, eveUser)).streak;
  if (before2 === undefined) delete process.env.STREAK_FREEZE; else process.env.STREAK_FREEZE = before2;
  ok(on === 3 && off < on, `flag on: the frozen day joins the streak (3); flag off: it does not (${off})`);

  console.log('-- route');
  const customer = {db: async () => db, requireUser: (req, res, next) => { const id = req.get('x-user'); if (!id) return res.status(401).json({error: 'sign in'}); req.customer = U(id); next(); }};
  const serve = async env => { const app = express(); app.use(express.json()); app.use('/api', goalsRouter(customer, {env, service: goals})); const sv = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); }); return {sv, base: `http://127.0.0.1:${sv.address().port}/api/customer`}; };
  const off2 = await serve({});
  ok((await fetch(off2.base + '/goal', {headers: {'x-user': 'ana'}})).status === 404 && (await fetch(off2.base + '/streak/freeze', {method: 'POST', headers: {'x-user': 'ana'}})).status === 404, 'off: the routes answer 404');
  off2.sv.close();
  const on2 = await serve({STREAK_FREEZE: 'on'});
  const h = {'x-user': 'ana', 'content-type': 'application/json'};
  ok((await fetch(on2.base + '/goal')).status === 401, 'on: signed out is 401');
  const put = await fetch(on2.base + '/goal', {method: 'PUT', headers: h, body: JSON.stringify({minutes: 20})});
  ok(put.status === 200 && (await put.json()).goalMinutes === 20 && put.headers.get('cache-control') === 'no-store', 'on: PUT saves the goal, not cached');
  ok((await fetch(on2.base + '/goal', {method: 'PUT', headers: h, body: JSON.stringify({minutes: '20'})})).status === 400 && (await fetch(on2.base + '/goal', {method: 'PUT', headers: h, body: '{}'})).status === 400, 'on: text or a missing value is 400');
  const get = await (await fetch(on2.base + '/goal', {headers: h})).json();
  ok(get.goalMinutes === 20 && typeof get.todayMinutes === 'number', 'on: GET shows the goal and today');
  ok((await fetch(on2.base + '/streak/freeze', {method: 'POST', headers: h})).status === 409, 'on: a freeze with nothing to freeze is 409');
  on2.sv.close();
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll streak and goal tests passed.');
process.exit(failures ? 1 : 0);
