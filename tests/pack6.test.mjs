// Pack 6 (automation): OR groups in rules (upgrade 4), scheduled settings changes (upgrade 1) and the ambient canvas
// starting when the browser is idle (upgrade 19).
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {validateRule, matchRule} from '../server/stage3/automation.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const throws = (fn, status = 400) => { try { fn(); return false; } catch (e) { return e.status === status; } };
const src = p => readFile(new URL('../' + p, import.meta.url), 'utf8');

console.log('-- OR groups');
const base = {id: 'or-rule', name: 'Quiet or new', cooldownDays: 7, action: {type: 'message', title: 'Hi {name}', body: 'Come back.'}};
const r = validateRule({...base, conditions: [{field: 'daysInactive', op: 'gte', value: 7}, {field: 'sessions', op: 'eq', value: 0, group: 1}, {field: 'daysSinceSignup', op: 'gte', value: 3, group: 1}]});
ok(r.conditions[0].group === undefined && r.conditions[1].group === 1, 'group 0 is the default and is not stored; other groups are kept');
ok(matchRule(r, {daysInactive: 9, sessions: 4, daysSinceSignup: 50}), 'group A matches alone: the rule matches');
ok(matchRule(r, {daysInactive: 1, sessions: 0, daysSinceSignup: 5}), 'group B matches (both of its conditions): the rule matches');
ok(!matchRule(r, {daysInactive: 1, sessions: 0, daysSinceSignup: 1}), 'only part of group B matches, and not group A: no match');
const old = validateRule({...base, conditions: [{field: 'daysInactive', op: 'gte', value: 3}, {field: 'daysInactive', op: 'lte', value: 30}]});
ok(matchRule(old, {daysInactive: 10}) && !matchRule(old, {daysInactive: 40}), 'rules without groups still need every condition (old rules unchanged)');
ok(throws(() => validateRule({...base, conditions: [{field: 'xp', op: 'gte', value: 1, group: 4}]})) && throws(() => validateRule({...base, conditions: [{field: 'xp', op: 'gte', value: 1, group: 'x'}]})), 'a group outside 0-3 is a 400');

console.log('-- scheduled changes');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);
const applied = [];
s3.setScheduleHooks({applied: async (q, item, res) => { applied.push({item: item.id, version: res.config.version}); }});
let e1 = null; try { await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 80}}, at: new Date(Date.now() + 10000).toISOString(), reason: 'too soon'}); } catch (e) { e1 = e; }
let e2 = null; try { await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 99999}}, at: new Date(Date.now() + 3600000).toISOString(), reason: 'bad value'}); } catch (e) { e2 = e; }
ok(e1?.status === 400 && e2?.status === 400, 'a time less than a minute away, or an invalid value, is refused when scheduling');
const at = Date.now() + 3600000;
const item = await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 80}}, at: new Date(at).toISOString(), by: 'owner@example.test', reason: 'weekend boost'});
const second = await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 50}}, at: new Date(at + 3600000).toISOString(), reason: 'boost ends'});
ok((await s3.scheduled(db)).map(x => x.id).join() === [item.id, second.id].join(), 'scheduled changes are kept in time order');
ok(await s3.applyDue(db, Date.now()) === 0 && (await s3.control(db)).engines.gamification.dailyGoalXp !== 80, 'nothing is applied before its time');
ok(await s3.applyDue(db, at + 1000) === 1 && (await s3.control(db)).engines.gamification.dailyGoalXp === 80 && applied.length === 1 && applied[0].version === (await s3.control(db)).version, 'at its time the change becomes a new version, and the audit hook runs with it');
ok(await s3.applyDue(db, at + 2000) === 0 && (await s3.scheduled(db)).length === 1, 'an applied change is removed and never applied twice');
await s3.cancelScheduled(db, second.id);
ok((await s3.scheduled(db)).length === 0 && await s3.applyDue(db, at + 7200000) === 0 && (await s3.control(db)).engines.gamification.dailyGoalXp === 80, 'a cancelled change never applies');
let e3 = null; try { await s3.cancelScheduled(db, 'nope'); } catch (e) { e3 = e; }
ok(e3?.status === 404, 'cancelling an unknown id is a 404');
// A change that became invalid (here: a value out of range injected directly) is skipped and reported, not half-applied.
const errors = [];
s3.setScheduleHooks({applied: async () => {}, error: e => errors.push(e)});
await repo.meta.set(db, 'control_center_schedule', {items: [{id: 'broken', at: new Date(Date.now() - 1000).toISOString(), engines: {voice: {passScore: 1000}}, reason: 'x'}]});
await s3.applyDue(db);
ok(errors.length === 1 && errors[0].scheduled === 'broken' && (await s3.scheduled(db)).length === 0, 'an invalid scheduled change is reported to the error hook and removed');

console.log('-- wiring');
const motion = await src('client/src/stage3/motion.jsx'), routes = await src('server/stage3/admin-routes.js'), ui = await src('client/src/AdminControl.jsx');
ok(/window\.requestIdleCallback \? window\.requestIdleCallback\(start, \{timeout: 1500\}\)/.test(motion) && /else if \(started\) frame\(\)/.test(motion), 'the ambient canvas starts when the browser is idle, and only resumes once started');
ok(/'POST \/admin\/control\/schedule': 'engines\.write'/.test(routes) && /event: 'control_change_scheduled'/.test(routes) && /actor: \{type: 'schedule'/.test(routes), 'scheduling needs engines.write and is audited, and the applied change is audited as the schedule');
ok(/control\/schedule/.test(ui) && /Group \{g\}/.test(ui) && /join\(' OR '\)/.test(ui), 'the UI can schedule and cancel changes and set condition groups');

await db.close?.();
if (failures) { console.error(`\nPack 6 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 6 tests passed.');
process.exit(0);
