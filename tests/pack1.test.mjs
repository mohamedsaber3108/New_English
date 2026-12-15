// Pack 1 (engagement): streak freeze (feature 13), broadcast reach preview (upgrade 2), weekly cap on automatic
// messages (upgrade 5), a tighter practice rate limit (upgrade 14) and lighter motion on light devices (upgrade 18).
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {streakInfo, streakFrom, setStreakFreezes, streakFreezes} from '../server/learning.js';
import {lightDevice} from '../client/src/stage3/device.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = p => readFile(new URL('../' + p, import.meta.url), 'utf8');

console.log('-- streak freeze');
const T = '2026-11-10';
ok(streakFrom(['2026-11-10', '2026-11-08'], T, {freezes: 0}) === 1, 'no freezes: a missed day breaks the streak (old rule kept)');
const one = streakInfo(['2026-11-10', '2026-11-08', '2026-11-07'], T, {freezes: 1});
ok(one.streak === 3 && one.frozen.join() === '2026-11-09' && one.freezesLeft === 0, 'one freeze covers one missed day; the streak counts active days only');
ok(streakInfo(['2026-11-10', '2026-11-08', '2026-11-06'], T, {freezes: 1}).streak === 2, 'a second gap in the same 30 days ends the streak');
ok(streakInfo(['2026-11-10', '2026-11-07'], T, {freezes: 3}).streak === 1, 'two missed days in a row are never covered');
ok(streakInfo(['2026-11-10', '2026-11-09'], T, {freezes: 1}).freezesLeft === 1 && streakInfo([], T, {freezes: 1}).streak === 0, 'unused freezes are reported; no activity is no streak');
const long = []; for (let i = 0; i < 70; i++) { const d = new Date(Date.UTC(2026, 10, 10) - i * 86400000).toISOString().slice(0, 10); if (i !== 5 && i !== 40) long.push(d); }
ok(streakInfo(long, T, {freezes: 1}).streak === 68, 'over a long streak, one freeze per 30 days covers one gap in each window');
setStreakFreezes(9); ok(streakFreezes() === 3, 'the setting is clamped to 0-3'); setStreakFreezes(0);

console.log('-- light devices');
ok(lightDevice({connection: {saveData: true}}) && lightDevice({connection: {effectiveType: '2g'}}) && lightDevice({deviceMemory: 1}) && !lightDevice({connection: {effectiveType: '4g'}, deviceMemory: 8}) && !lightDevice(undefined), 'data saver, a slow connection or little memory is a light device');
const motion = await src('client/src/stage3/motion.jsx');
ok(/\(prefersReduced\(\) \|\| lightDevice\(\)\) && m\.level === 'full'/.test(motion) && /if \(!on \|\| prefersReduced\(\) \|\| lightDevice\(\)\) return;/.test(motion), 'on a light device full motion drops to subtle and the ambient canvas does not start');

