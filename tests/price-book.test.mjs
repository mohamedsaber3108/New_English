// ADM-14 / FEA-21 / O19-10.3 price book. Money: prices are data (migration 008), checkout and the catalog read it,
// an order keeps the amount it was created with, and only prices.write (owner by default) can change a price, with
// step-up, a reason and an audit entry. Payments stay off (no Paymob keys in this test).
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {currentPrices, parsePriceChange} from '../server/prices.js';
import {ROLES, can, DENIED_MESSAGE} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const SEED = '{"essential":{"monthly":300,"yearly":3000},"plus":{"monthly":450,"yearly":4500}}';
const sorted = p => JSON.stringify({essential: {monthly: p.essential?.monthly, yearly: p.essential?.yearly}, plus: {monthly: p.plus?.monthly, yearly: p.plus?.yearly}});

console.log('-- permission');
ok(can('owner', 'prices.write') && Object.keys(ROLES).filter(r => can(r, 'prices.write')).join() === 'owner', 'prices.write: owner only by default (admin does not have it)');

console.log('-- migration 008');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  ok(db.applied.includes('008_price_book.sql'), 'migration 008 is applied');
  const {prices, rows} = await currentPrices(db, repo);
  ok(sorted(prices) === SEED && rows.length === 4 && rows.every(r => r.currency === 'EGP' && r.amountMinor % 100 === 0), 'the seeded book is EGP 300/450 monthly and 3000/4500 yearly, in minor units');
  let refused = 0;
  for (const bad of [30050, 0, -100]) await db.query("INSERT INTO price_book (id, plan, term, currency, amount_minor, effective_from, reason) VALUES ($1,'plus','monthly','EGP',$2,now(),'x')", ['bad' + bad, bad]).catch(() => refused++);
  await db.query("INSERT INTO price_book (id, plan, term, currency, amount_minor, effective_from, reason) VALUES ('usd','plus','monthly','USD',100,now(),'x')").catch(() => refused++);
  ok(refused === 4, 'the table refuses part pounds, zero, negative and non-EGP prices');
  await repo.priceBook.add(db, {id: 'later', plan: 'plus', term: 'monthly', currency: 'EGP', amountMinor: 50000, effectiveFrom: new Date(Date.now() + 86400000).toISOString(), createdBy: 'a1', reason: 'next month'});
  ok((await currentPrices(db, repo)).prices.plus.monthly === 450 && (await currentPrices(db, repo, new Date(Date.now() + 2 * 86400000).toISOString())).prices.plus.monthly === 500, 'a future price is not in force until its effective date');
  await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/008_price_book.down.sql', import.meta.url), 'utf8')));
  ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'price_book'")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '008_price_book.sql'")).rows.length === 0, 'the down file removes the table and the migration record');
  await db.close();
}

