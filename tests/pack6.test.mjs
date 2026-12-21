// Pack 6 (automation): OR groups in rules (upgrade 4), scheduled settings changes (upgrade 1) and the ambient canvas
// starting when the browser is idle (upgrade 19).
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {validateRule, matchRule} from '../server/stage3/automation.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const throws = (fn, status = 400) => { try { fn(); return false; } catch (e) { return e.status === status; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')

console.log('-- OR groups');
const base = {id: 'or-rule', name: 'Quiet or new', cooldownDays: 7, action: {type: 'message', title: 'Hi {name}', body: 'Come back.'}};
const r = validateRule({...base, conditions: [{field: 'daysInactive', op: 'gte', value: 7}, {field: 'sessions', op: 'eq', value: 0, group: 1}, {field: 'daysSinceSignup', op: 'gte', value: 3, group: 1}]});
ok(r.conditions[0].group === undefined && r.conditions[1].group === 1, 'group 0 is the default and is not stored; other groups are kept');
ok(matchRule(r, {daysInactive: 9, sessions: 4, daysSinceSignup: 50}), 'group A matches alone: the rule matches');
ok(matchRule(r, {daysInactive: 1, sessions: 0, daysSinceSignup: 5}), 'group B matches (both of its conditions): the rule matches');
ok(!matchRule(r, {daysInactive: 1, sessions: 0, daysSinceSignup: 1}), 'only part of group B matches, and not group A: no match');
const old = validateRule({...base, conditions: [{field: 'daysInactive', op: 'gte', value: 3}, {field: 'daysInactive', op: 'lte', value: 30}]});
ok(matchRule(old, {daysInactive: 10}) && !matchRule(old, {daysInactive: 40}), 'rules without groups still need every condition (old rules unchanged)');
ok(throws(() => validateRule({...base, conditions: [{field: 'xp', op: 'gte', value: 1, group: 4}]})) && throws(() => validateRule({...base, conditions: [{field: 'xp', op: 'gte', value: 1, group: '1'}]})) && throws(() => validateRule({...base, conditions: [{field: 'xp', op: 'gte', value: 1, group: null}]})), 'a group must be a whole number 0-3 (no text, no null)');

console.log('-- scheduled changes');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);
const audits = async ev => (await repo.audit.list(db, {event: ev, page: 1, pageSize: 50})).items;
const owner = {type: 'admin', id: 'a1', role: 'owner'};
await db.query("INSERT INTO admins (id, email, name, role, status, password, created_at) VALUES ('a1', 'a1@example.test', 'A One', 'owner', 'active', 'x', now())"); // a scheduled change is applied only while its administrator is still active with the same role (pack 25)
let e1 = null; try { await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 80}}, at: new Date(Date.now() + 10000).toISOString(), reason: 'too soon', actor: owner}); } catch (e) { e1 = e; }
let e2 = null; try { await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 99999}}, at: new Date(Date.now() + 3600000).toISOString(), reason: 'bad value', actor: owner}); } catch (e) { e2 = e; }
ok(e1?.status === 400 && e2?.status === 400, 'a time less than a minute away, or an invalid value, is refused when scheduling');
const at = Date.now() + 3600000;
const item = await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 80}}, at: new Date(at).toISOString(), by: 'owner@example.test', reason: 'weekend boost', actor: owner});
const second = await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 50}}, at: new Date(at + 3600000).toISOString(), reason: 'boost ends', actor: owner});
ok((await s3.scheduled(db)).map(x => x.id).join() === [item.id, second.id].join(), 'scheduled changes are kept in time order');
const sa = await audits('control_change_scheduled');
ok(sa.length === 2 && JSON.stringify(sa).includes('dailyGoalXp') && JSON.stringify(sa).includes('weekend boost'), 'scheduling is audited in the same step, with the change itself');
ok(await s3.applyDue(db, Date.now()) === 0 && (await s3.control(db)).engines.gamification.dailyGoalXp !== 80, 'nothing is applied before its time');

