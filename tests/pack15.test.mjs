// Pack 15 (C19): A/B tests on engine settings. Pure checks for assignment, overrides, validation and the statistics,
// then database checks for the lifecycle, audit, exposure recording, outcomes and the migration.
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {bucketFor, variantFor, applyExperiments, cleanExperiment, normalCdf, twoProportionTest, analyse, TESTABLE, LIMITS, isTestable} from '../server/stage3/experiments.js';
import {mergeControl} from '../server/stage3/control.js';
import {createStage3} from '../server/stage3/service.js';
import {experimentsDb} from '../server/db/experiments.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const code = async (fn, status) => { try { await fn(); return false; } catch (e) { return e.status === status; } };
const DAY = 86400000;
const ctl = mergeControl(null);

console.log('-- which settings can be tested');
ok(isTestable('voice', 'ttsRate') && isTestable('situations', 'hintsAfterMisses') && isTestable('gamification', 'dailyGoalXp') && isTestable('motion', 'level'), 'per-learner settings can be tested');
ok(!isTestable('situations', 'enabled') && !isTestable('gamification', 'streakFreezes') && !isTestable('challenges', 'rewardXp') && !isTestable('announcements', 'text') && !isTestable('automation', 'enabled') && !isTestable('constructor', 'x') && !isTestable('voice', '__proto__'), 'shared and global settings (engine on/off, streak freezes, the daily challenge, banners, automation) cannot');
ok(Object.entries(TESTABLE).every(([e, ps]) => ps.every(p => ctl.engines[e] && Object.hasOwn(ctl.engines[e], p))), 'every testable setting exists in the Control Center');

console.log('-- validation');
const good = cleanExperiment({name: ' Slower <b>voice</b> ', engine: 'voice', param: 'ttsRate', value: 0.8, split: 40}, ctl);
ok(good.name === 'Slower voice' && good.value === 0.8 && good.control === ctl.engines.voice.ttsRate && good.split === 40, 'a valid experiment keeps the current value as the control');
ok(cleanExperiment({name: 'Default split', engine: 'voice', param: 'shadowing', value: false}, ctl).split === 50, 'the default split is 50%');
const bad400 = input => code(() => cleanExperiment(input, ctl), 400);
ok(await bad400({name: 'Wrong type', engine: 'situations', param: 'hintsAfterMisses', value: true}) && await bad400({name: 'Wrong type', engine: 'situations', param: 'hintsAfterMisses', value: null}) && await bad400({name: 'Wrong type', engine: 'voice', param: 'shadowing', value: 0}) && await bad400({name: 'Wrong type', engine: 'voice', param: 'accent', value: 5}), 'the test value must be the right kind, not coerced from true, null or 0');
ok(await bad400({name: 'x', engine: 'voice', param: 'ttsRate', value: 0.8}) && await bad400({name: 'Bad one', engine: 'voice', param: 'enabled', value: false}) && await bad400({name: 'Bad one', engine: 'voice', param: 'ttsRate', value: 99}) && await bad400({name: 'Bad one', engine: 'situations', param: 'strictness', value: 'wild'}) && await bad400({name: 'Same', engine: 'voice', param: 'ttsRate', value: ctl.engines.voice.ttsRate}), 'name, setting, range, allowed values and "same as now" are checked');
ok(await bad400({name: 'Split', engine: 'voice', param: 'ttsRate', value: 0.8, split: 5}) && await bad400({name: 'Split', engine: 'voice', param: 'ttsRate', value: 0.8, split: 95}) && await bad400({name: 'Split', engine: 'voice', param: 'ttsRate', value: 0.8, split: 50.5}), 'the split is a whole number from 10 to 90');

