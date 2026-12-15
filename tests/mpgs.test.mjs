// Mastercard Gateway (MPGS) hosted checkout: config gates, the session call, the return page and the notification,
// against a local fake gateway (no bank is called) and the real customer router on the default database.
// The fake gateway answers like MPGS: POST .../session (INITIATE_CHECKOUT) and GET .../order/{id} (Retrieve Order).
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import express from 'express';
import {freePort} from './helpers.mjs';
import {mpgsConfig, mpgsCspHost, mpgsOrderState} from '../server/mpgs.js';
import {validScriptUrl, paymentReturn, PAYMENT_TEXT} from '../client/src/mpgsCheckout.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const rnd = () => randomBytes(24).toString('hex'); // generated per run, never a literal (secret scan)
const RUN = 'mp' + Date.now().toString(36);

console.log('-- config gates');
const base = {PAYMENTS_ENABLED: 'true', PAYMENT_PROVIDER: 'mpgs', MPGS_MERCHANT_ID: 'TESTALEX01', MPGS_API_PASSWORD: rnd(), MPGS_GATEWAY_HOST: 'alexbank.gateway.mastercard.com', SITE_ORIGIN: 'https://languages.example.com'};
ok(mpgsConfig(base).enabled, 'all values set: enabled');
ok(!mpgsConfig({...base, PAYMENTS_ENABLED: 'false'}).enabled && !mpgsConfig({...base, PAYMENTS_ENABLED: undefined}).enabled, 'PAYMENTS_ENABLED not true: off');
ok(!mpgsConfig({...base, PAYMENT_PROVIDER: 'paymob'}).enabled, 'another provider: off');
ok(!mpgsConfig({...base, MPGS_GATEWAY_HOST: 'evil.example.com'}).enabled && !mpgsConfig({...base, MPGS_GATEWAY_HOST: 'mastercard.com.evil.net'}).enabled, 'a host outside *.mastercard.com is refused');
ok(!mpgsConfig({...base, SITE_ORIGIN: 'http://languages.example.com'}).enabled, 'an http site origin is refused');
ok(!mpgsConfig({...base, MPGS_TEST_BASE_URL: 'http://127.0.0.1:9'}).base.startsWith('http://'), 'the test gateway address is ignored outside NODE_ENV=test');
ok(mpgsCspHost(base) === 'https://alexbank.gateway.mastercard.com' && mpgsCspHost({...base, PAYMENTS_ENABLED: 'false'}) === null, 'the CSP opens the gateway host only when checkout is on');

console.log('-- order state from Retrieve Order');
const ord = {reference: 'USL-ABC123', amount: 300, currency: 'EGP'};
const cap = {id: 'USL-ABC123', status: 'CAPTURED', result: 'SUCCESS', amount: 300, currency: 'EGP', totalCapturedAmount: 300, totalRefundedAmount: 0, transaction: [{result: 'SUCCESS', transaction: {id: 't1', type: 'PAYMENT'}}]};
ok(mpgsOrderState(cap, ord).state === 'success' && mpgsOrderState(cap, ord).valid && mpgsOrderState(cap, ord).transactionId === 'mpgs:USL-ABC123:t1', 'captured in full: success, valid, transaction id kept');
ok(mpgsOrderState({...cap, amount: 1, totalCapturedAmount: 1}, ord).state !== 'success' && !mpgsOrderState({...cap, currency: 'USD'}, ord).valid && !mpgsOrderState({...cap, id: 'USL-OTHER1'}, ord).valid, 'another amount is never success; another currency or order id is not valid');
ok(mpgsOrderState({...cap, status: 'AUTHORIZED', totalCapturedAmount: 0}, ord).state === 'pending', 'authorized but not captured: pending (nothing is paid)');
ok(mpgsOrderState({...cap, totalRefundedAmount: 300, status: 'REFUNDED'}, ord).state === 'refunded' && mpgsOrderState({...cap, status: 'FAILED', result: 'FAILURE', totalCapturedAmount: 0}, ord).state === 'failed', 'full refunds and failures are read');
ok(mpgsOrderState({...cap, totalRefundedAmount: 100, status: 'PARTIALLY_REFUNDED'}, ord).state === 'review' && mpgsOrderState({...cap, status: 'DISPUTED'}, ord).state === 'review' && mpgsOrderState({...cap, status: 'CHARGEBACK'}, ord).state === 'refunded', 'a partial refund or a dispute goes to review; a chargeback ends access');
ok(mpgsOrderState({...cap, totalCapturedAmount: 150, status: 'PARTIALLY_CAPTURED'}, ord).state === 'review' && mpgsOrderState({...cap, amount: 3, totalCapturedAmount: 3}, ord).state === 'review', 'a partial or different capture goes to review, never paid');

