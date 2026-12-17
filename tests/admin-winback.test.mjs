// ADM-19 win-back list and draft (server/winback.js, repo.winbackCandidates). Covers: who is in the list (idle
// 60-90 days, active on 2+ days before, reminders not off, account active, deleted accounts gone), the stable 10%
// holdout, small counts hidden, the draft with a second-administrator approval, and that sending is OFF (no send route).
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {ADMIN_TABS} from '../client/src/adminTabs.js';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {learnerDay} from '../server/learning.js';
import {winbackReport, inHoldout, count, parseDraft, draftHash, SENDING_ENABLED, HOLDOUT_PERCENT} from '../server/winback.js';
import {adminRouter, DENIED_MESSAGE} from '../server/admin.js';
import {routerRoutes} from '../server/modules.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');

console.log('-- rules');
const ids = Array.from({length: 4000}, (_, i) => 'id-' + i), held = ids.filter(inHoldout).length;
ok(held > 4000 * 0.08 && held < 4000 * 0.12 && ids.every(id => inHoldout(id) === inHoldout(id)), `holdout: a stable ~${HOLDOUT_PERCENT}% by id (${held} of 4000)`);
ok(count(0).value === 0 && [1, 4].every(x => count(x).suppressed && count(x).value === null) && count(5).value === 5, 'counts of 1-4 are hidden as <5; 0 and 5+ are shown');
const badDraft = t => { try { parseDraft({text: t}); return false; } catch (e) { return e.status === 400; } };
ok(parseDraft({text: '  مرحبًا، اشتقنا لك! درسك القادم ينتظرك.  '}) === 'مرحبًا، اشتقنا لك! درسك القادم ينتظرك.' && badDraft('short') && badDraft('x'.repeat(1001)) && badDraft('<a href="x">click here please now</a>'), 'draft: 20-1000 characters of plain text (no HTML)');
ok(SENDING_ENABLED === false, 'sending is OFF');
const routes = routerRoutes(adminRouter({repo: {}, db: async () => ({}), throttle: (_q, _s, n) => n(), adminThrottle: (_q, _s, n) => n()}, {leadsFile: '/dev/null'}));
ok(routes.filter(r => /winback/.test(r)).join() === 'GET /admin/winback,PUT /admin/winback/draft,POST /admin/winback/draft/approve' && !routes.some(r => /send|dispatch|deliver|campaign/i.test(r)), 'no send route exists: only view, save draft and approve');
const src = (await readFile(new URL('../server/winback.js', import.meta.url), 'utf8')).replace(/^\s*\/\/.*$/gm, '');
ok(!/fetch\(|resend|sendMail|smtp|whatsapp|twilio/i.test(src), 'server/winback.js contacts nobody (no HTTP, email or WhatsApp call)');
const fullSrc = await readFile(new URL('../server/winback.js', import.meta.url), 'utf8'), repoSrc = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
ok(/A send must re-check EVERY rule/.test(fullSrc), 'the code says a future send must re-check every rule at send time');
ok(/COALESCE\(\(u\.preferences->>'marketing'\) = 'true', false\)/.test(repoSrc) && /AND \$\{CONTACT_OK\}/.test(repoSrc) && /FILTER \(WHERE \$\{CONTACT_OK\}\)/.test(repoSrc) && /FILTER \(WHERE NOT \$\{CONTACT_OK\}\)/.test(repoSrc), 'SQL: one CONTACT_OK condition (reminders on and an explicit marketing yes) is used by the list and by every count');
ok(/offers-and-news choice still a yes/.test(fullSrc), 'the send-time note names the offers-and-news choice');
ok(/u\.email_verified AND/.test(repoSrc) && /a\.days >= \$3/.test(repoSrc) && /FOR UPDATE/.test(repoSrc.slice(repoSrc.indexOf('export async function lockMeta'))), 'SQL: email verified required, 2 distinct days in total, the draft row is locked FOR UPDATE');

console.log('-- who is in the list');
const DAY = 86400000, now = Date.parse('2026-12-01T10:00:00Z'), ago = n => now - n * DAY;
// marketing: true (default) is an explicit yes to «العروض والأخبار»; false is a no; 'missing' leaves the key out (never a yes)
async function seed(db, people, base = now) {
  let seq = 0;
  const at = n => base - n * DAY;
  for (const p of people) {
    await db.tx(q => repo.users.create(q, {id: p.id, email: p.id + '@example.com', name: 'Learner ' + p.id, password: 'x', status: p.status || 'active', emailVerified: p.verified !== false,
      preferences: {product: true, learning: p.learning !== false, ...(p.marketing === 'missing' ? {} : {marketing: p.marketing !== false})}}));
    for (const a of p.acts) await db.query(`INSERT INTO learning_activities (id, user_id, kind, ref, title, skill, day, created_at) VALUES ($1,$2,$3,'cafe','T','Functional English',$4,$5)`, ['a' + ++seq + p.id, p.id, a.kind || 'simulation', learnerDay(at(a.d)), new Date(at(a.d)).toISOString()]);
  }
}
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const good = Array.from({length: 6}, (_, i) => ({id: 'g' + i, acts: [{d: 120}, {d: 75 - i}]}));
  await seed(db, [...good,
    {id: 'recent', acts: [{d: 120}, {d: 10}]},              // active again: not idle
    {id: 'old', acts: [{d: 200}, {d: 100}]},                // idle more than 3 months
    {id: 'oneday', acts: [{d: 70}]},                        // only one active day: not confirmed
    {id: 'sameday', acts: [{d: 70}, {d: 70}]},              // two activities on one day: not confirmed
    {id: 'legacy', acts: [{d: 120, kind: 'legacy'}, {d: 70, kind: 'legacy'}]}, // legacy imports only
    {id: 'optout', learning: false, acts: [{d: 120}, {d: 70}]},
    {id: 'nomkt', marketing: false, acts: [{d: 120}, {d: 70}]},        // reminders on, but offers and news is off
    {id: 'mktmissing', marketing: 'missing', acts: [{d: 120}, {d: 70}]}, // never chose: not a yes
    {id: 'bothoff', learning: false, marketing: false, acts: [{d: 120}, {d: 70}]},
    {id: 'susp', status: 'suspended', acts: [{d: 120}, {d: 70}]},
    {id: 'unverified', verified: false, acts: [{d: 120}, {d: 70}]}, // email not verified
    {id: 'deleted', acts: [{d: 120}, {d: 70}]}]);
  await db.tx(q => repo.users.remove(q, 'deleted'));
  const r = await winbackReport({db: async () => db, repo, now});
  ok(JSON.stringify(r.items.map(x => x.id).sort()) === JSON.stringify(good.map(g => g.id).sort()), `only the six idle 60-90 days, verified, consenting, with 2+ active days in total are listed (${r.items.map(x => x.id).join(', ')}); not recent, old, one day, same day, legacy, reminders off, offers off or missing, suspended, unverified or deleted`);
  ok(!r.items.some(x => ['nomkt', 'mktmissing', 'bothoff', 'optout'].includes(x.id)), 'a learner with reminders on but offers and news off (or never chosen) is left out');
  ok(/at least 2 different days in total \(the last active day counts as one\)/.test(r.rule) && /email verified/.test(r.rule) && /explicit yes to offers and news/.test(r.rule) && /off by default/.test(r.rule), 'the rule text says exactly what the SQL checks (2 days in total, the last one counts; email verified; reminders on; an explicit yes to offers and news)');
  ok(r.counts.eligible.value === 6 && r.counts.optedOut.suppressed && r.window.from === learnerDay(ago(90)) && r.window.to === learnerDay(ago(60)), 'counts: 6 eligible; the 4 left out by choice are hidden as <5; the window is 90 to 60 days ago');
  ok(r.items.every(x => x.lastDay && x.activities === 2 && Object.keys(x).sort().join() === 'activities,holdout,id,lastDay'), 'each row: opaque id, last active day, activity count and the holdout flag only (no name, email or phone)');
  const text = JSON.stringify(r);
  ok(!text.includes('@example.com') && !text.includes('Learner '), 'no email or name in the report');
  const nh = r.items.filter(x => inHoldout(x.id)).length;
  ok((nh > 0 && nh < 5) || (6 - nh > 0 && 6 - nh < 5) ? r.counts.holdout.suppressed && r.counts.contactable.suppressed && r.items.every(x => x.holdout === null) : true, 'a small holdout or contactable group hides both and the per-row flag');
  ok(r.sendingEnabled === false && r.draft === null, 'the report says sending is off; no draft yet');
  await db.close();
}
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  await seed(db, Array.from({length: 3}, (_, i) => ({id: 's' + i, acts: [{d: 120}, {d: 70}]})));
  const r = await winbackReport({db: async () => db, repo, now});
  ok(r.counts.eligible.suppressed && r.items.length === 0 && r.counts.holdout.suppressed && r.counts.contactable.suppressed, '3 eligible: shown as <5 and no list');
  await db.close();
}
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const many = Array.from({length: 120}, (_, i) => ({id: 'm' + i, acts: [{d: 130}, {d: 61 + (i % 29)}]}));
  await seed(db, many);
  const r = await winbackReport({db: async () => db, repo, now}), nh = many.filter(m => inHoldout(m.id)).length;
  ok(nh >= 5 && 120 - nh >= 5 && r.counts.holdout.value === nh && r.counts.contactable.value === 120 - nh && r.items.filter(x => x.holdout).length === nh, `120 eligible: holdout ${nh} and contactable ${120 - nh} are shown (SQL count = the JS hash), and the rows carry the same flag`);
  await db.close();
}
{
  // more candidates than the list shows: every count still comes from SQL COUNT over all of them
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const many = Array.from({length: 530}, (_, i) => ({id: 'b' + String(i).padStart(4, '0'), acts: [{d: 130}, {d: 61 + (i % 29)}]}));
  await seed(db, many);
  const r = await winbackReport({db: async () => db, repo, now}), nh = many.filter(m => inHoldout(m.id)).length;
  ok(r.counts.eligible.value === 530 && r.items.length === 500 && r.listTruncated === true && r.counts.holdout.value === nh && r.counts.contactable.value === 530 - nh, `530 candidates: counts say 530 (holdout ${nh}), the list shows the first 500 and says it is cut`);
  await db.close();
}