console.log('-- assignment and overrides');
const exp = {id: 'exp-1', engine: 'voice', param: 'ttsRate', value: 0.8, split: 30, status: 'running'};
ok(bucketFor('exp-1', 'u1') === bucketFor('exp-1', 'u1') && bucketFor('exp-1', 'u1') !== bucketFor('exp-2', 'u1') || bucketFor('exp-1', 'u2') !== bucketFor('exp-2', 'u2'), 'a learner always gets the same bucket for an experiment, and experiments differ');
let b = 0; for (let i = 0; i < 20000; i++) if (variantFor(exp, 'user-' + i) === 'B') b++;
ok(b / 20000 > 0.28 && b / 20000 < 0.32, `a 30% split puts about 30% in B (${(100 * b / 20000).toFixed(1)}%)`);
const inB = 'user-' + [...Array(200).keys()].find(i => variantFor(exp, 'user-' + i) === 'B'), inA = 'user-' + [...Array(200).keys()].find(i => variantFor(exp, 'user-' + i) === 'A');
const before = JSON.stringify(ctl);
const forB = applyExperiments(ctl, [exp], inB), forA = applyExperiments(ctl, [exp], inA);
ok(forB.engines.voice.ttsRate === 0.8 && forA === ctl && JSON.stringify(ctl) === before && forB.engines.voice.accent === ctl.engines.voice.accent && forB.engines.situations === ctl.engines.situations, 'B sees the test value, A sees the plain settings, and the shared settings object is never changed');
ok(applyExperiments(ctl, [], inB) === ctl && applyExperiments(ctl, [{...exp, engine: 'voice', param: 'enabled', value: false}], inB) === ctl, 'no running test, or an untestable setting, changes nothing');

console.log('-- statistics');
ok(Math.abs(normalCdf(0) - 0.5) < 1e-6 && Math.abs(normalCdf(1.96) - 0.975) < 1e-3 && Math.abs(normalCdf(-1.96) - 0.025) < 1e-3, 'the normal distribution function is right');
const strong = twoProportionTest(100, 1000, 150, 1000), equal = twoProportionTest(100, 1000, 100, 1000);
ok(strong.p < 0.001 && strong.z > 3 && equal.p === 1 && twoProportionTest(1, 0, 1, 1) === null, 'the two-proportion test separates a real gap from none');
const o = (n, returned, xp = 0) => ({n, eligible: n, returned, xp});
ok(analyse({A: o(40, 10), B: o(40, 30)}).verdict === 'not-enough-data', 'under 100 learners per group there is no verdict');
ok(analyse({A: o(500, 100), B: o(500, 105)}).verdict === 'no-clear-difference', 'a small gap is not called a win');
const win = analyse({A: o(500, 100, 5000), B: o(500, 160, 9000)});
ok(win.verdict === 'b-better' && win.B.returnRate === 32 && win.A.avgXp === 10 && /Control Center/.test(win.summary), 'a clear gap names the winner and says the team applies it');
ok(analyse({A: o(500, 160), B: o(500, 100)}).verdict === 'a-better', 'a clear loss for B is reported too');