console.log('-- practice rate limit');
const index = await src('server/index.js');
ok(/app\.post\(\['\/api\/platform\/pronunciation\/score','\/api\/platform\/situations\/:id\/start','\/api\/platform\/situations\/:id\/turn','\/api\/platform\/me\/sounds'\],practiceLimit\)/.test(index) && /app\.post\('\/api\/platform\/grammar',limiter\.middleware\(\{name:'grammar'/.test(index) && index.indexOf("name:'grammar'") < index.indexOf('platformRouter(customer,stage3') && index.indexOf('practiceLimit);') < index.indexOf('platformRouter(customer,stage3'), 'scoring and scene POSTs have their own per-IP limit, mounted before the routes (lists are not limited)');

console.log('-- database: preview and weekly cap');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);
await db.query(`INSERT INTO users (id, email, name, password, created_at, status) SELECT 'p' || g, 'p' || g || '@example.test', 'Nour ' || g, 'x', now() - (g || ' minutes')::interval, CASE WHEN g = 7 THEN 'suspended' ELSE 'active' END FROM generate_series(1, 7) g`);
const pv = await s3.broadcastPreview(db, {audience: 'all', withSample: true});
const pv2 = await s3.broadcastPreview(db, {audience: 'all'});
ok(pv.count === 6 && pv.sample.length === 5 && pv.sample.every(n => n === 'Nour') && pv2.sample.length === 0, 'the preview counts active learners only, and shows first names only when asked');
await db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ('a1','p1',null,'writing','writing','W','Writing','[]'::jsonb,'','{}'::jsonb,10,'2026-12-15',now()), ('a2','p2',null,'writing','writing','W','Writing','[]'::jsonb,'','{}'::jsonb,10,'2026-12-15',now())");
ok((await s3.broadcastPreview(db, {audience: 'active'})).count === 2, 'the "practised in 14 days" audience counts learners with recent activity');
const sentActive = await s3.broadcast(db, {title: 'Active only', body: 'For recent learners.', audience: 'active'});
ok(sentActive.sent === 2, 'a broadcast to that audience reaches the same two learners (the $5 parameter path)');
let threw = false; try { await s3.broadcastPreview(db, {audience: 'everyone; --'}); } catch (e) { threw = e.status === 400; }
ok(threw, 'an unknown audience is a 400');
const sent = await s3.broadcast(db, {title: 'Hello there', body: 'New scenes are live.', audience: 'all'});
ok(sent.sent === pv.count, `a broadcast reaches exactly the previewed number (${sent.sent})`);
const bcCount = Number((await db.query("SELECT count(*) AS n FROM learner_messages WHERE source = 'broadcast'")).rows[0].n);

await s3.saveRules(db, [
  {id: 'r1', name: 'One', enabled: true, cooldownDays: 1, conditions: [{field: 'sessions', op: 'eq', value: 0}], action: {type: 'message', tone: 'info', title: 'Hi {name}', body: 'One.'}},
  {id: 'r2', name: 'Two', enabled: true, cooldownDays: 1, conditions: [{field: 'sessions', op: 'eq', value: 0}], action: {type: 'message', tone: 'info', title: 'Hi {name}', body: 'Two.'}},
  {id: 'r3', name: 'Three', enabled: true, cooldownDays: 1, conditions: [{field: 'sessions', op: 'eq', value: 0}], action: {type: 'message', tone: 'info', title: 'Hi {name}', body: 'Three.'}},
]);
await s3.saveControl(db, {automation: {enabled: true, maxMessagesPerWeek: 2}}, {id: 'test'});
const dryCap = await s3.runAutomation(db, {trigger: 'manual', dryRun: true});
const would = dryCap.detail.rules.reduce((n, r) => n + (r.wouldSend || 0), 0);
await s3.runAutomation(db, {trigger: 'manual'});
const perLearner = (await db.query("SELECT user_id, count(*) AS n FROM learner_messages WHERE source LIKE 'automation:%' GROUP BY user_id")).rows.map(r => Number(r.n));
ok(perLearner.length >= 4 && perLearner.every(n => n === 2), `three matching rules, a weekly cap of 2: each learner gets 2 automatic messages (${perLearner.join(',')})`);
const bcLeft = Number((await db.query("SELECT count(*) AS n FROM learner_messages WHERE source = 'broadcast'")).rows[0].n);
ok(bcLeft === bcCount, 'broadcasts do not count towards the weekly cap');
const total = perLearner.reduce((a, b) => a + b, 0);
ok(would === total, `a dry run applies the cap too and predicts the real run (${would} vs ${total})`);
await s3.runAutomation(db, {trigger: 'manual', now: Date.now() + 2 * 86400000});
const after = (await db.query("SELECT count(*) AS n FROM learner_messages WHERE source LIKE 'automation:%'")).rows[0].n;
ok(Number(after) === total, 'a later run in the same week adds nothing once the cap is reached');

console.log('-- streak freeze follows the Control Center');
setStreakFreezes(0);
await s3.control(db);
ok(streakFreezes() === 1, 'the default setting is one freeze per 30 days, applied when the settings are read');
await s3.saveControl(db, {gamification: {streakFreezes: 0}}, {id: 'test'});
await s3.control(db);
ok(streakFreezes() === 0, 'setting 0 in the Control Center turns freezes off for the whole app');

await db.close?.();
if (failures) { console.error(`\nPack 1 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 1 tests passed.');
process.exit(0);
