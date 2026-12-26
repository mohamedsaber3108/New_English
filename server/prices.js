// ADM-14 / FEA-21 / O19-10.3: the price book (migration 008, repo.priceBook) is the only source of prices. Checkout
// and GET /api/customer/catalog read it; the console changes it (prices.write, step-up, reason, audit). An order
// copies its amount when it is created, so a later change never alters an existing order.
// Two typed price lists: EGP (Egypt) and USD (everywhere else; other currencies are worked out from USD in server/fx.js).
import {BUILTIN_PLANS, planIds} from './catalog.js';
export const PLANS = BUILTIN_PLANS;
export const TERMS = ['monthly', 'yearly'];
export const CURRENCY = 'EGP';
export const multiCurrencyOn = (env = process.env) => env.MULTI_CURRENCY === 'on';
// Sold once, not a plan. Their price is a price-book row with term 'once'.
export const PRODUCTS = {
  'topup-3000': {kind: 'topup', messages: 3000, days: 90, name: {ar: '3,000 رسالة للمدرب، صالحة 90 يوم', en: '3,000 coach messages, valid 90 days'}},
};
// "Use the 2026 prices" in the Plans screen (minor units: piastres and cents). Written only when the owner presses it.
export const PRICES_2026 = [
  ['essential', 'monthly', 'EGP', 29900], ['essential', 'yearly', 'EGP', 299000], ['plus', 'monthly', 'EGP', 44900], ['plus', 'yearly', 'EGP', 449000],
  ['essential', 'monthly', 'USD', 599], ['essential', 'yearly', 'USD', 5990], ['plus', 'monthly', 'USD', 899], ['plus', 'yearly', 'USD', 8990],
  ['topup-3000', 'once', 'EGP', 9900], ['topup-3000', 'once', 'USD', 199],
].map(([plan, term, currency, amountMinor]) => ({plan, term, currency, amountMinor}));

// {essential: {monthly: 300, yearly: 3000}, plus: {...}} in whole pounds (orders.amount is whole EGP), plus the EGP plan
// rows; book[currency][id][term] holds every price in minor units.
export async function currentPrices(q, repo, at) {
  const all = await repo.priceBook.current(q, at), plans = planIds();
  const rows = all.filter(r => r.currency === CURRENCY && plans.includes(r.plan) && TERMS.includes(r.term));
  const prices = {}, book = {EGP: {}, USD: {}};
  for (const r of rows) (prices[r.plan] ||= {})[r.term] = r.amountMinor / 100;
  for (const r of all) if (book[r.currency]) (book[r.currency][r.plan] ||= {})[r.term] = r.amountMinor;
  return {prices, rows, all, book};
}
export const priceOf = (book, currency, id, term) => Object.hasOwn(book[currency], id) && Object.hasOwn(book[currency][id], term) ? book[currency][id][term] : null;

// Validates a price change from the console. Throws {status: 400} on bad input.
// EGP: whole pounds only (amountMinor a multiple of 100). USD: any number of cents, only with MULTI_CURRENCY=on.
export function parsePriceChange(body = {}, now = Date.now()) {
  const bad = msg => Object.assign(Error(msg), {status: 400});
  const plan = String(body.plan || ''), term = String(body.term || ''), currency = String(body.currency || CURRENCY);
  const product = Object.hasOwn(PRODUCTS, plan);
  if (product ? term !== 'once' : !planIds().includes(plan) || !TERMS.includes(term)) throw bad('Choose a plan and a term (monthly or yearly), or a one-time product.');
  if (currency !== CURRENCY && !(currency === 'USD' && multiCurrencyOn())) throw bad('Only EGP prices are supported.');
  const amountMinor = body.amountMinor;
  if (typeof amountMinor !== 'number' || !Number.isInteger(amountMinor) || amountMinor < (currency === 'USD' ? 50 : 100) || amountMinor > 10000000 || (currency === CURRENCY && amountMinor % 100 !== 0))
    throw bad(currency === CURRENCY ? 'The price must be whole pounds, in piastres (e.g. 30000 = EGP 300), between EGP 1 and EGP 100,000.' : 'The price must be in cents (e.g. 599 = USD 5.99), at least USD 0.50.');
  return {plan, term, currency, amountMinor, effectiveFrom: startDate(body.effectiveFrom, now)};
}
// "Now" or a later date, as an ISO time.
export function startDate(value, now = Date.now()) {
  const bad = msg => Object.assign(Error(msg), {status: 400});
  const at = value == null || value === '' ? now : Date.parse(value);
  if (!Number.isFinite(at)) throw bad('The effective date is not a valid date.');
  if (at < now - 60000) throw bad('A price cannot take effect in the past; use now or a later time.');
  return new Date(Math.max(at, now)).toISOString();
}
