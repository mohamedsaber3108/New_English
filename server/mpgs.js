// Mastercard Payment Gateway Services (MPGS) Hosted Checkout, as issued by the acquiring bank (Bank of Alexandria).
// Flow: the server opens a checkout session (INITIATE_CHECKOUT) -> the browser loads the gateway's checkout.js and
// shows the gateway's own payment page -> the gateway returns the learner to /api/mpgs/return. The server never trusts
// the browser or a notification body: it always reads the order back from the gateway (Retrieve Order) with its own
// API password, and checks the order id, amount and currency against our order before anything is paid.
//
// Switched on only when ALL of these are set (otherwise checkout stays off, and access stays closed):
//   PAYMENTS_ENABLED=true, PAYMENT_PROVIDER=mpgs, MPGS_MERCHANT_ID, MPGS_API_PASSWORD, MPGS_GATEWAY_HOST
//   (the bank's gateway host name, for example <bank>.gateway.mastercard.com) and SITE_ORIGIN=https://...
// Optional: MPGS_API_VERSION (default 72), MPGS_MERCHANT_NAME (shown on the payment page), MPGS_WEBHOOK_SECRET (the
// notification secret from the merchant portal; without it notifications are refused and the return page is used).
// Card data never touches this server: the card form is the gateway's page (PCI scope stays with the gateway).

import {exponent} from './fx.js';

const HOST_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.mastercard\.com$/i;
const MERCHANT_RE = /^[A-Za-z0-9_-]{3,40}$/;
const REF_RE = /^USL-[A-Z0-9-]{4,20}$/;

export function mpgsConfig(env = process.env) {
  const merchantId = String(env.MPGS_MERCHANT_ID || '').trim(), password = String(env.MPGS_API_PASSWORD || ''), host = String(env.MPGS_GATEWAY_HOST || '').trim().toLowerCase();
  const version = /^\d{2,3}$/.test(String(env.MPGS_API_VERSION || '')) ? String(env.MPGS_API_VERSION) : '72';
  // Tests only: a local fake gateway. Never honoured outside NODE_ENV=test.
  const testBase = env.NODE_ENV === 'test' && env.NODE_ENV !== 'production' && /^http:\/\/127\.0\.0\.1:\d+$/.test(String(env.MPGS_TEST_BASE_URL || '')) ? env.MPGS_TEST_BASE_URL : null;
  const hostOk = HOST_RE.test(host) || (!!testBase && host === 'test.gateway.mastercard.com');
  const complete = MERCHANT_RE.test(merchantId) && password.length >= 8 && hostOk;
  const origin = String(env.SITE_ORIGIN || '').replace(/\/$/, '');
  // complete + selected: the gateway can be read (refunds, late captures) even while new checkouts are switched off.
  const readable = env.PAYMENT_PROVIDER === 'mpgs' && complete;
  const enabled = env.PAYMENTS_ENABLED === 'true' && readable && (origin.startsWith('https://') || (!!testBase && origin.startsWith('http://127.0.0.1')));
  return {enabled, readable, complete, merchantId, password, host, version, origin, base: testBase || `https://${host}`,
    merchantName: String(env.MPGS_MERCHANT_NAME || 'USAM Language').slice(0, 40), webhookSecret: String(env.MPGS_WEBHOOK_SECRET || ''),
    partial: [env.MPGS_MERCHANT_ID, env.MPGS_API_PASSWORD, env.MPGS_GATEWAY_HOST].filter(Boolean).length};
}
export const mpgsEnabled = (env = process.env) => mpgsConfig(env).enabled;
export const validRef = ref => REF_RE.test(String(ref || ''));
// The host the browser must be allowed to load checkout.js from (CSP), or null when MPGS is off.
export const mpgsCspHost = (env = process.env) => { const c = mpgsConfig(env); return c.enabled && !c.base.startsWith('http://') ? c.base : null; };

// The gateway writes amounts in whole units with the currency's own decimals; orders are kept in minor units.
const minorOf = o => o.amountMinor ?? Number(o.amount) * 100;
const toMinor = (v, currency) => Math.round(Number(v) * 10 ** exponent(currency));