console.log('-- validation');
const now = Date.now(), bad = body => { try { parsePriceChange(body, now); return false; } catch (e) { return e.status === 400; } };
ok(JSON.stringify(parsePriceChange({plan: 'plus', term: 'yearly', amountMinor: 480000}, now)) === JSON.stringify({plan: 'plus', term: 'yearly', currency: 'EGP', amountMinor: 480000, effectiveFrom: new Date(now).toISOString()}), 'a valid change takes effect now by default');
ok([{plan: 'gold', term: 'monthly', amountMinor: 100}, {plan: 'plus', term: 'weekly', amountMinor: 100}, {plan: 'plus', term: 'monthly', amountMinor: 30050}, {plan: 'plus', term: 'monthly', amountMinor: '300'}, {plan: 'plus', term: 'monthly', amountMinor: 0},
  {plan: 'plus', term: 'monthly', amountMinor: 100, currency: 'USD'}, {plan: 'plus', term: 'monthly', amountMinor: 100, effectiveFrom: 'soon'}, {plan: 'plus', term: 'monthly', amountMinor: 100, effectiveFrom: new Date(now - 86400000).toISOString()}].every(bad), 'bad plan, term, part pounds, text, zero, currency, date or a past date -> 400');

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-prices-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'pb' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k]; // payments stay off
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
  for (const role of ['admin', 'finance']) {
    await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role}-${RUN}@example.com`, name: role + ' person', role, password: PW, reason: 'price test account'}});
    s[role] = await login(`${role}-${RUN}@example.com`);
    await call('/admin/auth/step-up', {method: 'POST', cookie: s[role], body: {password: PW}});
  }
  const cat0 = await call('/customer/catalog');
  ok(cat0.status === 200 && sorted(cat0.data.prices) === SEED && cat0.data.priceBook.length === 4 && cat0.data.checkoutAvailable === false, 'catalog reads the book (300/3000/450/4500); payments stay off');
  const learner = (await call('/customer/register', {method: 'POST', body: {name: 'Price Tester', email: `learner-${RUN}@example.com`, phone: '01000000000', password: PW}})).cookie;
  const before = await call('/customer/orders', {method: 'POST', cookie: learner, body: {plan: 'essential', term: 'monthly', language: 'English'}});
  ok(before.status === 201 && before.data.status === 'pending_contact', 'an order is created at the old price (no payment taken)');

  // who may change a price
  const change = {plan: 'essential', term: 'monthly', currency: 'EGP', amountMinor: 32000, reason: 'new season price'};
  for (const role of ['admin', 'finance']) {
    const r = await call('/admin/prices', {method: 'POST', cookie: s[role], body: change});
    ok(r.status === 403 && r.data.error === DENIED_MESSAGE, `${role} (not owner, step-up done) -> 403`);
  }
  ok((await call('/admin/prices', {method: 'POST', body: change})).status === 401, 'no session -> 401');
  const fresh = await login(ownerEmail);
  const noStep = await call('/admin/prices', {method: 'POST', cookie: fresh, body: change});
  ok(noStep.status === 403 && noStep.data.stepUp === true, 'owner without a recent password re-entry -> 403 {stepUp:true}');
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  const noReason = await call('/admin/prices', {method: 'POST', cookie: owner, body: {...change, reason: ''}});
  ok(noReason.status === 400 && noReason.data.needReason === true, 'no reason -> 400 {needReason:true}');
  ok((await call('/admin/prices', {method: 'POST', cookie: owner, body: {...change, amountMinor: 32050}})).status === 400, 'part pounds -> 400');
  ok(sorted((await call('/customer/catalog')).data.prices) === SEED, 'refused changes changed nothing');
  const done = await call('/admin/prices', {method: 'POST', cookie: owner, body: change});
  ok(done.status === 201 && done.data.price.amountMinor === 32000 && done.data.price.reason === 'new season price', 'owner with step-up and a reason changes the price (201)');

  // checkout reads the new price; the old order keeps its amount
  ok((await call('/customer/catalog')).data.prices.essential.monthly === 320, 'the catalog shows the new price (EGP 320)');
  const after = await call('/customer/orders', {method: 'POST', cookie: learner, body: {plan: 'essential', term: 'monthly', language: 'English'}});
  const mine = (await call('/customer/orders', {cookie: learner})).data.orders;
  const amt = ref => mine.find(x => x.reference === ref)?.amount;
  ok(amt(after.data.reference) === 320, 'a new order uses the new price (320)');
  ok(amt(before.data.reference) === 300, 'the order created before the change keeps its amount (300)');
  const adminView = (await call(`/admin/orders?q=${before.data.reference}`, {cookie: s.finance})).data.items?.[0];
  ok(adminView?.amount === 300, 'the console also shows the old order at 300');

  // future price, history and audit
  const later = new Date(Date.now() + 86400000).toISOString();
  ok((await call('/admin/prices', {method: 'POST', cookie: owner, body: {plan: 'plus', term: 'yearly', amountMinor: 500000, effectiveFrom: later, reason: 'from tomorrow'}})).status === 201, 'a price can be set to start later');
  ok((await call('/customer/catalog')).data.prices.plus.yearly === 4500, 'a future price is not used before its date');
  const book = (await call('/admin/prices', {cookie: s.finance})).data;
  ok(book.current.length === 4 && book.history.length === 6 && book.history.some(h => h.amountMinor === 500000 && h.effectiveFrom === later), 'finance (orders.read) sees the prices in force and the full history');
  const aud = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === 'price_changed');
  ok(aud.length === 2 && aud.some(e => e.meta.reason === 'new season price' && e.meta.before.amountMinor === 30000 && e.meta.after.amountMinor === 32000), 'each change is in the audit log with the reason, before and after');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- client');
const cust = await readFile(new URL('../client/src/Customer.jsx', import.meta.url), 'utf8'), mkt = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8');
ok(!/monthly:\s*\d|yearly:\s*\d/.test(cust + mkt) && !/[٠-٩]{3,} ج/.test(mkt) && !/٣٠٠|٤٥٠/.test(mkt), 'no price constants or price numbers in the learner and marketing screens');
ok(/prices=\{catalog\.prices\}/.test(await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8')) && /prices\?\.\[id\]\?\.\[t\]/.test(mkt), 'the pricing page reads catalog.prices');

if (failures) { console.error(`\nPrice book tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPrice book tests passed.');
process.exit(0);