console.log('-- lifecycle and audit (database)');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const stage3 = createStage3(repo), getDb = async () => db, X = stage3.experiments;
  const actor = {type: 'admin', id: 'a1'};
  const draft = await X.create(db, {input: {name: 'Slower voice', engine: 'voice', param: 'ttsRate', value: 0.8, split: 50}, by: 'a@x', reason: 'try it', actor});
  ok(draft.status === 'draft' && (await X.list(db)).length === 1, 'an experiment starts as a draft');
  ok((await X.running(getDb)).length === 0 && (await stage3.platformConfig(getDb, 'u-1')).engines.voice.ttsRate === ctl.engines.voice.ttsRate, 'a draft changes nothing for anyone');
  const started = await X.start(db, draft.id, {reason: 'go', actor});
  ok(started.status === 'running' && started.startedAt && await code(() => X.start(db, draft.id, {actor}), 409), 'a draft starts once');
  ok(await code(() => X.create(db, {input: {name: 'Other', engine: 'voice', param: 'ttsRate', value: 0.7}, actor}).then(e => X.start(db, e.id, {actor})), 409), 'two experiments cannot test the same setting at once');
  const names = [['voice', 'slowRate', 0.6], ['voice', 'passScore', 80], ['motion', 'level', 'off']];
  const ids = []; for (const [e, p, v] of names) ids.push((await X.create(db, {input: {name: `Test ${p}`, engine: e, param: p, value: v}, actor})).id);
  await X.start(db, ids[0], {actor}); await X.start(db, ids[1], {actor});
  ok(await code(() => X.start(db, ids[2], {actor}), 409), `at most ${LIMITS.running} tests run at once`);
  await X.stop(db, ids[0], {actor}); await X.stop(db, ids[1], {actor});
  ok(await code(() => X.start(db, ids[0], {actor}), 409) && await code(() => X.remove(db, draft.id, {actor}), 409), 'a stopped test cannot be restarted and a running one cannot be deleted');

  console.log('-- what learners see, and exposure');
  const users = Array.from({length: 40}, (_, i) => 'lrn-' + i);
  for (const id of users) await db.tx(q => repo.users.create(q, {id, email: id + '@example.com', name: 'Learner ' + id, password: 'x'}));
  const exps = await X.running(getDb), run = exps.find(e => e.id === draft.id);
  const seenValues = new Set();
  let allMatch = true;
  for (const id of users) {
    const cfg = await stage3.platformConfig(getDb, id);
    seenValues.add(cfg.engines.voice.ttsRate);
    if ((variantFor(run, id) === 'B') !== (cfg.engines.voice.ttsRate === 0.8)) allMatch = false;
  }
  ok(allMatch && seenValues.has(0.8) && seenValues.has(ctl.engines.voice.ttsRate), 'each signed-in learner sees their own group\'s value, every time');
  ok(!JSON.stringify(await stage3.platformConfig(getDb, users[0])).includes('experiment') && (await stage3.platformConfig(getDb)).engines.voice.ttsRate === ctl.engines.voice.ttsRate, 'learners are never told about a test, and a signed-out visitor sees the plain settings');
  await new Promise(r => setTimeout(r, 150)); // exposure is written after the answer
  const counts = (await db.query('SELECT variant, count(*) AS n FROM experiment_exposures WHERE experiment_id = $1 GROUP BY variant', [draft.id])).rows;
  ok(counts.reduce((s, r) => s + Number(r.n), 0) === 40 && counts.every(r => Number(r.n) > 5), 'every learner who loaded the app is recorded once, in both groups');
  for (const id of users.slice(0, 5)) await stage3.platformConfig(getDb, id);
  await new Promise(r => setTimeout(r, 100));
  ok(await experimentsDb.exposureCount(db, draft.id) === 40, 'visiting again does not add another row');
  ok(JSON.stringify((await X.controlFor(getDb, users[0])).engines.gamification) === JSON.stringify(ctl.engines.gamification), 'other engines are untouched');

  console.log('-- outcomes');
  await db.tx(q => q.query("UPDATE experiment_exposures SET exposed_at = now() - interval '3 days' WHERE experiment_id = $1", [draft.id]));
  const activity = (userId, xp, at) => ({id: randomUUID(), userId, clientId: null, kind: 'simulation', ref: 'ab-test', title: 'Practice', skill: 'Functional English', words: [], summary: '', metrics: {}, xp, day: new Date(at).toISOString().slice(0, 10), createdAt: new Date(at).toISOString()});
  const pick = v => users.filter(id => variantFor(run, id) === v);
  const bUsers = pick('B'), aUsers = pick('A');
  for (const id of bUsers.slice(0, 3)) await db.tx(q => repo.learning.insertActivity(q, activity(id, 30, Date.now() - DAY)));      // came back
  for (const id of aUsers.slice(0, 1)) await db.tx(q => repo.learning.insertActivity(q, activity(id, 20, Date.now() - DAY)));
  await db.tx(q => repo.learning.insertActivity(q, activity(aUsers[1], 50, Date.now() - 3 * DAY + 1000))); // same day: XP but not "came back"
  await db.tx(q => repo.learning.insertActivity(q, {...activity(aUsers[2], 500, Date.now() - DAY), kind: 'bonus'}));
  const out = await experimentsDb.outcomes(db, draft.id, new Date().toISOString());
  ok(out.B.returned === 3 && out.A.returned === 1 && out.B.n === bUsers.length && out.A.n === aUsers.length && out.A.eligible === aUsers.length && out.B.xp === 90 && out.A.xp === 70, 'outcomes count who came back (a day later) and XP per group');
  ok(out.A.returned === 1 && out.A.xp === 70, 'bonus-XP rows (for example from a win-back message) are not a comeback and not practice XP');
  const res = await X.results(db, draft.id);
  ok(res.warning === null, 'no warning while the Control Center value is unchanged');
  ok(res.experiment.id === draft.id && res.verdict === 'not-enough-data' && res.A.n === aUsers.length && !JSON.stringify(res).includes('@example.com'), 'results are read per group, with no learner details');
  await db.tx(q => q.query("UPDATE experiment_exposures SET exposed_at = now() - interval '1 hour' WHERE experiment_id = $1", [draft.id]));
  ok((await experimentsDb.outcomes(db, draft.id, new Date().toISOString())).A.eligible === 0 && (await experimentsDb.outcomes(db, draft.id, new Date().toISOString())).A.n === aUsers.length, 'a learner shown their version less than a day ago is counted, but not yet in the comeback rate');

  await stage3.saveControl(db, {voice: {ttsRate: 0.7}}, {email: 'admin@example.com'});
  stage3.invalidate();
  ok(/changed in the Control Center after this test started/.test((await X.results(db, draft.id)).warning || ''), 'results warn when the tested setting was edited after the start');
  console.log('-- stop and delete');
  const stopped = await X.stop(db, draft.id, {reason: 'done', actor});
  ok((await X.results(db, draft.id)).warning === null, 'after a stop an edit of the setting no longer shows a warning'); 
  ok(stopped.status === 'stopped' && stopped.stoppedAt && (await X.running(getDb)).length === 0, 'stopping ends the test at once');
  X.invalidate();
  ok((await stage3.platformConfig(getDb, bUsers[0])).engines.voice.ttsRate === 0.7, 'after the stop every learner is back on the Control Center value');
  const newcomer = 'lrn-late'; await db.tx(q => repo.users.create(q, {id: newcomer, email: 'late@example.com', name: 'Late', password: 'x'}));
  await stage3.platformConfig(getDb, newcomer); await new Promise(r => setTimeout(r, 100));
  ok((await db.query('SELECT 1 FROM experiment_exposures WHERE user_id = $1', [newcomer])).rows.length === 0, 'no one is recorded after a test has stopped');
  await X.remove(db, draft.id, {actor});
  ok(await experimentsDb.exposureCount(db, draft.id) === 0 && !(await X.list(db)).some(e => e.id === draft.id), 'deleting removes the test and its exposure rows');
  const events = (await db.query("SELECT event FROM audit_log WHERE event LIKE 'experiment_%' ORDER BY seq")).rows.map(r => r.event);
  ok(['experiment_created', 'experiment_started', 'experiment_stopped', 'experiment_deleted'].every(e => events.includes(e)), 'create, start, stop and delete are all in the audit log');
  for (let i = 0; i < LIMITS.stored + 2; i++) { try { await X.create(db, {input: {name: 'Filler ' + i, engine: 'situations', param: 'maxTurns', value: ctl.engines.situations.maxTurns + 1 + (i % 5)}, actor}); } catch (e) { if (e.status !== 409) throw e; } }
  ok((await X.list(db)).length <= LIMITS.stored, `at most ${LIMITS.stored} experiments are kept`);
} finally { await db.close(); }

