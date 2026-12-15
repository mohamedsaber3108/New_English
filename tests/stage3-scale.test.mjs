// Stage 3 follow-ups from the review: automation reaches every learner (keyset pages, no 20,000 cap), a broadcast reaches
// every matching learner (batches, no 50,000 cap), old inbox messages are pruned, and engine/rule/situation saves write
// their audit row in the same transaction (a failed audit write leaves nothing changed).
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);
const N = 5203; // more than one broadcast batch (5,000) and several learner pages
await db.query(`INSERT INTO users (id, email, name, password, created_at)
  SELECT 'u' || lpad(g::text, 6, '0'), 'u' || g || '@example.test', 'Learner ' || g, 'x', now() - (g || ' minutes')::interval FROM generate_series(1, ${N}) g`);

console.log('-- automation pages through every learner');
let pages = 0, seen = 0;
for await (const p of s3.learnerPages(db, {pageSize: 1000})) { pages++; seen += p.length; }
ok(seen === N && pages === 6, `learnerPages visits all ${N} learners in ${pages} pages`);
const rules = [{id: 'all-new', name: 'Everyone', enabled: true, cooldownDays: 3650, conditions: [{field: 'sessions', op: 'eq', value: 0}], action: {type: 'message', tone: 'info', title: 'Hi {name}', body: 'Start your first scene today.'}}];
await s3.saveRules(db, rules);
const dry = await s3.runAutomation(db, {trigger: 'manual', dryRun: true, pageSize: 1000});
ok(dry.learners === N && dry.matched === N && dry.acted === 0, `a dry run counts every learner (${dry.learners}) and acts on none`);

console.log('-- broadcast has no fixed cap');
const bc = await s3.broadcast(db, {title: 'Hello everyone', body: 'New scenes are live.', audience: 'all'});
const count = Number((await db.query("SELECT count(*) AS n FROM learner_messages WHERE source = 'broadcast'")).rows[0].n);
ok(bc.sent === N && count === N, `one broadcast reaches all ${N} learners across batches (${bc.sent})`);

const again = await s3.broadcast(db, {title: 'Hello everyone', body: 'New scenes are live.', audience: 'all'});
const count2 = Number((await db.query("SELECT count(*) AS n FROM learner_messages WHERE source = 'broadcast'")).rows[0].n);
ok(again.sent === 0 && again.reached === N && count2 === N && again.id === bc.id, 'the same broadcast sent again (a retry or a double click) reaches nobody twice');
await db.query("DELETE FROM learner_messages WHERE source = 'broadcast' AND user_id > 'u002500'");
const resumed = await s3.broadcast(db, {title: 'Hello everyone', body: 'New scenes are live.', audience: 'all'});
ok(resumed.sent === N - 2500 && Number((await db.query("SELECT count(*) AS n FROM learner_messages WHERE source = 'broadcast'")).rows[0].n) === N, 'a broadcast stopped part-way finishes on retry without doubles');

console.log('-- retention keeps the automation reach record');
await db.query("INSERT INTO learner_messages (id, user_id, source, period_key, title, body, created_at, read_at) VALUES ('m-auto-old', 'u000010', 'automation:all-new', 'all-new:0', 't', 'b', now() - interval '400 days', now())");
await s3.pruneMessages(db, {days: 90, keepKeyedDays: 3650});
ok((await db.query("SELECT 1 FROM learner_messages WHERE id = 'm-auto-old'")).rows.length === 1, 'an automation message is kept while the rule cooldown lasts, so the rule does not message the learner again');
await db.query("DELETE FROM learner_messages WHERE id = 'm-auto-old'");

console.log('-- retention');
await db.query("UPDATE learner_messages SET created_at = now() - interval '100 days', read_at = now() WHERE user_id IN ('u000001', 'u000002')");
await db.query("UPDATE learner_messages SET created_at = now() - interval '100 days' WHERE user_id = 'u000003'");
await db.query("UPDATE learner_messages SET created_at = now() - interval '200 days' WHERE user_id = 'u000004'");
const pruned = await s3.pruneMessages(db, {days: 90});
const left = new Set((await db.query("SELECT user_id FROM learner_messages WHERE user_id IN ('u000001','u000002','u000003','u000004')")).rows.map(r => r.user_id));
ok(pruned === 3 && !left.has('u000001') && !left.has('u000002') && left.has('u000003') && !left.has('u000004'), 'read messages older than 90 days and any message older than 180 days are deleted; a recent unread one stays');

console.log('-- audit in the same transaction');
const before = (await s3.control(db)).version;
let threw = false;
try { await s3.saveControl(db, {motion: {level: 'subtle'}}, {id: 'a1'}, async () => { throw Error('audit write failed'); }); } catch { threw = true; }
ok(threw && (await s3.control(db)).version === before, 'when the audit write fails, the engine change is rolled back');
threw = false;
try { await s3.saveRules(db, [], async () => { throw Error('audit write failed'); }); } catch { threw = true; }
ok(threw && (await s3.rules(db)).length === 1, 'when the audit write fails, the rule change is rolled back');
let audited = null;
const r = await s3.saveControl(db, {motion: {level: 'subtle'}}, {id: 'a1'}, async (q, x) => { audited = x.config.version; });
ok(r.config.version === before + 1 && audited === r.config.version, 'a successful save runs its audit step inside the transaction with the new version');

await db.close?.();
if (failures) { console.error(`\nStage 3 scale tests FAILED (${failures}).`); process.exit(1); }
console.log('\nStage 3 scale tests passed.');
