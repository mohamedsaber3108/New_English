// ADM-20 CSV export (server/exports.js, POST /api/admin/export/:dataset). Covers: its own permission plus the
// dataset's read permission, step-up, reason, an audit row per download (with the file's sha256), formula-safe cells,
// UTF-8 with BOM, a read-only role gets 403, and no secret column.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes, createHash} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {cell, toCsv, isDataset, DATASETS, MAX_ROWS} from '../server/exports.js';
import {ROLES, can, PERMISSIONS, DENIED_MESSAGE} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');

console.log('-- rules');
ok('data.export' in PERMISSIONS && Object.keys(ROLES).filter(r => can(r, 'data.export')).sort().join() === 'admin,owner', 'its own permission data.export: owner and administrator by default; finance, support and viewer do not have it');
ok(cell('=SUM(A1)') === "'=SUM(A1)" && cell('+20100') === "'+20100" && cell('-1') === "'-1" && cell('@cmd') === "'@cmd" && cell('\tx') === "'\tx" && cell('ok') === 'ok', 'a cell starting with = + - @ or tab gets an apostrophe (no spreadsheet formula)');
ok(cell('a,b') === '"a,b"' && cell('say "hi"') === '"say ""hi"""' && cell('two\nlines') === '"two\nlines"' && cell(null) === '' && cell('=x,y') === '"\'=x,y"', 'commas, quotes and new lines are quoted (RFC 4180)');
const sample = toCsv([['a', r => r.a], ['b', r => r.b]], [{a: 'مرحبا', b: 1}]);
ok(sample.startsWith('\uFEFFa,b\r\n') && sample.endsWith('مرحبا,1\r\n'), 'UTF-8 with a BOM (Excel shows Arabic), CRLF lines');
ok(isDataset('learners') && isDataset('orders') && !isDataset('constructor') && !isDataset('__proto__') && !isDataset('admins'), 'only the two datasets exist; prototype names are not datasets');
ok(DATASETS.learners.perm === 'users.read' && DATASETS.orders.perm === 'orders.read' && MAX_ROWS === 10000, 'each dataset also needs its read permission; one file holds up to 10,000 rows');
ok(!DATASETS.learners.columns.some(([h]) => /password|hash|phone|token|secret|mfa/i.test(h)) && !/password|mfa|token/.test(DATASETS.learners.sql), 'no password, phone, token or MFA column');

