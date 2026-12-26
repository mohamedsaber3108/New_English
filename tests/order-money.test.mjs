// Steps 1.4 and 1.6 end to end: EGP and USD orders, top-ups, receipts and the coach route on a real router and gateway stand-in.
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import express from 'express';
import {freePort} from './helpers.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const rnd = () => randomBytes(24).toString('hex'), RUN = 'om' + Date.now().toString(36);
const dir = await mkdtemp(join(tmpdir(), 'usam-money-')), gwPort = await freePort(), appPort = await freePort();
const gwOrders = new Map(), sessions = [];
const gw = express(); gw.use(express.json());
gw.post('/api/rest/version/:v/merchant/:m/session', (req, res) => { sessions.push(req.body); res.json({result: 'SUCCESS', session: {id: 'S' + sessions.length}, successIndicator: 'i'}); });
gw.get('/api/rest/version/:v/merchant/:m/order/:id', (req, res) => { const o = gwOrders.get(req.params.id); if (!o) return res.status(400).json({result: 'ERROR', error: {explanation: 'Unable to find order'}}); res.json(o); });
const gwServer = await new Promise(r => { const s = gw.listen(gwPort, '127.0.0.1', () => r(s)); });
Object.assign(process.env, {NODE_ENV: 'test', CUSTOMER_DB_FILE: join(dir, 'c.json'), AUDIT_HMAC_KEY: rnd(), REDIS_URL: '', RATE_LIMIT_PREFIX: RUN, ORDER_CREATE_LIMIT: '100', PAYMENTS_ENABLED: 'true', PAYMENT_PROVIDER: 'mpgs', MPGS_MERCHANT_ID: 'TESTALEX01',
  MPGS_API_PASSWORD: rnd(), MPGS_GATEWAY_HOST: 'test.gateway.mastercard.com', MPGS_TEST_BASE_URL: `http://127.0.0.1:${gwPort}`, MPGS_SYNC_COOLDOWN_MS: '0', SITE_ORIGIN: `http://127.0.0.1:${appPort}`,
  MULTI_CURRENCY: 'on', PLAN_CATALOG: 'on', COACH_ALLOWANCE: 'on', COACH_TOPUP: 'on'});