console.log('-- browser helpers');
ok(validScriptUrl('https://alexbank.gateway.mastercard.com/static/checkout/checkout.min.js') && !validScriptUrl('https://evil.example.com/static/checkout/checkout.min.js') && !validScriptUrl('http://alexbank.gateway.mastercard.com/static/checkout/checkout.min.js'), 'checkout.js is loaded only from an https *.mastercard.com host');
ok(paymentReturn('#account?payment=paid&ref=USL-ABC123')?.ref === 'USL-ABC123' && paymentReturn('#account?payment=cancelled&ref=USL-ABC123')?.result === 'cancelled' && paymentReturn('#account?payment=hacked') === null && paymentReturn('#account?payment=paid&ref=<x>')?.ref === null && ['checking', 'paid', 'pending', 'failed', 'cancelled', 'refunded', 'review', 'unknown', 'signin'].every(k => PAYMENT_TEXT[k]), 'the return address is read strictly');

// ---------------------------------------------------------------- live: fake gateway + real router
const dir = await mkdtemp(join(tmpdir(), 'usam-mpgs-'));
const gwPort = await freePort(), appPort = await freePort();
const gwOrders = new Map(), sessions = [];
let gwAuth = null;
const gw = express(); gw.use(express.json());
gw.post('/api/rest/version/:v/merchant/:m/session', (req, res) => { gwAuth = req.get('authorization'); sessions.push(req.body); res.json({result: 'SUCCESS', session: {id: 'SESSION' + sessions.length}, successIndicator: 'ind' + sessions.length}); });
gw.get('/api/rest/version/:v/merchant/:m/order/:id', (req, res) => { const o = gwOrders.get(req.params.id); if (!o) return res.status(400).json({result: 'ERROR', error: {cause: 'INVALID_REQUEST', explanation: 'Unable to find order for the merchant'}}); res.json(o); });
const gwServer = await new Promise(r => { const s = gw.listen(gwPort, '127.0.0.1', () => r(s)); });
const SECRET = rnd(), PASSWORD = rnd();
Object.assign(process.env, {NODE_ENV: 'test', CUSTOMER_DB_FILE: join(dir, 'c.json'), AUDIT_HMAC_KEY: rnd(), REDIS_URL: '', RATE_LIMIT_PREFIX: RUN,
  PAYMENTS_ENABLED: 'true', PAYMENT_PROVIDER: 'mpgs', MPGS_MERCHANT_ID: 'TESTALEX01', MPGS_API_PASSWORD: PASSWORD, MPGS_GATEWAY_HOST: 'test.gateway.mastercard.com',
  MPGS_TEST_BASE_URL: `http://127.0.0.1:${gwPort}`, MPGS_WEBHOOK_SECRET: SECRET, MPGS_SYNC_COOLDOWN_MS: '0', SITE_ORIGIN: `http://127.0.0.1:${appPort}`});
