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

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-export-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'ex' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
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
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- screen');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8'), ex = await readFile(new URL('../client/src/AdminExport.jsx', import.meta.url), 'utf8');
ok(/\{id: 'exports', label: 'تصدير البيانات', icon: ExportIcon, perm: 'data\.export'\}/.test(jsx) && /current === 'exports' \? <ExportScreen/.test(jsx), 'the console has an export section (data.export)');
ok(/adminApi\('export\/' \+ d\.id, \{method: 'POST'/.test(ex) && /reasonHint/.test(ex) && /perms\.includes\(d\.perm\)/.test(ex), 'the screen downloads through the console dialog (password and reason) and hides a dataset without its read permission');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## CSV export \(ADM-20\)/.test(doc), 'docs/ADMIN_OPERATIONS.md documents it');

if (failures) { console.error(`\nExport tests FAILED (${failures}).`); process.exit(1); }
console.log('\nExport tests passed.');
process.exit(0);
