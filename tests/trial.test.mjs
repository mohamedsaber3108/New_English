// TRIAL=on (7-day trial) with FREE_TIER=on and enforced access.
// Old header kept for helpers: FREE_TIER=on with enforced access: a signed-in learner without a subscription gets the free plan (client/src/freePlan.js)
// and nothing more; with FREE_TIER off the old rule stands (no subscription, no learning). Sign-up works without a phone.
// Run: node tests/trial.test.mjs
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

async function withServer(extra, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'usam-trial-')), port = await freePort(), o = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, PORT: String(port), NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', DATA_DIR: dir, CUSTOMER_DB_FILE: join(dir, 'c.json'), LEADS_FILE: join(dir, 'l.jsonl'), ADMIN_ACCESS_TOKEN: 'a'.repeat(40), RATE_LIMIT_PREFIX: 'ft' + Date.now() + Math.random().toString(36).slice(2, 7), ACCESS_ENFORCEMENT: 'enforced', ...extra}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  try {
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    await fn(o);
  } finally { await stopServer(child); await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); }
}
const post = (o, path, body, cookie) => fetch(o + path, {method: 'POST', headers: {'Content-Type': 'application/json', ...(cookie ? {Cookie: cookie} : {})}, body: JSON.stringify(body || {})});
async function signUp(o, phone) {
  const r = await post(o, '/api/customer/register', {name: 'Free Learner', email: `free-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`, ...(phone === undefined ? {} : {phone}), password: 'correct-horse-battery'});
  return {status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0]};
}

const get = (o, path, cookie) => fetch(o + path, {headers: cookie ? {Cookie: cookie} : {}});

await withServer({FREE_TIER: 'on', TRIAL: 'on'}, async o => {
  const cat = await (await fetch(o + '/api/customer/catalog')).json();
  ok(cat.trial && cat.trial.days === 7, 'catalog says a 7-day trial is offered');
  ok((await post(o, '/api/customer/trial/start', {})).status === 401, 'signed out: no trial');
  const u = await signUp(o);
  const before = await (await get(o, '/api/customer/trial', u.cookie)).json();
  ok(before.available === true && before.active === false, 'a new account can start the trial');
  ok((await post(o, '/api/simulation', {scenario: {id: 'interview'}, text: 'Hello'}, u.cookie)).status === 402, 'before the trial a locked scene stays locked');
  const r = await post(o, '/api/customer/trial/start', {}, u.cookie), d = await r.json();
  ok(r.status === 201 && d.active === true && d.user?.entitlements?.English?.source === 'trial', 'the trial starts and returns the user with a trial entitlement');
  const days = (d.user.entitlements.English.expiresAt - Date.now()) / 86400000;
  ok(days > 6.9 && days <= 7, 'the trial lasts 7 days');
  ok((await post(o, '/api/simulation', {scenario: {id: 'interview'}, text: 'Hello'}, u.cookie)).status === 200, 'during the trial a locked scene opens');
  ok((await post(o, '/api/platform/situations/job-interview/start', {}, u.cookie)).status === 200, 'during the trial a locked situation opens');
  ok((await post(o, '/api/customer/trial/start', {}, u.cookie)).status === 409, 'a second trial on the same account is refused');
  const after = await (await get(o, '/api/customer/trial', u.cookie)).json();
  ok(after.available === false && after.active === true && after.used === true, 'the trial state shows it is running and used');
});

await withServer({FREE_TIER: 'on', TRIAL_DAYS: '3'}, async o => {
  const cat = await (await fetch(o + '/api/customer/catalog')).json();
  ok(cat.trial === null, 'TRIAL off: the catalog offers no trial');
  const u = await signUp(o);
  ok((await post(o, '/api/customer/trial/start', {}, u.cookie)).status === 404, 'TRIAL off: starting a trial answers 404');
  ok((await (await get(o, '/api/customer/trial', u.cookie)).json()).available === false, 'TRIAL off: nothing is available');
});

if (failures) { console.error(`\n${failures} trial check(s) failed.`); process.exit(1); }
console.log('\nTrial checks passed.');