console.log('-- wiring and migration');
const router = await readFile(new URL('../server/stage3/router.js', import.meta.url), 'utf8');
ok(/platformConfig\(getDb, await expUser\(req\)\)/.test(router) && /controlFor\(getDb, await expUser\(req\)\)/.test(router) && /controlFor\(getDb, req\.customer\.id\)/.test(router), 'the learner routes read their own group\'s settings');
const admin = await readFile(new URL('../server/stage3/admin-routes.js', import.meta.url), 'utf8');
ok(/'POST \/admin\/control\/experiments': 'engines\.write'/.test(admin) && /experiments\/:id\/results': 'dashboard\.read'/.test(admin), 'the admin routes carry permissions');
const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const names = async () => (await plain.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name);
  ok((await names()).includes('experiment_exposures') && plain.applied.includes('026_experiments.sql'), 'up: the exposure table and the migration record exist');
  await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/026_experiments.down.sql', import.meta.url), 'utf8')));
  ok(!(await names()).includes('experiment_exposures') && (await plain.query("SELECT 1 FROM schema_migrations WHERE name='026_experiments.sql'")).rows.length === 0, 'down: the table and the migration record are gone');
} finally { await plain.close(); }

if (failures) { console.error(`\nPack 15 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 15 tests passed.');
process.exit(0);