{
  // roles built from the whole permission list gain every new permission: only these two may do so, and both are meant to have it
  const adminSrc = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
  const derived = [...adminSrc.matchAll(/^\s+(\w+): \{label: [^\n]*permissions: ALL[^\n]*$/gm)].map(m => m[1]);
  ok(derived.join() === 'owner,admin' && derived.every(r => can(r, 'data.export')) && Object.keys(ROLES).filter(r => !derived.includes(r)).every(r => !can(r, 'data.export')), 'only roles built from ALL (owner, admin) hold data.export; every role with a listed permission set does not');
}

console.log('-- newest first and the row limit');
{
  const {createDb} = await import('../server/db/index.js'), repo = await import('../server/db/repo.js'), {buildExport} = await import('../server/exports.js');
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  for (let i = 1; i <= 5; i++) await db.tx(q => repo.users.create(q, {id: 'u' + i, email: `u${i}@example.com`, name: 'Learner ' + i, password: 'x', createdAt: new Date(Date.UTC(2026, 0, i)).toISOString()}));
  const full = await buildExport(db, 'learners'), rowsOf = f => f.csv.split('\r\n').slice(1, -1).map(l => l.split(',')[0]);
  ok(rowsOf(full).join() === 'u5,u4,u3,u2,u1' && !full.truncated, 'learners are written newest first');
  const cut = await buildExport(db, 'learners', Date.now(), 3);
  ok(cut.truncated === true && cut.rows === 3 && rowsOf(cut).join() === 'u5,u4,u3', 'a limit of 3 keeps the 3 newest and drops the oldest, and says truncated (the limit is injectable)');
  const exact = await buildExport(db, 'learners', Date.now(), 5);
  ok(exact.truncated === false && exact.rows === 5, 'exactly at the limit is not truncated');
  await db.close();
}

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-export-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'ex' + Date.now();
const env = {...process.env, NODE_ENV: 'test', EXPORT_LIMIT_PER_HOUR: '3', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k];
let child;
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
try {
  const ownerEmail = `owner-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const login = async email => (await call('/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
  const owner = await login(ownerEmail), s = {};
  for (const role of ['admin', 'finance', 'viewer']) {
    await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role}-${RUN}@example.com`, name: role + ' person', role, password: PW, reason: 'export test account'}});
    s[role] = await login(`${role}-${RUN}@example.com`);
    await call('/admin/auth/step-up', {method: 'POST', cookie: s[role], body: {password: PW}});
  }
  // a learner whose name is a spreadsheet formula, with an order
  const evil = '=HYPERLINK("http://example.invalid","x")';
  const learner = await call('/customer/register', {method: 'POST', body: {name: evil, email: `learner-${RUN}@example.com`, phone: '01000000000', password: PW}});
  await call('/customer/orders', {method: 'POST', cookie: learner.cookie, body: {plan: 'plus', term: 'monthly', language: 'English'}});

  const exp = (who, ds, body = {reason: 'monthly reconciliation'}) => call('/admin/export/' + ds, {method: 'POST', cookie: who, body});
  const v = await exp(s.viewer, 'learners'), f = await exp(s.finance, 'orders');
  ok(v.status === 403 && v.data.error === DENIED_MESSAGE && f.status === 403 && f.data.error === DENIED_MESSAGE, 'read-only viewer and finance (no data.export) get 403, even after a step-up');
  ok((await exp(null, 'learners')).status === 401, 'no session -> 401');
  const fresh = await login(ownerEmail);
  const noStep = await exp(fresh, 'learners');
  ok(noStep.status === 403 && noStep.data.stepUp === true, 'owner without a recent password re-entry -> 403 {stepUp:true}');
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  const noReason = await exp(owner, 'learners', {});
  ok(noReason.status === 400 && noReason.data.needReason === true, 'no reason -> 400 {needReason:true}');
  ok((await exp(owner, 'constructor')).status === 404 && (await exp(owner, 'admins')).status === 404, 'unknown datasets (constructor, admins) -> 404');
  const auditBefore = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'data_exported').length;

  const L = await exp(owner, 'learners');
  const lines = L.data.csv?.split('\r\n') || [];
  ok(L.status === 200 && L.headers.get('cache-control') === 'no-store' && /^usam-learners-\d{4}-\d{2}-\d{2}\.csv$/.test(L.data.filename) && L.data.rows === 1 && !L.data.truncated, 'owner downloads learners (1 row, dated file name, not cached)');
  ok(lines[0] === '\uFEFFid,name,email,status,email_verified,created_at,english_plan,english_expires_at' && lines[1].includes(`learner-${RUN}@example.com`), 'the file has the header and the learner row (UTF-8 with BOM)');
  ok(lines[1].includes(`"'=HYPERLINK(""http://example.invalid"",""x"")"`) && !/,=HYPERLINK/.test(L.data.csv), 'a formula name is written with a leading apostrophe, so it cannot run in a spreadsheet');
  ok(!L.data.csv.includes('$argon2') && !L.data.csv.includes('$scrypt') && !L.data.csv.includes('01000000000'), 'no password hash and no phone in the file');
  ok(L.data.sha256 === createHash('sha256').update(L.data.csv).digest('hex'), 'the response carries the sha256 of the file');
  const O = await exp(s.admin, 'orders');
  ok(O.status === 200 && O.data.rows === 1 && O.data.csv.split('\r\n')[1].includes(',plus,monthly,450,EGP,'), 'an administrator (data.export + orders.read) downloads orders (amount 450 EGP)');

  const aud = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'data_exported');
  const lAud = aud.find(e => e.target?.id === 'learners'), oAud = aud.find(e => e.target?.id === 'orders');
  ok(aud.length === auditBefore + 2 && lAud?.meta.reason === 'monthly reconciliation' && lAud.meta.rows === 1 && lAud.meta.sha256 === L.data.sha256 && oAud?.actor?.role === 'admin', 'each download writes one audit row: who, dataset, rows, reason and the sha256 of the file');
  ok(auditBefore === 0, 'refused tries (403, 400, 404) wrote no export audit row');

  // one download per password re-entry: the step-up is used up by each export
  const second = await exp(owner, 'learners');
  ok(second.status === 403 && second.data.stepUp === true && /re-enter your password/.test(second.data.error), 'two exports in a row: the second, without a new step-up, gets the step-up error');
  ok((await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'data_exported').length === 2, 'the refused second export wrote no audit row');
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  ok((await exp(owner, 'learners')).status === 200, 'after a new password re-entry the next export works (export 2 of 3 for the owner)');
  // two requests that share one step-up: one wins, the other is refused (the step-up is taken under a row lock)
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  const twin = await Promise.all([exp(owner, 'learners'), exp(owner, 'orders')]);
  ok(twin.map(t => t.status).sort().join() === '200,403' && twin.find(t => t.status === 403).data.stepUp === true, 'two parallel exports on one step-up: one 200, one step-up error (3 of 3 used)');

  // per-administrator cap (EXPORT_LIMIT_PER_HOUR=3 in this test; the default is 10)
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  const capped = await exp(owner, 'learners');
  ok(capped.status === 429 && /at most 3 downloads per hour/.test(capped.data.error), 'the 4th export in an hour -> 429 (counted from the audit log)');
  const again = await exp(owner, 'orders');
  ok(again.status === 429, 'a refused export does not use up the step-up (the next try is 429 again, not a step-up error)');
  await call('/admin/auth/step-up', {method: 'POST', cookie: s.admin, body: {password: PW}});
  ok((await exp(s.admin, 'learners')).status === 200, 'the cap is per administrator: another administrator can still export (2 of 3)');
  const total = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'data_exported' && e.actor?.id).length;
  ok(total === 5, `the audit log holds exactly the successful downloads (owner 3, administrator 2; the 429s and the step-up refusals wrote nothing; got ${total})`);

  // one administrator, two logins (two sessions), each with its own step-up, at limit minus 1: the count, the export and the audit row are serialised per administrator
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `twin-${RUN}@example.com`, name: 'twin person', role: 'admin', password: PW, reason: 'export race test account'}});
  const tA = await login(`twin-${RUN}@example.com`), tB = await login(`twin-${RUN}@example.com`);
  for (let i = 0; i < 2; i++) {
    await call('/admin/auth/step-up', {method: 'POST', cookie: tA, body: {password: PW}});
    ok((await exp(tA, 'learners')).status === 200, `the twin administrator's export ${i + 1} of 3 works`);
  }
  await call('/admin/auth/step-up', {method: 'POST', cookie: tA, body: {password: PW}});
  await call('/admin/auth/step-up', {method: 'POST', cookie: tB, body: {password: PW}});
  const race = await Promise.all([exp(tA, 'learners'), exp(tB, 'orders')]);
  ok(race.map(t => t.status).sort().join() === '200,429', `two sessions of one administrator at limit minus 1, in parallel: one 200, one 429 (got ${race.map(t => t.status)})`);
  const total2 = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'data_exported' && e.actor?.id).length;
  ok(total2 === total + 3, `the race wrote exactly 3 export rows for that administrator (got ${total2 - total})`);
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- screen');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8'), ex = await readFile(new URL('../client/src/AdminExport.jsx', import.meta.url), 'utf8');
const tabsSrc = await readFile(new URL('../client/src/adminTabs.js', import.meta.url), 'utf8');
ok(/\{id: 'exports', label: 'Data export', alias: 'تصدير البيانات', perm: 'data\.export'\}/.test(tabsSrc) && /exports: ExportIcon/.test(jsx) && /current === 'exports' \? <ExportScreen/.test(jsx), 'the console has an export section (data.export)');
ok(/adminApi\('export\/' \+ d\.id, \{method: 'POST'/.test(ex) && /reasonHint/.test(ex) && /perms\.includes\(d\.perm\)/.test(ex), 'the screen downloads through the console dialog (password and reason) and hides a dataset without its read permission');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## CSV export \(ADM-20\)/.test(doc), 'docs/ADMIN_OPERATIONS.md documents it');

if (failures) { console.error(`\nExport tests FAILED (${failures}).`); process.exit(1); }
console.log('\nExport tests passed.');
process.exit(0);
