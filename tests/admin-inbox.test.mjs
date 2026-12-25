// ADM-16 console inbox and alert rules (server/alerts.js, migration 009). Covers: rules say what, when, impact and
// link; no personal data in titles; raise / refresh / resolve / re-raise; acknowledge and snooze need a reason, are
// audited, and are limited to roles that may open the linked section; in-app only (nothing is sent outside).
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {ADMIN_TABS} from '../client/src/adminTabs.js';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {ALERT_RULES, RULE_IDS, SNOOZE_HOURS, canSeeRule, evaluateRules} from '../server/alerts.js';
import {ADMIN_MODULES} from '../server/modules.js';
import {can, DENIED_MESSAGE} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');

console.log('-- rules');
ok(RULE_IDS.join() === 'backup,config,ai_off,approvals,orders_waiting,tickets_waiting,fx_jump,egp_review', `the rules: ${RULE_IDS.join(', ')}`);
ok(ALERT_RULES.every(r => r.title && r.what && r.when && r.impact && ['high', 'medium', 'low'].includes(r.severity) && ADMIN_MODULES.some(m => m.id === r.link)), 'every rule has what, when, impact, a severity and a link to a console section');
ok(ALERT_RULES.every(r => [].concat(r.perm).every(p => [].concat(ADMIN_MODULES.find(m => m.id === r.link).perm).includes(p))), 'a rule is shown to the roles that may open its linked section');
ok(ALERT_RULES.every(r => !/[@{}$]|\d{5,}/.test(r.title)), 'titles are fixed text: no placeholder, email or long number');
const ACT = {backup: 'admins.write', config: 'admins.write', ai_off: 'ai.write', approvals: 'orders.write,admins.write', orders_waiting: 'orders.write', tickets_waiting: 'support.write', fx_jump: 'prices.write', egp_review: 'prices.write'};
ok(ALERT_RULES.every(r => [].concat(r.actPerm).join() === ACT[r.id]), 'acting needs the write permission of each rule (admins.write, ai.write, orders.write, support.write; approvals as its screen)');
const adminSrc = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/pg_advisory_xact_lock\(\$1\)', \[INBOX_LOCK\]/.test(adminSrc) && /\.tx\(async q => \{\s*await q\.query\("SET LOCAL lock_timeout = '5s'"\);\s*await q\.query\('SELECT pg_advisory_xact_lock/.test(adminSrc), 'rule evaluation runs in one transaction behind an advisory lock, with a lock timeout');
ok(/const backup = await readBackupStatus\(\), findings = configFindings\(\);\s*const \{counts, rows\} = await \(await db\(\)\)\.tx/.test(adminSrc), 'the backup file and config findings are read before the locked transaction');
const alertsSrc = await readFile(new URL('../server/alerts.js', import.meta.url), 'utf8');
ok(/export const APPROVAL_PERM = /.test(adminSrc) && !/APPROVAL_KIND_PERM/.test(adminSrc + alertsSrc), 'one approval-kind map (APPROVAL_PERM, exported from admin.js), no copy');
ok(/«بانتظار تواصل الفريق»/.test(alertsSrc) && !/Awaiting payment confirmation/.test(alertsSrc), 'waiting orders use the learner-screen wording «بانتظار تواصل الفريق»');
ok(canSeeRule(ALERT_RULES.find(r => r.id === 'tickets_waiting'), p => can('support', p)) && !canSeeRule(ALERT_RULES.find(r => r.id === 'tickets_waiting'), p => can('finance', p)) && canSeeRule(ALERT_RULES.find(r => r.id === 'approvals'), p => can('finance', p)) && !canSeeRule(ALERT_RULES.find(r => r.id === 'approvals'), p => can('viewer', p)), 'who sees what: support sees tickets, finance does not; finance sees approvals, viewer does not');
const alerts = await readFile(new URL('../server/alerts.js', import.meta.url), 'utf8'), inbox = await readFile(new URL('../client/src/AdminInbox.jsx', import.meta.url), 'utf8');
ok(!/fetch\(|resend|sendMail|whatsapp|twilio|smtp/i.test(alerts.replace(/^\/\/.*$/gm, '')) && !/whatsapp|mailto:/i.test(inbox.replace(/^\/\/.*$/gm, '')), 'in-app only: the rules and the screen send nothing outside (no email, WhatsApp or HTTP call)');

console.log('-- evaluation');
{
  const fakeRepo = {alertCounts: async () => ({approvalsByKind: {refund: 1, admin_update: 1}, ordersWaiting: 0, ticketsWaiting: 3})};
  const now = Date.parse('2026-12-01T10:00:00Z'), fresh = {configured: true, lastBackup: {at: '2026-12-01T03:00:00Z', result: 'ok'}, lastAttempt: {at: '2026-12-01T03:00:00Z', result: 'ok'}};
  const ev = (b, extra = {}) => evaluateRules({q: {}, repo: fakeRepo, readBackupStatus: async () => b, configFindings: () => [], aiSwitch: null, now, ...extra});
  const good = await ev(fresh);
  ok(good.backup === 0 && good.config === 0 && good.ai_off === 0 && good.approvals === 2 && good.orders_waiting === 0 && good.tickets_waiting === 3, 'counts come from the database; a fresh backup, no warnings and live AI raise nothing');
  ok((await ev({configured: false})).backup === 1 && (await ev({...fresh, lastAttempt: {at: '2026-12-01T04:00:00Z', result: 'failed'}})).backup === 1 && (await ev({...fresh, lastBackup: {at: '2026-11-30T06:00:00Z', result: 'ok'}})).backup === 1, 'backup fires when there is no report, the last attempt failed, or the last backup is older than 26 hours');
  ok((await ev(fresh, {configFindings: () => [{key: 'A'}, {key: 'B'}], aiSwitch: {state: async () => ({off: true})}})).config === 2 && (await ev(fresh, {aiSwitch: {state: async () => ({off: true})}})).ai_off === 1, 'config counts the warnings; ai_off fires when the switch is off');
}

console.log('-- migration 009 and state');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  ok(db.applied.includes('009_admin_notifications.sql'), 'migration 009 is applied');
  const t = h => new Date(Date.parse('2026-12-01T00:00:00Z') + h * 3600000).toISOString();
  await repo.notifications.raise(db, {id: 'n1', rule: 'backup', severity: 'high', count: 1, at: t(0)});
  await repo.notifications.raise(db, {id: 'n2', rule: 'backup', severity: 'high', count: 1, at: t(1)});
  let n = (await repo.notifications.list(db, {rules: ['backup']}));
  ok(n.length === 1 && n[0].id === 'n1' && n[0].firstSeenAt === t(0) && n[0].lastSeenAt === t(1), 'a rule raises one notification; raising again refreshes it (one row per rule)');
  await repo.notifications.ack(db, 'n1', {by: 'a1', reason: 'looking at it', at: t(2)});
  await repo.notifications.raise(db, {id: 'n3', rule: 'backup', severity: 'high', count: 1, at: t(3)});
  ok((await repo.notifications.byId(db, 'n1')).ackedAt === t(2), 'an acknowledgement stays while the condition holds');
  await repo.notifications.resolve(db, 'backup', t(4));
  ok((await repo.notifications.byId(db, 'n1')).resolvedAt === t(4), 'it resolves when the condition clears');
  await repo.notifications.raise(db, {id: 'n4', rule: 'backup', severity: 'high', count: 1, at: t(5)});
  n = await repo.notifications.byId(db, 'n1');
  ok(n.resolvedAt === null && n.ackedAt === null && n.ackReason === null && n.firstSeenAt === t(5), 'coming back is a new occurrence: open again, the old acknowledgement no longer applies');
  await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/009_admin_notifications.down.sql', import.meta.url), 'utf8')));
  ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'admin_notifications'")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '009_admin_notifications.sql'")).rows.length === 0, 'the down file removes the table and the migration record');
  await db.close();
}

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-inbox-'));
const DATA = join(dir, 'pglite'), port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'ib' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', PGLITE_DATA_DIR: DATA, CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), BACKUP_STATUS_FILE: join(dir, 'none.json'), OPENAI_API_KEY: rnd()};
for (const k of PROVIDER_SECRETS.filter(k => k !== 'OPENAI_API_KEY')) delete env[k];
const LEARNER = {name: 'Private Learner Name', email: `private-${RUN}@example.com`, ref: 'USL-PRIVATE-REF', subject: 'my private ticket subject'};
{
  // seed an order and a ticket waiting 3 days (before the server starts, in its own database)
  const db = await createDb({databaseUrl: '', dataDir: DATA});
  const old = new Date(Date.now() - 3 * 86400000).toISOString();
  await db.tx(q => repo.users.create(q, {id: 'lu1', email: LEARNER.email, name: LEARNER.name, password: 'x'}));
  await repo.orders.create(db, {reference: LEARNER.ref, userId: 'lu1', language: 'English', plan: 'plus', term: 'monthly', amount: 450, status: 'pending_contact', createdAt: old});
  await repo.tickets.create(db, {reference: 'T-PRIVATE', userId: 'lu1', category: 'payment', subject: LEARNER.subject, message: 'please help me', status: 'open', createdAt: old, updatedAt: old});
  // one pending approval of each kind: a refund (orders.write decides) and an admin change (admins.write decides)
  await repo.approvals.create(db, {id: 'ap-refund', kind: 'refund', target: LEARNER.ref, payload: {}, reason: 'refund test', requestedBy: 'someone', requestedAt: Date.now()});
  await repo.approvals.create(db, {id: 'ap-admin', kind: 'admin_update', target: 'some-admin', payload: {role: 'viewer'}, reason: 'role test', requestedBy: 'someone', requestedAt: Date.now()});
  await db.close();
}
let child;
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
try {
  const ownerEmail = `owner-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const login = async email => (await call('/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
  const owner = await login(ownerEmail), s = {};
  for (const role of ['support', 'finance', 'viewer']) {
    await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role}-${RUN}@example.com`, name: role + ' person', role, password: PW, reason: 'inbox test account'}});
    s[role] = await login(`${role}-${RUN}@example.com`);
  }
  const inboxOf = async cookie => (await call('/admin/notifications', {cookie})).data;
  const ob = await inboxOf(owner), item = (d, rule) => d.items?.find(n => n.rule === rule);
  ok(item(ob, 'backup')?.state === 'open' && item(ob, 'orders_waiting')?.count === 1 && item(ob, 'tickets_waiting')?.count === 1, 'owner: backup (no report), 1 waiting order and 1 old ticket are raised');
  ok(item(ob, 'approvals')?.count === 2, `owner (decides both kinds): approvals counts 2 (got ${item(ob, 'approvals')?.count})`);
  ok(ob.items.every(n => n.title && n.impact && n.link && n.firstSeenAt) && ob.rules.length === ALERT_RULES.length && ob.rules.every(r => r.what && r.when), 'each notification has what, since when, impact and a link; the rule view lists every rule for the owner');
  const text = JSON.stringify(ob);
  ok(![LEARNER.name, LEARNER.email, LEARNER.ref, LEARNER.subject, 'T-PRIVATE', 'please help me'].some(x => text.includes(x)), 'no personal data in the inbox (no learner name, email, order reference or ticket text)');
  const fin = await inboxOf(s.finance), sup = await inboxOf(s.support);
  ok(!item(fin, 'tickets_waiting') && !!item(fin, 'orders_waiting') && !!item(sup, 'tickets_waiting') && !fin.rules.some(r => r.id === 'tickets_waiting') && !sup.rules.some(r => r.id === 'approvals'), 'each role sees only the rules of sections it may open (finance: no tickets; support: no approvals)');
  ok(item(fin, 'approvals')?.count === 1 && !item(sup, 'approvals'), 'approvals follow the kinds a role can decide: finance (refunds only) counts 1, support sees none');
  // once both requests are decided the alert resolves; the stored global count (2) is never shown to finance
  for (const id of ['ap-refund', 'ap-admin']) await call(`/admin/approvals/${id}/reject`, {method: 'POST', cookie: owner, body: {reason: 'inbox test decision'}});
  const finResolved = item(await inboxOf(s.finance), 'approvals'), ownResolved = item(await inboxOf(owner), 'approvals');
  ok(finResolved?.state === 'resolved' && finResolved.count === null && ownResolved?.count === null, `a resolved approvals alert sends count null to every role (finance: ${finResolved?.count}, owner: ${ownResolved?.count}), never the global 2`);
  ok(item(sup, 'tickets_waiting').canAct === true && item(sup, 'orders_waiting')?.canAct === false && item(sup, 'backup').canAct === false && item(ob, 'backup').canAct === true, 'canAct: support may act on tickets (support.write), not on orders (no orders.write) or backup (no admins.write)');
  const supOrder = await call(`/admin/notifications/${item(sup, 'orders_waiting').id}/ack`, {method: 'POST', cookie: s.support, body: {reason: 'only reading'}});
  const supBackup = await call(`/admin/notifications/${item(sup, 'backup').id}/snooze`, {method: 'POST', cookie: s.support, body: {hours: 1, reason: 'only reading'}});
  ok(supOrder.status === 403 && supBackup.status === 403 && supOrder.data.error === DENIED_MESSAGE, 'seeing is not acting: support gets 403 on the orders and backup alerts');
  // viewer: reads everything it may open, acts on nothing
  const vw = await inboxOf(s.viewer), vwTries = [];
  for (const n of vw.items) for (const what of ['ack', 'snooze']) vwTries.push((await call(`/admin/notifications/${n.id}/${what}`, {method: 'POST', cookie: s.viewer, body: {hours: 1, reason: 'viewer try'}})).status);
  ok(vw.items.length >= 3 && vw.items.every(n => n.canAct === false) && vwTries.length === vw.items.length * 2 && vwTries.every(st => st === 403), `viewer sees ${vw.items.length} alerts and can neither acknowledge nor snooze any (${vwTries.length} tries, all 403)`);

  // several consoles open the inbox at once: one transaction each, serialized by an advisory lock
  const parallel = await Promise.all([owner, owner, s.support, s.finance, owner, s.support].map(c => call('/admin/notifications', {cookie: c})));
  const ownerAfter = await inboxOf(owner);
  ok(parallel.every(r => r.status === 200) && RULE_IDS.every(id => ownerAfter.items.filter(n => n.rule === id).length <= 1) && ownerAfter.items.find(n => n.rule === 'backup').id === item(ob, 'backup').id, 'six inboxes opened at once: all 200, still one notification per rule (same id)');

  // acknowledge and snooze: reason, audit, role
  const ticket = item(ob, 'tickets_waiting'), backup = item(ob, 'backup');
  const denied = await call(`/admin/notifications/${ticket.id}/ack`, {method: 'POST', cookie: s.finance, body: {reason: 'not my section'}});
  ok(denied.status === 403 && denied.data.error === DENIED_MESSAGE, 'finance cannot acknowledge a support notification (403)');
  ok((await call('/admin/notifications/nope/ack', {method: 'POST', cookie: owner, body: {reason: 'no such item'}})).status === 404, 'an unknown notification -> 404');
  const noReason = await call(`/admin/notifications/${ticket.id}/ack`, {method: 'POST', cookie: s.support, body: {}});
  ok(noReason.status === 400 && noReason.data.needReason === true, 'acknowledge without a reason -> 400 {needReason:true}');
  const acked = await call(`/admin/notifications/${ticket.id}/ack`, {method: 'POST', cookie: s.support, body: {reason: 'replying today'}});
  ok(acked.status === 200 && acked.data.item.state === 'acknowledged' && acked.data.item.ackReason === 'replying today', 'support acknowledges with a reason');
  ok((await call(`/admin/notifications/${backup.id}/snooze`, {method: 'POST', cookie: owner, body: {hours: 5, reason: 'backup job next run'}})).status === 400, `snooze only for ${SNOOZE_HOURS.join(', ')} hours (5 -> 400)`);
  const snoozed = await call(`/admin/notifications/${backup.id}/snooze`, {method: 'POST', cookie: owner, body: {hours: 4, reason: 'backup job next run'}});
  const until = Date.parse(snoozed.data.item?.snoozedUntil);
  ok(snoozed.status === 200 && snoozed.data.item.state === 'snoozed' && Math.abs(until - (Date.now() + 4 * 3600000)) < 60000, 'owner snoozes for 4 hours with a reason');
  ok(item(await inboxOf(owner), 'backup').state === 'snoozed' && item(await inboxOf(s.support), 'tickets_waiting').state === 'acknowledged', 'the states stay after the inbox is checked again');
  const aud = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items;
  ok(aud.some(e => e.event === 'notification_acknowledged' && e.meta.reason === 'replying today' && e.meta.rule === 'tickets_waiting') && aud.some(e => e.event === 'notification_snoozed' && e.meta.hours === 4 && e.meta.reason === 'backup job next run'), 'acknowledge and snooze are in the audit log with the reason');

  // raise, resolve and raise again with the AI switch
  const sw = off => call('/admin/ai/live', {method: 'POST', cookie: owner, body: {off, reason: off ? 'inbox test off' : 'inbox test on'}});
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  await sw(true);
  const aiOff = item(await inboxOf(owner), 'ai_off');
  ok(aiOff?.state === 'open' && aiOff.link === 'ai', 'turning live AI off raises ai_off (links to the AI section)');
  await call(`/admin/notifications/${aiOff.id}/ack`, {method: 'POST', cookie: owner, body: {reason: 'planned pause'}});
  await sw(false);
  ok(item(await inboxOf(owner), 'ai_off')?.state === 'resolved', 'turning it back on resolves it');
  await sw(true);
  const again = item(await inboxOf(owner), 'ai_off');
  ok(again?.state === 'open' && again.ackedAt === null, 'turning it off again is a new occurrence (open, not acknowledged)');
  await sw(false);
  ok((await call('/admin/notifications')).status === 401, 'no session -> 401');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- screen');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
ok(ADMIN_TABS.some(t => t.id === 'inbox' && t.label === 'Alerts inbox' && t.perm === 'dashboard.read') && /current === 'inbox' \? <InboxScreen/.test(jsx), 'the console has an inbox section (dashboard.read)');
ok(/<ErrorState message=\{err\} onRetry=\{load\}\/>/.test(inbox) && /openTab\(n\.link\)/.test(inbox) && /notifications\/\$\{n\.id\}\/\$\{what\}/.test(inbox) && /reasonHint/.test(inbox), 'the screen shows an error on failure, opens the linked section, and acknowledges or snoozes through the reason dialog');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## Inbox and alert rules \(ADM-16\)/.test(doc) && /009_admin_notifications/.test(doc), 'docs/ADMIN_OPERATIONS.md documents the inbox');

if (failures) { console.error(`\nAdmin inbox tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin inbox tests passed.');
process.exit(0);