const {customerRouter} = await import('../server/customer.js');
const customer = customerRouter();
const app = express(); app.use(express.json({limit: '96kb'})); app.use('/api', customer.router);
const server = await new Promise(r => { const s = app.listen(appPort, '127.0.0.1', () => r(s)); });
const O = `http://127.0.0.1:${appPort}`;
const call = async (path, {method = 'GET', body, cookie, headers = {}} = {}) => {
  const r = await fetch(O + '/api' + path, {method, redirect: 'manual', headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {cookie} : {}), ...headers}, body: body ? JSON.stringify(body) : undefined});
  let data = null; try { data = await r.json(); } catch {}
  return {status: r.status, data, location: r.headers.get('location'), cookie: (r.headers.get('set-cookie') || '').split(';')[0]};
};
const register = async n => (await call('/customer/register', {method: 'POST', body: {name: 'Mona Tester', email: `${RUN}-${n}@example.com`, phone: '01000000000', password: 'correct-horse-battery'}})).cookie;
try {
  const db = await customer.db();
  const a = await register('a'), b = await register('b');
  ok(!!a && !!b, 'two learners registered');
  const cat = await call('/customer/catalog');
  ok(cat.data?.checkoutAvailable === true && cat.data.paymentProvider === 'mpgs', 'the catalog says online checkout is available, through the bank gateway');

  const o1 = await call('/customer/orders', {method: 'POST', cookie: a, body: {plan: 'essential', term: 'monthly', language: 'English'}});
  const ref = o1.data?.reference;
  ok(o1.status === 201 && o1.data.provider === 'mpgs' && o1.data.mpgs?.sessionId === 'SESSION1' && /\/static\/checkout\/checkout\.min\.js$/.test(o1.data.mpgs.scriptUrl), 'an order opens a gateway checkout session');
  const s1 = sessions[0];
  ok(s1.apiOperation === 'INITIATE_CHECKOUT' && s1.interaction.operation === 'PURCHASE' && s1.order.id === ref && s1.order.amount === '300.00' && s1.order.currency === 'EGP' && s1.interaction.returnUrl === `${O}/api/mpgs/return?ref=${ref}` && s1.interaction.cancelUrl === `${O}/api/mpgs/return?ref=${ref}&cancel=1`, 'the session carries our order id, 300.00 EGP and the return address');
  ok(gwAuth === 'Basic ' + Buffer.from(`merchant.TESTALEX01:${PASSWORD}`).toString('base64'), 'the gateway call uses merchant.<id> basic auth');
  ok(!JSON.stringify(o1.data).includes(PASSWORD), 'the API password never reaches the browser');

  ok((await call(`/mpgs/return?ref=${ref}&cancel=1`)).location === `/#account?payment=cancelled&ref=${ref}`, 'a cancel on the gateway page comes back as cancelled');
  // A forged return (the browser claims success) pays nothing while the gateway has no captured payment.
  gwOrders.set(ref, {id: ref, status: 'AUTHORIZED', result: 'SUCCESS', amount: 300, currency: 'EGP', totalCapturedAmount: 0});
  const forged = await call(`/mpgs/return?ref=${ref}&resultIndicator=ind1`);
  ok(forged.status === 303 && forged.location === `/#account?payment=pending&ref=${ref}` && (await call('/customer/access', {cookie: a})).data.english === false, 'a return before capture is pending and gives no access, whatever the address says');

  gwOrders.set(ref, {id: ref, status: 'CAPTURED', result: 'SUCCESS', amount: 300, currency: 'EGP', totalCapturedAmount: 300, transaction: [{result: 'SUCCESS', transaction: {id: 'tx-1', type: 'PAYMENT'}}]});
  const t0 = Date.now();
  const [r1, r2] = await Promise.all([call(`/mpgs/return?ref=${ref}`), call(`/mpgs/return?ref=${ref}`)]);
  ok(r1.location === `/#account?payment=paid&ref=${ref}` && r2.location === `/#account?payment=paid&ref=${ref}`, 'after capture the return says paid (two at once)');
  const applied = Number((await db.query("SELECT count(*) AS n FROM payment_events WHERE provider = 'mpgs' AND order_ref = $1 AND outcome = 'applied'", [ref])).rows[0].n);
  const ent = (await db.query("SELECT e.expires_at FROM entitlements e JOIN orders o ON o.user_id = e.user_id WHERE o.reference = $1", [ref])).rows[0];
  const days = (Number(ent?.expires_at) - t0) / 86400000;
  ok(applied === 1 && days > 27 && days < 32 && (await call('/customer/access', {cookie: a})).data.english === true, `one applied event and one month of access (${applied}, ${days.toFixed(1)} days)`);
  const order = (await db.query('SELECT status, payment_provider, gateway_session_id, transaction_id FROM orders WHERE reference = $1', [ref])).rows[0];
  ok(order.status === 'paid' && order.payment_provider === 'mpgs' && order.gateway_session_id === 'SESSION1' && order.transaction_id === `mpgs:${ref}:tx-1`, 'the order is paid and keeps the gateway session and transaction');

  // Notifications: the secret header is required; the body only names the order (it is read back again).
  ok((await call('/mpgs/webhook', {method: 'POST', body: {order: {id: ref}}})).status === 403 && (await call('/mpgs/webhook', {method: 'POST', headers: {'x-notification-secret': 'wrong'}, body: {order: {id: ref}}})).status === 403, 'a notification without the right secret is refused');
  gwOrders.set(ref, {...gwOrders.get(ref), status: 'REFUNDED', totalRefundedAmount: 300});
  const wh = await call('/mpgs/webhook', {method: 'POST', headers: {'x-notification-secret': SECRET}, body: {order: {id: ref}, result: 'SUCCESS'}});
  ok(wh.status === 200 && (await call('/customer/access', {cookie: a})).data.english === false && (await db.query('SELECT status FROM orders WHERE reference = $1', [ref])).rows[0].status === 'refunded', 'a refund notification ends the access this order gave');

  // Wrong amount at the gateway: rejected, nothing paid.
  const o2 = await call('/customer/orders', {method: 'POST', cookie: b, body: {plan: 'essential', term: 'monthly', language: 'English'}});
  const ref2 = o2.data.reference;
  gwOrders.set(ref2, {id: ref2, status: 'CAPTURED', result: 'SUCCESS', amount: 3, currency: 'EGP', totalCapturedAmount: 3});
  const bad = await call(`/mpgs/return?ref=${ref2}`);
  const out2 = (await db.query("SELECT outcome FROM payment_events WHERE provider = 'mpgs' AND order_ref = $1", [ref2])).rows.map(r => r.outcome);
  ok(bad.location === `/#account?payment=review&ref=${ref2}` && out2.includes('rejected') && (await call('/customer/access', {cookie: b})).data.english === false, 'a captured amount that differs from our order is rejected and pays nothing');
  // A failed payment, then the learner tries again on the same session and it is captured.
  gwOrders.set(ref2, {id: ref2, status: 'FAILED', result: 'FAILURE', amount: 300, currency: 'EGP', totalCapturedAmount: 0});
  ok((await call(`/mpgs/return?ref=${ref2}`)).location === `/#account?payment=failed&ref=${ref2}`, 'a declined card is shown as failed');
  gwOrders.set(ref2, {id: ref2, status: 'CAPTURED', result: 'SUCCESS', amount: 300, currency: 'EGP', totalCapturedAmount: 300, transaction: [{result: 'SUCCESS', transaction: {id: 'tx-2', type: 'PAYMENT'}}]});
  const chk = await call(`/customer/orders/${ref2}/check`, {method: 'POST', cookie: b});
  ok(chk.status === 200 && chk.data.result === 'paid' && (await call('/customer/access', {cookie: b})).data.english === true, 'a later capture after a failure is paid (learner "check")');
  ok((await call(`/customer/orders/${ref2}/check`, {method: 'POST', cookie: a})).status === 404 && (await call(`/customer/orders/${ref2}/check`, {method: 'POST'})).status === 401, 'another learner cannot check this order; signed out is 401');
  ok((await call('/mpgs/return?ref=../../etc')).location === '/#account?payment=unknown' && (await call('/mpgs/return?ref=USL-NOSUCH1')).location === '/#account?payment=unknown&ref=USL-NOSUCH1', 'a bad or unknown order reference returns "unknown" and calls nothing');

  // A partial refund on a paid order: review, access is kept until an admin decides.
  gwOrders.set(ref2, {...gwOrders.get(ref2), status: 'PARTIALLY_REFUNDED', totalRefundedAmount: 100});
  ok((await call(`/mpgs/return?ref=${ref2}`)).location === `/#account?payment=review&ref=${ref2}` && (await call('/customer/access', {cookie: b})).data.english === true, 'a partial refund goes to review and keeps access');
  // Checkout switched off: no new checkout, Paymob keys left over do not open it, but a refund is still read.
  Object.assign(process.env, {PAYMENTS_ENABLED: 'false', PAYMOB_SECRET_KEY: 'k', PAYMOB_PUBLIC_KEY: 'k', PAYMOB_INTEGRATION_IDS: '1', PAYMOB_HMAC_SECRET: 'k'});
  ok((await call('/customer/catalog')).data.checkoutAvailable === false, 'PAYMENT_PROVIDER=mpgs with checkout off: Paymob keys never open checkout');
  gwOrders.set(ref2, {...gwOrders.get(ref2), status: 'REFUNDED', totalRefundedAmount: 300});
  ok((await call(`/mpgs/return?ref=${ref2}`)).location === `/#account?payment=refunded&ref=${ref2}` && (await call('/customer/access', {cookie: b})).data.english === false, 'with checkout off, a refund is still read and ends access');
  for (const k of ['PAYMOB_SECRET_KEY', 'PAYMOB_PUBLIC_KEY', 'PAYMOB_INTEGRATION_IDS', 'PAYMOB_HMAC_SECRET']) delete process.env[k];
  process.env.PAYMENTS_ENABLED = 'true';
  // An unpaid order cancelled at the gateway is a failed attempt, never "refunded".
  const o3 = await call('/customer/orders', {method: 'POST', cookie: b, body: {plan: 'essential', term: 'monthly', language: 'English'}});
  gwOrders.set(o3.data.reference, {id: o3.data.reference, status: 'CANCELLED', result: 'SUCCESS', amount: 300, currency: 'EGP', totalCapturedAmount: 0});
  ok((await call(`/mpgs/return?ref=${o3.data.reference}`)).location.includes('payment=failed') && (await db.query('SELECT status FROM orders WHERE reference = $1', [o3.data.reference])).rows[0].status === 'failed', 'an unpaid order cancelled at the gateway is failed, not refunded');
  // Paid and closed the tab: no return, no notification. The sweep finds the order and gives access.
  const c = await register('c');
  const o4 = await call('/customer/orders', {method: 'POST', cookie: c, body: {plan: 'essential', term: 'monthly', language: 'English'}});
  const ref4 = o4.data.reference;
  gwOrders.set(ref4, {id: ref4, status: 'CAPTURED', result: 'SUCCESS', amount: 300, currency: 'EGP', totalCapturedAmount: 300, transaction: [{result: 'SUCCESS', transaction: {id: 'tx-4', type: 'PAYMENT'}}]});
  await db.query("UPDATE orders SET created_at = now() - interval '10 minutes' WHERE reference = $1", [ref4]);
  const swept = await customer.runMpgsSweep();
  ok(swept >= 1 && (await call('/customer/access', {cookie: c})).data.english === true, `the sweep pays an order whose learner closed the tab (${swept} orders read)`);
  // A cancel while the payment is authorized (money held) never says "nothing charged".
  const o5 = await call('/customer/orders', {method: 'POST', cookie: c, body: {plan: 'plus', term: 'monthly', language: 'English'}});
  gwOrders.set(o5.data.reference, {id: o5.data.reference, status: 'AUTHORIZED', result: 'SUCCESS', amount: 450, currency: 'EGP', totalCapturedAmount: 0});
  ok((await call(`/mpgs/return?ref=${o5.data.reference}&cancel=1`)).location.includes('payment=pending'), 'cancel with an authorized payment shows pending, not "cancelled"');
  // Gateway down: no order is paid and the learner is told nothing was charged.
  await new Promise(r => gwServer.close(r));
  const down = await call('/customer/orders', {method: 'POST', cookie: a, body: {plan: 'plus', term: 'monthly', language: 'English'}});
  const downRow = (await db.query("SELECT status FROM orders WHERE user_id = (SELECT user_id FROM orders WHERE reference = $1) AND plan = 'plus'", [ref])).rows[0];
  ok(down.status === 502 && /لم يتم خصم/.test(down.data.error) && downRow?.status === 'checkout_error', 'gateway down: 502, "nothing was charged", and the order is stored as checkout_error');
} catch (e) { ok(false, 'live: ' + e.stack); }
finally {
  await new Promise(r => server.close(r)); gwServer.close?.();
  await customer.storageClose?.();
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
if (failures) { console.error(`\nMPGS tests FAILED (${failures}).`); process.exit(1); }
console.log('\nMPGS tests passed.');
process.exit(0);
