// Request values used as object keys must never reach the object prototype. Bug: plan=constructor, term=length passed
// the price check and created an EGP 1 order. Covers the order route, the admin role checks and the activity kind.
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {can, isRole} from '../server/admin.js';
import {parseActivity} from '../server/learning.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const PROTO = ['constructor', '__proto__', 'toString', 'valueOf', 'hasOwnProperty', 'length'];

console.log('-- pure checks');
ok(PROTO.every(k => !isRole(k) && can(k, 'dashboard.read') === false) && isRole('owner') && can('owner', 'dashboard.read'), 'isRole / can: prototype names are not roles (and can() does not throw on them)');
ok(parseActivity({ref: 'constructor', title: 'Test'}).kind === 'simulation' && parseActivity({ref: 'coach', title: 'Test'}).kind === 'coach' && parseActivity({ref: 'constructor', title: 'Test'}).skill === 'Functional English', "activity ref 'constructor' is a plain simulation, not a prototype value");

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-keys-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'rk' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k];
let child;
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
try {
  const ownerEmail = `owner-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  ok(await cli(['scripts/create-admin.mjs', '--email', `proto-${RUN}@example.com`, '--name', 'Proto', '--role', 'constructor'], {ADMIN_PASSWORD: PW}) !== 0, "create-admin refuses role 'constructor'");
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }

  // orders
  const learner = (await call('/customer/register', {method: 'POST', body: {name: 'Key Tester', email: `learner-${RUN}@example.com`, phone: '01000000000', password: PW}})).cookie;
  const order = (plan, term) => call('/customer/orders', {method: 'POST', cookie: learner, body: {plan, term, language: 'English'}});
  const bad = [['constructor', 'length'], ['__proto__', 'x'], ['toString', 'valueOf'], ['essential', 'constructor'], ['essential', '__proto__'], ['hasOwnProperty', 'length'], ['gold', 'monthly'], ['essential', 'weekly']];
  const answers = [];
  for (const [plan, term] of bad) answers.push((await order(plan, term)).status);
  ok(answers.every(s => s === 400), `bad plan or term -> 400 (${bad.map(([p, t], i) => `${p}/${t}:${answers[i]}`).join(', ')})`);
  ok((await call('/customer/orders', {cookie: learner})).data.orders?.length === 0, 'no order was created by any of them');
  const good = await order('essential', 'monthly'), good2 = await order('plus', 'yearly');
  const mine = (await call('/customer/orders', {cookie: learner})).data.orders;
  ok(good.status === 201 && good2.status === 201 && mine.length === 2 && mine.find(x => x.reference === good.data.reference)?.amount === 300 && mine.find(x => x.reference === good2.data.reference)?.amount === 4500, 'valid orders still work with the right amount (essential/monthly 300, plus/yearly 4500)');

  // admin roles
  const owner = (await call('/admin/auth/login', {method: 'POST', body: {email: ownerEmail, password: PW}})).cookie;
  const created = [];
  for (const role of PROTO) {
    await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    created.push((await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role.replace(/_/g, 'u')}-${RUN}@example.com`, name: 'Proto person', role, password: PW, reason: 'prototype role test'}})).status);
  }
  ok(created.every(s => s === 400), `creating an administrator with a prototype name as role -> 400 (${created.join(', ')})`);
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  const viewer = await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `viewer-${RUN}@example.com`, name: 'Viewer person', role: 'viewer', password: PW, reason: 'role change test'}});
  const changed = [];
  for (const role of ['constructor', 'toString', '__proto__']) changed.push((await call(`/admin/admins/${viewer.data.admin?.id}`, {method: 'PATCH', cookie: owner, body: {role, reason: 'prototype role test'}})).status);
  ok(viewer.status === 201 && changed.every(s => s === 400), `changing a role to a prototype name -> 400 (${changed.join(', ')})`);
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

if (failures) { console.error(`\nRequest-key tests FAILED (${failures}).`); process.exit(1); }
console.log('\nRequest-key tests passed.');
process.exit(0);