// A database error while applying: everything rolls back and the change stays scheduled.
const broken = createStage3({...repo, audit: {...repo.audit, append: async () => { throw Error('database down'); }}});
let e4 = null; try { await broken.applyDue(db, at + 1000); } catch (e) { e4 = e; }
ok(e4 && (await s3.scheduled(db)).length === 2 && (await s3.control(db)).engines.gamification.dailyGoalXp !== 80, 'a failure while applying leaves the change scheduled and the settings unchanged (tried again later)');

ok(await s3.applyDue(db, at + 1000) === 1 && (await s3.control(db)).engines.gamification.dailyGoalXp === 80, 'at its time the change becomes a new version');
const applied = (await audits('control_engines_changed')).filter(x => JSON.stringify(x).includes(item.id));
ok(applied.length === 1 && JSON.stringify(applied[0]).includes('"scheduler"'), 'the applied change is audited once, as the scheduler, naming the scheduled item');
ok(await s3.applyDue(db, at + 2000) === 0 && (await s3.scheduled(db)).length === 1, 'an applied change is removed and never applied twice');
const [c1, c2] = await Promise.all([s3.applyDue(db, at + 3600000 + 1000), s3.applyDue(db, at + 3600000 + 1000)]);
ok(c1 + c2 === 1 && (await s3.control(db)).engines.gamification.dailyGoalXp === 50, 'two applies at once apply the change once');
const third = await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: 70}}, at: new Date(Date.now() + 7200000).toISOString(), reason: 'later', actor: owner});
await s3.cancelScheduled(db, third.id, {reason: 'not needed', actor: owner});
ok((await s3.scheduled(db)).length === 0 && (await audits('control_change_unscheduled')).length === 1, 'a cancelled change is removed and the cancel is audited');
let e3 = null; try { await s3.cancelScheduled(db, 'nope', {actor: owner}); } catch (e) { e3 = e; }
ok(e3?.status === 404, 'cancelling an unknown id is a 404');
// A change that is no longer valid is removed and its failure audited, never half-applied.
await repo.meta.set(db, 'control_center_schedule', {items: [{id: 'stale', at: new Date(Date.now() - 1000).toISOString(), engines: {voice: {passScore: 1000}}, reason: 'x'}]});
const before = (await s3.control(db)).version;
await s3.applyDue(db);
ok((await s3.scheduled(db)).length === 0 && (await audits('control_scheduled_change_failed')).length === 1 && (await s3.control(db)).version === before, 'an invalid scheduled change is removed, audited as failed, and changes nothing');
const ctl = createStage3(repo);
await repo.meta.set(db, 'control_center_schedule', {items: [{id: 'via-read', at: new Date(Date.now() - 1000).toISOString(), engines: {gamification: {dailyGoalXp: 65}}, reason: 'read path'}]});
ok((await ctl.controlCached(async () => db)).engines.gamification.dailyGoalXp === 65, 'a normal settings read applies a due change (no admin route needed)');
ok(matchRule({conditions: []}, {}) === false, 'a rule without conditions matches nobody');

console.log('-- wiring');
const motion = await src('client/src/stage3/motion.jsx'), routes = await src('server/stage3/admin-routes.js'), ui = await src('client/src/AdminControl.jsx');
ok(/window\.requestIdleCallback \? window\.requestIdleCallback\(start, \{timeout: 1500\}\)/.test(motion) && /else if \(started\) frame\(\)/.test(motion), 'the ambient canvas starts when the browser is idle, and only resumes once started');
ok(/'POST \/admin\/control\/schedule': 'engines\.write'/.test(routes) && /actor: actorOf\(req\)\}\)/.test(routes), 'scheduling needs engines.write and passes the admin to the audited service step');
ok(/control\/schedule/.test(ui) && /Group \{g\}/.test(ui) && /\{\.\.\.x, field: e\.target\.value/.test(ui), 'the UI can schedule and cancel changes, set condition groups, and keeps the group when the field changes');

await db.close?.();
if (failures) { console.error(`\nPack 6 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 6 tests passed.');
process.exit(0);
