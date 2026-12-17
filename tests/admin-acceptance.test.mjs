// TST-3 admin acceptance set. Cases that already have a test are listed in docs/ADMIN_ACCEPTANCE.md and are not repeated here.
// This file covers the rest:
//   A. a hidden or guessed URL gives nothing (JSON 404 under /api, never a file or data);
//   B. role tamper: a cookie, header, query or body that claims a higher role changes nothing;
//   C. the last active owner cannot be demoted or disabled, even through two crossed approvals;
//   D. a failing database query answers with an error, never with zero counts (server and admin screen).
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import express from 'express';
import {freePort, stopServer} from './helpers.mjs';
import * as realRepo from '../server/db/repo.js';
import {adminRouter} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex'); // passwords and keys per run, never literals (secret scan)
const PW = rnd(), RUN = 'acc' + Date.now();
const dir = await mkdtemp(join(tmpdir(), 'usam-acc-'));
const env = {...process.env, NODE_ENV: 'test', RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '100000', API_RATE_LIMIT_PER_MIN: '100000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), LEADS_FILE: join(dir, 'none.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json')};
let child, isolatedDb = null, pgAdmin = null;
if (process.env.DATABASE_URL) {
  const {default: pg} = await import('pg');
  pgAdmin = new pg.Client({connectionString: process.env.DATABASE_URL}); await pgAdmin.connect();
  isolatedDb = 'usam_acc_' + RUN.toLowerCase().replace(/[^a-z0-9]/g, '');
  await pgAdmin.query(`CREATE DATABASE ${isolatedDb}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + isolatedDb; env.DATABASE_URL = u.toString();
}
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
const call = async (o, method, path, {cookie, body, headers = {}} = {}) => {
  const r = await fetch(o + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {}), ...headers}, body: body ? JSON.stringify(body) : undefined});
  const text = await r.text(); let data = {}; try { data = JSON.parse(text); } catch {}
  return {status: r.status, data, text, type: r.headers.get('content-type') || '', cookie: (r.headers.get('set-cookie') || '').split(';')[0]};
};

try {
  // ---------------- real server ----------------
  const ownerEmail = `owner-${RUN}@example.com`, owner2Email = `owner2-${RUN}@example.com`, viewerEmail = `viewer-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  const port = await freePort();
  child = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const login = async (email, extra = {}) => (await call(o, 'POST', '/api/admin/auth/login', {body: {email, password: PW, ...extra}})).cookie;
  const stepUp = (cookie, extra = {}) => call(o, 'POST', '/api/admin/auth/step-up', {cookie, body: {password: PW, ...extra}});
  const owner = await login(ownerEmail);
  await stepUp(owner);
  const mk = (email, role) => call(o, 'POST', '/api/admin/admins', {cookie: owner, body: {email, name: role + ' person', role, password: PW, reason: 'acceptance test account'}});
  const viewerRow = await mk(viewerEmail, 'viewer');
  ok(viewerRow.status === 201, 'viewer account created');

  // ---- A. hidden URLs ----
  const guesses = ['/api/admin', '/api/admin/', '/api/admin/export', '/api/admin/users.csv', '/api/admin/debug', '/api/admin/config', '/api/admin/env', '/api/admin/secrets', '/api/admin/sql', '/api/admin/backup', '/api/admin/admins/export', '/api/internal', '/api/debug'];
  for (const cookie of [null, owner]) {
    const rs = await Promise.all(guesses.map(p => call(o, 'GET', p, {cookie})));
    const bad = rs.map((r, i) => [guesses[i], r]).filter(([, r]) => !(r.status === 404 && /json/.test(r.type) && r.data.error === 'Not found' && Object.keys(r.data).length === 1));
    ok(bad.length === 0, `${guesses.length} guessed admin/API URLs answer only a JSON 404 ${cookie ? 'with an owner cookie' : 'without a cookie'}${bad.length ? ' - ' + bad.map(([p, r]) => `${p}:${r.status}`).join(', ') : ''}`);
  }
  ok((await call(o, 'POST', '/api/admin/export', {cookie: owner, body: {}})).status === 404, 'POST to a guessed export URL -> 404');
  // Files outside dist/ are never served. Non-API paths get the app page (or 404), never the file.
  const files = [['/.env', /AUDIT_HMAC_KEY|DATABASE_URL=/], ['/package.json', /"dependencies"/], ['/server/admin.js', /adminRouter/], ['/server/index.js', /express\(\)/], ['/scripts/create-admin.mjs', /ADMIN_PASSWORD/], ['/data/leads.jsonl', /"email"/], ['/%2e%2e/package.json', /"dependencies"/], ['/assets/..%2f..%2fpackage.json', /"dependencies"/]];
  const fileRs = await Promise.all(files.map(([p]) => call(o, 'GET', p)));
  const leaked = files.filter(([, re], i) => re.test(fileRs[i].text)).map(([p]) => p);
  ok(leaked.length === 0, `source, config and data files are not served (${files.length} paths)${leaked.length ? ' - LEAKED: ' + leaked.join(', ') : ''}`);

  // ---- B. role tamper ----
  const viewer = await login(viewerEmail, {role: 'owner', permissions: ['admins.write']});
  const vMe = await call(o, 'GET', '/api/admin/auth/me', {cookie: viewer});
  ok(vMe.data.admin?.role === 'viewer' && !vMe.data.permissions.includes('admins.write'), 'login body claiming role owner: the session is still viewer');
  const denied = r => r.status === 403;
  ok(denied(await call(o, 'GET', '/api/admin/admins', {cookie: `${viewer}; usam_admin_role=owner; role=owner; admin=owner`})), 'extra cookies claiming owner: viewer still gets 403 on admins.read');
  ok(denied(await call(o, 'GET', '/api/admin/admins', {cookie: viewer, headers: {'X-Admin-Role': 'owner', 'X-Role': 'owner', 'X-Forwarded-User': ownerEmail}})), 'headers claiming owner: still 403');
  ok(denied(await call(o, 'GET', '/api/admin/admins?role=owner&as=owner', {cookie: viewer})), 'query string claiming owner: still 403');
  await stepUp(viewer, {role: 'owner'});
  ok(denied(await call(o, 'POST', '/api/admin/admins', {cookie: viewer, body: {email: `x-${RUN}@example.com`, name: 'X', role: 'viewer', password: PW, reason: 'tamper attempt', actorRole: 'owner'}})), 'body claiming an owner actor on a write: still 403');
  ok((await call(o, 'GET', '/api/admin/auth/me', {cookie: viewer})).data.admin?.role === 'viewer', 'step-up body claiming owner leaves the session a viewer');
  const flip = c => c.slice(0, -1) + (c.endsWith('0') ? '1' : '0');
  ok((await call(o, 'GET', '/api/admin/auth/me', {cookie: flip(viewer)})).status === 401, 'a cookie with one changed character -> 401');
  ok((await call(o, 'GET', '/api/admin/auth/me', {cookie: 'usam_admin=' + 'f'.repeat(64)})).status === 401 && (await call(o, 'GET', '/api/admin/auth/me', {cookie: 'usam_admin=owner'})).status === 401, 'a made-up or plain-word cookie -> 401');
  const vId = viewerRow.data.admin.id;
  ok((await call(o, 'PATCH', `/api/admin/admins/${vId}`, {cookie: viewer, body: {role: 'owner', reason: 'promote myself'}})).status === 403, 'viewer cannot raise its own role (403)');

  // ---- C. the last owner stays ----
  await stepUp(owner);
  const o2Row = await mk(owner2Email, 'owner');
  ok(o2Row.status === 201, 'a second owner is created');
  const ownerId = (await call(o, 'GET', '/api/admin/auth/me', {cookie: owner})).data.admin.id, owner2Id = o2Row.data.admin.id;
  const owner2 = await login(owner2Email);
  await stepUp(owner); await stepUp(owner2);
  const demote2 = await call(o, 'PATCH', `/api/admin/admins/${owner2Id}`, {cookie: owner, body: {role: 'viewer', reason: 'crossed demotion one'}});
  const demote1 = await call(o, 'PATCH', `/api/admin/admins/${ownerId}`, {cookie: owner2, body: {role: 'viewer', reason: 'crossed demotion two'}});
  ok(demote2.status === 202 && demote1.status === 202, 'two crossed demotion requests are pending (each owner asks to demote the other)');
  const first = await call(o, 'POST', `/api/admin/approvals/${demote1.data.approval.id}/approve`, {cookie: owner, body: {reason: 'I agree to step down'}});
  ok(first.status === 200 && first.data.admin.role === 'viewer', 'the first approval applies: one owner remains');
  const second = await call(o, 'POST', `/api/admin/approvals/${demote2.data.approval.id}/approve`, {cookie: owner2, body: {reason: 'would leave no owner'}});
  ok(second.status === 409 && /owner must remain/.test(second.data.error), `the second approval would leave no owner -> 409 (got ${second.status} ${JSON.stringify(second.data.error)})`);
  ok((await call(o, 'GET', '/api/admin/auth/me', {cookie: owner2})).data.admin?.role === 'owner', 'the last owner is still an active owner');
  const disReq = await call(o, 'PATCH', `/api/admin/admins/${owner2Id}`, {cookie: owner2, body: {status: 'disabled', reason: 'disable myself'}});
  ok(disReq.status === 409, 'the last owner cannot disable itself (409)');
  const solo = await call(o, 'PATCH', `/api/admin/admins/${owner2Id}`, {cookie: owner2, body: {role: 'viewer', reason: 'demote myself'}});
  ok(solo.status === 409, 'the last owner cannot demote itself (409)');

  // ---------------- D. failing query (in process: the real router and the real SQL, with a database that fails) ----------------
  const token = rnd(), now = Date.now();
  const broken = {query: async () => { throw Object.assign(Error('connect ECONNREFUSED 127.0.0.1:5432'), {code: 'ECONNREFUSED'}); }};
  broken.tx = async fn => fn(broken);
  const ownerAdmin = {id: 'o1', email: 'o@example.com', name: 'O', role: 'owner', status: 'active'};
  const repo = {...realRepo, adminSessions: {...realRepo.adminSessions, byHash: async () => ({id: 's1', adminId: 'o1', stage: 'full', expires: now + 3600e3, lastSeen: Date.now()}), touch: async () => {}}, admins: {...realRepo.admins, byId: async () => ownerAdmin}};
  const app = express(); app.use(express.json());
  app.use('/api', adminRouter({repo, db: async () => broken, throttle: (_q, _s, n) => n(), adminThrottle: (_q, _s, n) => n()}, {leadsFile: join(dir, 'none.jsonl')}));
  const srv = app.listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r));
  try {
    const b = `http://127.0.0.1:${srv.address().port}`, cookie = `usam_admin=${token}`;
    const reads = ['/api/admin/overview', '/api/admin/users', '/api/admin/users/u1', '/api/admin/orders', '/api/admin/support', '/api/admin/leads', '/api/admin/audit', '/api/admin/audit/verify', '/api/admin/ai-usage', '/api/admin/admins', '/api/admin/approvals', '/api/admin/settings', '/api/admin/kpis'];
    const rs = await Promise.all(reads.map(p => call(b, 'GET', p, {cookie})));
    const numbers = d => JSON.stringify(d).match(/"\w+":\s*\d/g) || [];
    const bad = rs.map((r, i) => [reads[i], r]).filter(([, r]) => !(r.status >= 500 && typeof r.data.error === 'string' && r.data.error.length > 0 && numbers(r.data).length === 0));
    ok(bad.length === 0, `${reads.length} admin reads with a failing database answer 5xx with an error and no numbers${bad.length ? ' - ' + bad.map(([p, r]) => `${p}:${r.status}:${r.text.slice(0, 80)}`).join(', ') : ''}`);
    ok(rs.every(r => !/ECONNREFUSED|5432/.test(r.text)), 'the database error detail is not sent to the browser');
  } finally { await new Promise(r => srv.close(r)); }
  // The screen: overview and lists show the error instead of drawing empty numbers.
  const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
  ok(/if \(err\) return <Notice kind="error">\{err\}<\/Notice>;\s*if \(!d\) return/.test(jsx), 'overview screen: a failed load shows the error, and the cards render only after data arrives');
  ok(/data\.error \? <Notice kind="error">\{data\.error\}<\/Notice>/.test(jsx), 'engines card: a failed load shows the error');
} finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  if (pgAdmin) { try { await pgAdmin.query(`DROP DATABASE IF EXISTS ${isolatedDb} WITH (FORCE)`); } catch {} await pgAdmin.end(); }
}
if (failures) { console.error(`\nAdmin acceptance tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin acceptance tests passed.');