{
  // offers-and-news consent: counts and list come from one condition, so they always agree
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const yes = Array.from({length: 100}, (_, i) => ({id: 'y' + String(i).padStart(2, '0'), acts: [{d: 130}, {d: 61 + (i % 29)}]}));
  const noMkt = Array.from({length: 7}, (_, i) => ({id: 'n' + i, marketing: false, acts: [{d: 130}, {d: 70}]}));
  const noKey = Array.from({length: 5}, (_, i) => ({id: 'k' + i, marketing: 'missing', acts: [{d: 130}, {d: 70}]}));
  const noRem = Array.from({length: 6}, (_, i) => ({id: 'r' + i, learning: false, acts: [{d: 130}, {d: 70}]}));
  await seed(db, [...yes, ...noMkt, ...noKey, ...noRem]);
  const r = await winbackReport({db: async () => db, repo, now}), nh = yes.filter(m => inHoldout(m.id)).length;
  ok(r.counts.eligible.value === 100 && r.items.length === 100 && r.items.every(x => x.id.startsWith('y')), 'learners with reminders on and offers off (7), offers never chosen (5) or reminders off (6) are left out of the 100');
  ok(r.counts.optedOut.value === 18 && r.counts.optedOut.suppressed === false, 'the left-out count is 18 (7 + 5 + 6), from SQL');
  ok(nh >= 5 && r.counts.holdout.value === nh && r.counts.contactable.value === 100 - nh && r.counts.holdout.value + r.counts.contactable.value === r.counts.eligible.value && r.items.length === r.counts.eligible.value, `counts match the list: eligible 100 = holdout ${nh} + contactable ${100 - nh} = rows listed`);
  await db.close();
}

