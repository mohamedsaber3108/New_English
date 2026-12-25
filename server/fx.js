// Step 1.3: USD is the base. Egypt has its own typed EGP list, which is never converted in either direction. Every other
// currency is worked out from the USD price: USD x rate, then that currency's rounding rule. MULTI_CURRENCY=on; off
// means EGP only, as before. Rates come once a day from FX_SOURCE_URL. The rate table itself is never sent to a
// browser (the source's terms do not allow passing it on): only our own prices, their date and the attribution.
import {multiCurrencyOn, priceOf, currentPrices, PRODUCTS, TERMS} from './prices.js';
import {log} from './observability.js';
import {exponent, roundPrice, ROUNDINGS, MAX_BELOW} from '../client/src/money.js';
export {exponent, roundPrice, ROUNDINGS, MAX_BELOW}; // the table's `decimals` is only how many digits we show

const DAY = 86400000;
export const MAX_JUMP = 0.10, STALE_DAYS = 7, EGP_REVIEW = 0.15, FX_ALERT = 'fx:alert', FX_CHECKED = 'fx:checked';
export const ATTRIBUTION = {text: 'Rates By Exchange Rate API', url: 'https://www.exchangerate-api.com'};
const EURO = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'];
const COUNTRY = {EG: 'EGP', US: 'USD', SA: 'SAR', AE: 'AED', KW: 'KWD', QA: 'QAR', JO: 'JOD', MA: 'MAD', GB: 'GBP', IN: 'INR', PK: 'PKR', BD: 'BDT', NG: 'NGN', ID: 'IDR', ...Object.fromEntries(EURO.map(c => [c, 'EUR']))};
export const currencyOfCountry = c => Object.hasOwn(COUNTRY, c) ? COUNTRY[c] : 'USD';
export const cleanCountry = v => /^[A-Za-z]{2}$/.test(String(v || '')) ? String(v).toUpperCase() : 'EG';

export async function fxState(q, now = Date.now()) {
  const currencies = (await q.query('SELECT * FROM currencies ORDER BY code')).rows.map(r => ({code: r.code, name: {en: r.name_en, ar: r.name_ar}, symbol: r.symbol, decimals: Number(r.decimals), rounding: r.rounding,
    enabled: r.enabled, charge: r.charge, manualRate: r.manual_rate == null ? null : Number(r.manual_rate), updatedBy: r.updated_by, updatedAt: new Date(r.updated_at).toISOString()}));
  const latest = Object.fromEntries((await q.query('SELECT DISTINCT ON (currency) currency, per_usd, source, fetched_at FROM fx_rates ORDER BY currency, fetched_at DESC')).rows
    .map(r => [r.currency, {rate: Number(r.per_usd), source: r.source, at: new Date(r.fetched_at).toISOString()}]));
  for (const c of currencies) {
    const l = latest[c.code];
    c.lastRate = l?.rate ?? null; c.lastAt = l?.at ?? null;
    c.use = c.manualRate ? {rate: c.manualRate, at: c.updatedAt, manual: true} : l && now - Date.parse(l.at) <= STALE_DAYS * DAY ? {rate: l.rate, at: l.at, manual: false} : null;
  }
  return {currencies, latest};
}

// One price for one country. chargedIn is what the bank takes: EGP in Egypt; elsewhere USD, or the local currency only
// when the owner switched its "charge" on. null = no price is typed for this item.
export function quote({book, state, taxes = [], country, id, term}) {
  const egypt = country === 'EG', baseMinor = priceOf(book, egypt ? 'EGP' : 'USD', id, term);
  if (!baseMinor) return null;
  const code = egypt ? 'EGP' : currencyOfCountry(country), cur = egypt ? null : state?.currencies.find(c => c.code === code && c.enabled && c.use);
  const show = cur ? {currency: code, amountMinor: Math.round(roundPrice(baseMinor / 100 * cur.use.rate, cur.rounding) * 10 ** exponent(code)), symbol: cur.symbol, decimals: cur.decimals}
    : {currency: egypt ? 'EGP' : 'USD', amountMinor: baseMinor, symbol: egypt ? 'EGP' : '$', decimals: egypt ? 0 : 2};
  const local = !!cur?.charge, net = local ? show.amountMinor : baseMinor, tax = taxes.find(t => t.country === country && t.enabled);
  const taxMinor = !tax ? 0 : tax.included ? net - Math.round(net / (1 + tax.percent / 100)) : Math.round(net * tax.percent / 100);
  return {id, term, country, shown: show, usdMinor: egypt ? null : baseMinor, about: !!cur && !local, chargedIn: local ? code : egypt ? 'EGP' : 'USD',
    chargedMinor: net + (tax && !tax.included ? taxMinor : 0), taxMinor: tax ? taxMinor : null, taxPercent: tax ? tax.percent : null, taxIncluded: tax ? tax.included : null,
    rate: cur ? cur.use.rate : null, rateAt: cur ? cur.use.at : null};
}
export async function loadQuoting(q, repo) {
  const {book} = await currentPrices(q, repo);
  const taxes = (await q.query('SELECT * FROM tax_rates')).rows.map(r => ({country: r.country, percent: Number(r.percent), included: r.included, enabled: r.enabled}));
  return {book, taxes, state: multiCurrencyOn() ? await fxState(q) : null};
}
// GET /api/customer/prices: no rate leaves the server.
export async function publicPrices(q, repo, plans, country) {
  const c = multiCurrencyOn() ? country : 'EG', ctx = await loadQuoting(q, repo), items = [];
  for (const [id, terms] of [...plans.map(p => [p, TERMS]), ...Object.keys(PRODUCTS).map(p => [p, ['once']])]) for (const term of terms) {
    const r = quote({...ctx, country: c, id, term});
    if (r) { const {rate, rateAt, ...rest} = r; items.push(Object.hasOwn(PRODUCTS, id) ? {...rest, name: PRODUCTS[id].name} : rest); }
  }
  const cur = ctx.state?.currencies.find(x => x.code === currencyOfCountry(c)), converted = items.some(i => !['EGP', 'USD'].includes(i.shown.currency));
  return {country: c, multiCurrency: multiCurrencyOn(), items, rateDate: converted ? cur.use.at.slice(0, 10) : null, attribution: converted && !cur.use.manual ? ATTRIBUTION : null,
    countries: multiCurrencyOn() ? Object.keys(COUNTRY) : ['EG']};
}