export function createMpgsClient({fetchImpl = fetch} = {}) {
  async function call(cfg, method, path, body) {
    const url = `${cfg.base}/api/rest/version/${cfg.version}/merchant/${encodeURIComponent(cfg.merchantId)}${path}`;
    const auth = 'Basic ' + Buffer.from(`merchant.${cfg.merchantId}:${cfg.password}`).toString('base64');
    const res = await fetchImpl(url, {method, headers: {Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json'}, redirect: 'error', body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000)});
    let data = null; try { data = await res.json(); } catch { data = null; }
    if (!res.ok || !data || data.result === 'ERROR') throw Object.assign(Error('gateway ' + (data?.error?.cause || res.status)), {gateway: true, status: res.status,
      notFound: res.status === 404 || /\b(unable to find|not found|does not exist)\b/i.test(String(data?.error?.explanation || ''))});
    return data;
  }
  return {
    // One session per order: our order's exact amount and currency.
    async initiateCheckout(cfg, {reference, amountMinor, currency = 'EGP', description}) {
      const data = await call(cfg, 'POST', '/session', {
        apiOperation: 'INITIATE_CHECKOUT',
        interaction: {operation: 'PURCHASE', returnUrl: `${cfg.origin}/api/mpgs/return?ref=${encodeURIComponent(reference)}`,
          cancelUrl: `${cfg.origin}/api/mpgs/return?ref=${encodeURIComponent(reference)}&cancel=1`, timeoutUrl: `${cfg.origin}/api/mpgs/return?ref=${encodeURIComponent(reference)}&cancel=1`, merchant: {name: cfg.merchantName}, displayControl: {billingAddress: 'HIDE', shipping: 'HIDE'}},
        order: {id: reference, amount: (amountMinor / 10 ** exponent(currency)).toFixed(exponent(currency)), currency, description: String(description || '').slice(0, 120)},
      });
      if (!data.session?.id || !data.successIndicator) throw Object.assign(Error('gateway: no session'), {gateway: true});
      return {sessionId: String(data.session.id), successIndicator: String(data.successIndicator)};
    },
    async retrieveOrder(cfg, reference) { return call(cfg, 'GET', `/order/${encodeURIComponent(reference)}`); },
  };
}

// Reads a Retrieve Order response into one state, and checks it belongs to our order (id, amount, currency).
// state: success (captured in full) | refunded (refunded in full, or a chargeback) | failed (no money taken) |
// review (money moved in a way we do not grant or revoke by ourselves: partial refund, dispute, partial or different
// capture; an admin decides) | pending (nothing final yet, e.g. authorized only).
export function mpgsOrderState(o, order) {
  const status = String(o?.status || '').toUpperCase(), result = String(o?.result || '').toUpperCase();
  const currency = order.currency || 'EGP', money = v => toMinor(v, currency), amount = minorOf(order), refundedTotal = Number(o?.totalRefundedAmount || 0), capturedTotal = Number(o?.totalCapturedAmount || 0);
  const idOk = String(o?.id || '') === order.reference, currencyOk = String(o?.currency || '') === currency;
  const amountOk = money(o?.amount) === amount && currencyOk;
  let state;
  if (status === 'CHARGEBACK' || (refundedTotal > 0 && money(refundedTotal) === amount) || (status === 'REFUNDED' && refundedTotal === 0 && capturedTotal > 0)) state = 'refunded';
  else if (refundedTotal > 0 || ['PARTIALLY_REFUNDED', 'DISPUTED', 'EXCESSIVELY_REFUNDED', 'REFUND_REQUESTED', 'PARTIALLY_CAPTURED'].includes(status)) state = 'review';
  else if (status === 'CAPTURED' && money(capturedTotal) === amount) state = amountOk ? 'success' : 'review';
  else if (capturedTotal > 0) state = 'review'; // money captured but not exactly our order
  else if (['FAILED', 'DECLINED', 'AUTHENTICATION_UNSUCCESSFUL', 'EXPIRED', 'CANCELLED', 'VOIDED', 'REVERSED'].includes(status) || result === 'FAILURE') state = 'failed';
  else state = 'pending';
  const txns = Array.isArray(o?.transaction) ? o.transaction : [];
  const txn = txns.filter(t => String(t?.result || '').toUpperCase() === 'SUCCESS' && ['PAYMENT', 'CAPTURE', 'PAY'].includes(String(t?.transaction?.type || '').toUpperCase())).map(t => String(t.transaction.id || '')).filter(Boolean).pop() || 'order';
  return {state, valid: idOk && currencyOk /* success also needs the exact amount, above */, transactionId: `mpgs:${order.reference}:${txn}`.slice(0, 120), status};
}