const {customerRouter} = await import('../server/customer.js'), {operationsRouter} = await import('../server/operations.js'), {PRICES_2026} = await import('../server/prices.js');
const customer = customerRouter(), app = express(); app.use(express.json()); app.use('/api', customer.router); app.use('/api', operationsRouter(customer));
const server = await new Promise(r => { const s = app.listen(appPort, '127.0.0.1', () => r(s)); });
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(`http://127.0.0.1:${appPort}/api${path}`, {method, redirect: 'manual', headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {cookie} : {})}, body: body && JSON.stringify(body)}); let data = null; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const register = async n => (await call('/customer/register', {method: 'POST', body: {name: 'Mona Tester', email: `${RUN}-${n}@example.com`, phone: '01000000000', password: 'correct-horse-battery'}})).cookie;
const order = (cookie, body) => call('/customer/orders', {method: 'POST', cookie, body: {plan: 'essential', term: 'monthly', language: 'English', ...body}});
const paid = (ref, amount, currency, more = {}) => gwOrders.set(ref, {id: ref, status: 'CAPTURED', result: 'SUCCESS', amount, currency, totalCapturedAmount: amount, totalRefundedAmount: 0, transaction: [{result: 'SUCCESS', transaction: {id: 't' + ref, type: 'PAYMENT'}}], ...more});
const back = ref => call(`/mpgs/return?ref=${ref}`);
try {
  const db = await customer.db(), repo = customer.repo; let n = 0;
  for (const p of PRICES_2026) await repo.priceBook.add(db, {id: 'x' + n++, ...p, effectiveFrom: new Date(Date.now() - 1000).toISOString(), createdBy: 'a', reason: 'test'});
  await db.query("INSERT INTO fx_rates (currency, per_usd, source) VALUES ('INR', 90, 'test')");
  const a = await register('a'), b = await register('b');

  console.log('-- an old order without the new columns');
  const uid = (await repo.users.byEmail(db, `${RUN}-a@example.com`)).id;
  await db.query("INSERT INTO orders (reference, user_id, language, plan, term, amount, status, payment_provider) VALUES ('USL-OLD1', $1, 'English', 'essential', 'monthly', 300, 'pending_payment', 'mpgs')", [uid]);
  paid('USL-OLD1', 300, 'EGP'); await back('USL-OLD1');
  let r = (await call('/customer/receipts/USL-OLD1', {cookie: a})).data?.receipt;
  ok(r?.status === 'paid' && r.amount === 300 && r.currency === 'EGP' && r.taxMinor === undefined, 'it still pays and prints the same receipt');
  paid('USL-OLD1', 300, 'EGP', {status: 'REFUNDED', totalRefundedAmount: 300}); await back('USL-OLD1');
  ok((await call('/customer/access', {cookie: a})).data.english === false, 'and refunds, which ends its access');

  const sum = o => Object.values(o).reduce((x, y) => x + y, 0), figures = async () => { const k = await repo.kpiDaily(db, {sinceDay: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)}); return [sum(k.revenueEGP), sum(k.revenueUSD)]; };
  const earlier = await figures(); // the CI database is shared with the other suites
  console.log('-- Egypt');
  let o = await order(a, {expectedAmount: 299, currency: 'EGP'});
  ok(o.status === 201 && sessions.at(-1).order.amount === '299.00' && sessions.at(-1).order.currency === 'EGP', 'no country: EGP 299 goes to the gateway');
  paid(o.data.reference, 299, 'EGP'); await back(o.data.reference); r = (await call(`/customer/receipts/${o.data.reference}`, {cookie: a})).data.receipt;
  ok(r.amountMinor === 29900 && r.taxPercent === 14 && r.netMinor + r.taxMinor === 29900 && r.taxMinor === 3672, 'the receipt shows net 262.28, VAT 36.72 and total 299');
  ok((await call('/customer/access', {cookie: a})).data.coach === true, 'Pro opens the coach');

  console.log('-- India, in dollars');
  o = await order(b, {country: 'IN', expectedAmount: 299});
  ok(o.status === 409 && o.data.amountMinor === 599 && o.data.currency === 'USD' && /5\.99 USD/.test(o.data.error), 'a price other than the one shown creates nothing and says the right one');
  o = await order(b, {country: 'IN', expectedAmountMinor: 599, currency: 'USD'});
  ok(o.status === 201 && sessions.at(-1).order.amount === '5.99' && sessions.at(-1).order.currency === 'USD', 'USD 5.99 goes to the gateway exactly');
  let row = await repo.orders.byRef(db, o.data.reference);
  ok(row.amount === 6 && row.amountMinor === 599 && row.usdMinor === 599 && row.fxRate === 90 && row.billingCountry === 'IN' && row.catalogVersion === 0, 'the order keeps the amount, rate, country and catalog version');
  paid(o.data.reference, 5.99, 'EGP'); await back(o.data.reference);
  ok((await call('/customer/access', {cookie: b})).data.english === false && (await repo.orders.byRef(db, o.data.reference)).status !== 'paid', 'the right number in the wrong currency opens nothing');
  paid(o.data.reference, 6, 'USD'); await back(o.data.reference);
  ok((await repo.orders.byRef(db, o.data.reference)).status !== 'paid', 'USD 6.00 for USD 5.99 opens nothing');
  paid(o.data.reference, 5.99, 'USD'); await back(o.data.reference);
  ok((await call('/customer/access', {cookie: b})).data.english === true, 'USD 5.99 opens the plan');
  const list = (await call('/customer/orders', {cookie: b})).data.orders[0]; ok(list.currency === 'USD' && list.amountMinor === 599, 'the learner sees the currency on the order');
  const cat = (await call('/customer/catalog')).data; ok(cat.plans.length === 3 && cat.currency === 'EGP' && cat.prices.essential.monthly === 299 && cat.multiCurrency === true, 'the catalog keeps its old fields and adds the plans');

  console.log('-- figures are never added together');
  const after = await figures();
  ok(Math.round((after[0] - earlier[0]) * 100) === 29900 && Math.round((after[1] - earlier[1]) * 100) === 599, 'EGP 299 and USD 5.99, apart');

  console.log('-- top-up');
  o = await order(b, {plan: 'topup-3000', term: 'once', country: 'IN'}); ok(o.status === 201 && sessions.at(-1).order.amount === '1.99', 'a top-up is an order without a term');
  const before = (await call('/customer/coach/allowance', {cookie: b})).data.left; paid(o.data.reference, 1.99, 'USD'); await back(o.data.reference); await back(o.data.reference);
  ok((await call('/customer/coach/allowance', {cookie: b})).data.left === before + 3000, 'it adds 3,000 messages once');
  process.env.COACH_TOPUP = 'off'; ok((await order(b, {plan: 'topup-3000', term: 'once'})).status === 400, 'switched off: no top-up'); process.env.COACH_TOPUP = 'on';
  process.env.MULTI_CURRENCY = 'off'; o = await order(b, {country: 'IN'}); ok(o.status === 201 && sessions.at(-1).order.currency === 'EGP', 'MULTI_CURRENCY off: every order is in EGP');
} finally { server.close(); gwServer.close(); await customer.storageClose(); await rm(dir, {recursive: true, force: true}); }
if (failures) { console.error(failures, 'failure(s)'); process.exit(1); }
console.log('order money: all passed'); process.exit(0);