// ---- the daily fetch ----
export async function fetchRates({db, repo, url = process.env.FX_SOURCE_URL, fetchImpl = fetch, now = Date.now()}) {
  if (!url) return {ok: false, reason: 'no source'};
  let data; try { const r = await fetchImpl(url, {headers: {Accept: 'application/json'}, redirect: 'error', signal: AbortSignal.timeout(15000)}); data = r.ok ? await r.json() : null; } catch { data = null; }
  const d = await db();
  if (!data?.rates || typeof data.rates !== 'object' || (data.base_code || data.base) !== 'USD') { log('warn', 'exchange rates not read'); return {ok: false, reason: 'unreadable'}; }
  const {currencies, latest} = await fxState(d, now), saved = [], refused = [];
  // EGP is kept only to warn the owner that the pound moved; no price is ever worked out from it.
  for (const code of [...currencies.map(c => c.code), 'EGP']) {
    const rate = Number(data.rates[code]), last = latest[code];
    if (!(rate > 0) || !Number.isFinite(rate)) continue;
    if (last && now - Date.parse(last.at) <= STALE_DAYS * DAY && Math.abs(rate / last.rate - 1) > MAX_JUMP) { refused.push(code); continue; }
    await d.query('INSERT INTO fx_rates (currency, per_usd, source, fetched_at) VALUES ($1,$2,$3,$4)', [code, rate, new URL(url).hostname, new Date(now).toISOString()]); saved.push(code);
  }
  await repo.meta.set(d, FX_ALERT, {refused, at: new Date(now).toISOString()});
  if (refused.length) log('warn', 'exchange rate moved more than 10%; the last good rate stays', {currencies: refused.join(',')});
  return {ok: true, saved, refused};
}
// How far the pound moved since the EGP prices were last typed (null = not known yet).
export async function egpDrift(q) {
  const since = (await q.query("SELECT max(created_at) AS at FROM price_book WHERE currency = 'EGP'")).rows[0]?.at;
  if (!since) return null;
  const then = (await q.query("SELECT per_usd FROM fx_rates WHERE currency = 'EGP' ORDER BY abs(extract(epoch FROM fetched_at - $1::timestamptz)) LIMIT 1", [since])).rows[0], last = (await q.query("SELECT per_usd FROM fx_rates WHERE currency = 'EGP' ORDER BY fetched_at DESC LIMIT 1")).rows[0];
  return then && last ? Number(last.per_usd) / Number(then.per_usd) - 1 : null;
}
export async function fxAlertCount(q, repo) {
  if (!multiCurrencyOn()) return {fx_jump: 0, egp_review: 0};
  return {fx_jump: (await repo.meta.get(q, FX_ALERT))?.refused?.length || 0, egp_review: Math.abs(await egpDrift(q) || 0) > EGP_REVIEW ? 1 : 0};
}
// Every hour: fetch when the last try is a day old. The time is kept in meta, so a restart or a second instance does not fetch again.
export function startFx({db, repo, everyMs = 3600000}) {
  if (!multiCurrencyOn() || !process.env.FX_SOURCE_URL) return () => {};
  const tick = async () => { try { const d = await db(), last = (await repo.meta.get(d, FX_CHECKED))?.at; if (last && Date.now() - Date.parse(last) < DAY - 600000) return; await repo.meta.set(d, FX_CHECKED, {at: new Date().toISOString()}); await fetchRates({db, repo}); } catch (e) { log('warn', 'exchange rate check failed', {error: e.message}); } };
  const first = setTimeout(tick, 5000), t = setInterval(tick, everyMs); first.unref(); t.unref();
  return () => { clearTimeout(first); clearInterval(t); };
}

export function parseCurrency(code, body, current) {
  const bad = m => Object.assign(Error(m), {status: 400}), out = {...current};
  if (!current) throw Object.assign(Error('Currency not found.'), {status: 404});
  for (const k of ['enabled', 'charge']) if (body[k] !== undefined) { if (typeof body[k] !== 'boolean') throw bad(`${k} is true or false.`); out[k] = body[k]; }
  if (body.rounding !== undefined) { if (!ROUNDINGS.includes(body.rounding)) throw bad('Choose a rounding rule from the list.'); out.rounding = body.rounding; }
  if (body.manualRate !== undefined) { const r = body.manualRate === null ? null : Number(body.manualRate); if (r !== null && !(r > 0 && r < 1e7)) throw bad('The manual rate is a number above 0, or empty.'); out.manualRate = r; }
  return out;
}