console.log('-- draft and approval (live server)');
const dir = await mkdtemp(join(tmpdir(), 'usam-winback-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'wb' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), PGLITE_DATA_DIR: join(dir, 'pglite')};
for (const k of PROVIDER_SECRETS) delete env[k];
{
  // six consenting candidates (and two that said no) in the server's own database, dated from the real clock
  const sdb = await createDb({databaseUrl: '', dataDir: join(dir, 'pglite')});
  await seed(sdb, [...Array.from({length: 6}, (_, i) => ({id: 'live' + i, acts: [{d: 120}, {d: 75 - i}]})), {id: 'livenomkt', marketing: false, acts: [{d: 120}, {d: 70}]}, {id: 'liveoff', learning: false, acts: [{d: 120}, {d: 70}]}], Date.now());
  await sdb.close();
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
  for (const role of ['admin', 'viewer']) {
    await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role}-${RUN}@example.com`, name: role + ' person', role, password: PW, reason: 'winback test account'}});
    s[role] = await login(`${role}-${RUN}@example.com`);
  }
  const view = await call('/admin/winback', {cookie: s.viewer});
  ok(view.status === 200 && view.data.sendingEnabled === false && view.data.counts.eligible.value === 6 && view.data.items.length === 6 && !view.data.items.some(x => x.id === 'livenomkt' || x.id === 'liveoff'), 'viewer (users.read) sees the list of the 6 consenting learners; sending is off');
  // every read of the list is audited: who, role, eligible count, list length, cut flag, and no learner id
  const auditRows = async () => (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'winback_list_viewed');
  const a1 = await auditRows();
  await call('/admin/winback', {cookie: s.admin});
  const a2 = await auditRows();
  const first = a1.find(e => e.actor?.role === 'viewer'), second = a2.find(e => e.actor?.role === 'admin');
  ok(a1.length === 1 && a2.length === 2 && first.actor.id && first.meta.eligible === 6 && first.meta.eligibleHidden === false && first.meta.listLength === 6 && first.meta.truncated === false && second?.actor.id !== first.actor.id, 'each GET writes one audit row: admin id, role, eligible 6, list length 6, not cut (the second read by another admin is a second row)');
  ok(!/live\d|livenomkt|liveoff|Learner /.test(JSON.stringify(a2)) && !/@example\.com/.test(JSON.stringify(a2.map(e => ({actor: e.actor, target: e.target, meta: e.meta})))) && Object.keys(first.meta).sort().join() === 'eligible,eligibleHidden,listLength,truncated', 'the audit rows hold no learner id, name or email (meta is only the four counts and flags)');
  ok((await call('/admin/winback', {cookie: owner})).status === 200 && (await auditRows()).length === 3, 'the owner read is the third row');
  const DRAFT = 'اشتقنا لك في USAM Language! مواقفك المحفوظة تنتظرك، ارجع لدرس قصير Day.';
  ok((await call('/admin/winback/draft', {method: 'PUT', cookie: s.viewer, body: {text: DRAFT, reason: 'viewer try'}})).data.error === DENIED_MESSAGE, 'viewer cannot edit the draft (users.write)');
  const noReason = await call('/admin/winback/draft', {method: 'PUT', cookie: owner, body: {text: DRAFT}});
  ok(noReason.status === 400 && noReason.data.needReason === true, 'saving without a reason -> 400');
  const saved = await call('/admin/winback/draft', {method: 'PUT', cookie: owner, body: {text: DRAFT, reason: 'first draft'}});
  ok(saved.status === 200 && saved.data.draft.version === 1 && saved.data.draft.approved === false, 'owner saves the draft (version 1, not approved)');
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  const H1 = draftHash(DRAFT), read1 = (await call('/admin/winback', {cookie: s.viewer})).data.draft;
  ok(read1.hash === H1 && read1.version === 1, 'the report gives the draft version and the hash of its text');
  const self = await call('/admin/winback/draft/approve', {method: 'POST', cookie: owner, body: {version: 1, hash: H1, reason: 'approve my own'}});
  ok(self.status === 403 && /second administrator/.test(self.data.error), 'the editor cannot approve their own draft');
  const noStep = await call('/admin/winback/draft/approve', {method: 'POST', cookie: s.admin, body: {version: 1, hash: H1, reason: 'looks good'}});
  ok(noStep.status === 403 && noStep.data.stepUp === true, 'approving needs a recent password re-entry');
  await call('/admin/auth/step-up', {method: 'POST', cookie: s.admin, body: {password: PW}});
  ok((await call('/admin/winback/draft/approve', {method: 'POST', cookie: s.admin, body: {version: 7, hash: H1, reason: 'looks good'}})).status === 409, 'approving a version that is not the current one -> 409');
  ok((await call('/admin/winback/draft/approve', {method: 'POST', cookie: s.admin, body: {version: 1, hash: draftHash('another text entirely, not the one read'), reason: 'looks good'}})).status === 409 && (await call('/admin/winback/draft/approve', {method: 'POST', cookie: s.admin, body: {version: 1, reason: 'looks good'}})).status === 409, 'the right version with a wrong or missing hash -> 409 (the hash is compared under the lock)');
  const approved = await call('/admin/winback/draft/approve', {method: 'POST', cookie: s.admin, body: {version: 1, hash: H1, reason: 'looks good'}});
  ok(approved.status === 200 && approved.data.draft.approved === true && approved.data.draft.approvedByName === 'admin person' && approved.data.sendingEnabled === false, 'a second administrator approves it; sending is still off');
  const edited = await call('/admin/winback/draft', {method: 'PUT', cookie: owner, body: {text: DRAFT + ' نراك قريبًا.', reason: 'small change'}});
  const after = (await call('/admin/winback', {cookie: s.viewer})).data.draft;
  ok(edited.data.draft.version === 2 && after.approved === false && after.approvedBy === null && after.text.endsWith('نراك قريبًا.'), 'editing again clears the approval (version 2 needs a new approval)');
  // two saves at the same moment: the row lock gives them versions 3 and 4, never two 3s
  const both = await Promise.all(['ثالثة', 'رابعة'].map(w => call('/admin/winback/draft', {method: 'PUT', cookie: owner, body: {text: `${DRAFT} نسخة ${w}.`, reason: 'parallel save'}})));
  ok(both.every(b => b.status === 200) && both.map(b => b.data.draft.version).sort().join() === '3,4' && (await call('/admin/winback', {cookie: s.viewer})).data.draft.version === 4, 'two saves at once get versions 3 and 4 (the draft row is locked)');
  const aud = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items;
  ok(aud.filter(e => e.event === 'winback_draft_saved').length === 4 && aud.some(e => e.event === 'winback_draft_approved' && e.meta.version === 1 && e.meta.reason === 'looks good') && aud.find(e => e.event === 'winback_draft_saved' && e.meta.version === 2)?.meta.approvalCleared === true, 'saves and the approval are audited (with the version; the second save records that approval was cleared)');
  ok(!JSON.stringify(aud.filter(e => /winback/.test(e.event))).includes('اشتقنا'), 'the audit log stores a hash and length of the draft, not its text');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- screen');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8'), wb = await readFile(new URL('../client/src/AdminWinback.jsx', import.meta.url), 'utf8');
ok(ADMIN_TABS.some(t => t.id === 'winback' && t.label === 'Win-back' && t.perm === 'users.read') && /current === 'winback' \? <WinbackScreen/.test(jsx), 'the console has a win-back section (users.read)');
ok(/Sending is off/.test(wb) && !/Send now|winback\/send/.test(wb) && /<ErrorState message=\{err\} onRetry=\{load\}\/>/.test(wb) && /'<5'/.test(wb), 'the screen says sending is off, has no send button, shows an error on failure and "<5" for small counts');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## Win-back list and draft \(ADM-19\)/.test(doc), 'docs/ADMIN_OPERATIONS.md documents it');
ok(/2 different days in total \(the last active day counts as one/.test(doc) && /at least two different days in total \(the last-activity day counts\)/.test(wb) && /email verified/.test(doc) && /a verified email/.test(wb), 'one meaning everywhere: the docs and the screen say 2 days in total (the last counts) and email verified');
ok(/A future send PR must re-check every rule at send time/.test(doc) && /offers-and-news choice still a yes/.test(doc), 'the docs say a future send must re-check every rule at send time, including the offers-and-news choice');
ok(/explicit\s+yes to the account choice «العروض والأخبار»/.test(doc) && /`winback_list_viewed` row per `GET \/api\/admin\/winback`/.test(doc), 'the docs say who is in (an explicit yes to offers and news) and that each read of the list is audited');
ok(/explicit consent to «offers and news» \(off by default\)/.test(wb) && /Excluded: reminders off or no consent to offers and news/.test(wb), 'the screen text says reminders on and an explicit yes to offers and news, and what "left out" means');
ok((jsx.match(/^export \{adminApi, useAction, Table, Notice, Badge, fmtDate\};$/gm) || []).length === 1, 'Admin.jsx has exactly one shared export line (the same text as the inbox branch, so a merge keeps one)');

if (failures) { console.error(`\nWin-back tests FAILED (${failures}).`); process.exit(1); }
console.log('\nWin-back tests passed.');
process.exit(0);
