// ADM-14 / FEA-21 / O19-10.3: the price book (migration 008, repo.priceBook) is the only source of prices. Checkout
// and GET /api/customer/catalog read it; the console changes it (prices.write, step-up, reason, audit). An order
// copies its amount when it is created, so a later change never alters an existing order.
export const PLANS = ['essential', 'plus'];
export const TERMS = ['monthly', 'yearly'];
export const CURRENCY = 'EGP';

// {essential: {monthly: 300, yearly: 3000}, plus: {...}} in whole pounds (orders.amount is whole EGP), plus the rows.
export async function currentPrices(q, repo, at) {
  const rows = (await repo.priceBook.current(q, at)).filter(r => r.currency === CURRENCY);
  const prices = {};
  for (const r of rows) if (PLANS.includes(r.plan) && TERMS.includes(r.term)) (prices[r.plan] ||= {})[r.term] = r.amountMinor / 100;
  return {prices, rows};
}

// Validates a price change from the console. Throws {status: 400} on bad input.
// shortcut: whole pounds only (amountMinor a multiple of 100), because orders.amount is an integer in EGP; allow
// piastres when orders store minor units.
export function parsePriceChange(body = {}, now = Date.now()) {
  const bad = msg => Object.assign(Error(msg), {status: 400});
  const plan = String(body.plan || ''), term = String(body.term || ''), currency = String(body.currency || CURRENCY);
  if (!PLANS.includes(plan) || !TERMS.includes(term)) throw bad('Choose a plan (essential or plus) and a term (monthly or yearly).');
  if (currency !== CURRENCY) throw bad('Only EGP prices are supported.');
  const amountMinor = body.amountMinor;
  if (typeof amountMinor !== 'number' || !Number.isInteger(amountMinor) || amountMinor < 100 || amountMinor > 10000000 || amountMinor % 100 !== 0) throw bad('The price must be whole pounds, in piastres (e.g. 30000 = EGP 300), between EGP 1 and EGP 100,000.');
  const at = body.effectiveFrom == null || body.effectiveFrom === '' ? now : Date.parse(body.effectiveFrom);
  if (!Number.isFinite(at)) throw bad('The effective date is not a valid date.');
  if (at < now - 60000) throw bad('A price cannot take effect in the past; use now or a later time.');
  return {plan, term, currency, amountMinor, effectiveFrom: new Date(Math.max(at, now)).toISOString()};
}
