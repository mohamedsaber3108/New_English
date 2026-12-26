// Step 1.3: USD is the base; EGP is its own list. A local fake rate server; no outside call.
import http from 'node:http';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {roundPrice, fxState, quote, loadQuoting, publicPrices, fetchRates, egpDrift, fxAlertCount, MAX_BELOW, STALE_DAYS} from '../server/fx.js';
import {PRICES_2026, parsePriceChange} from '../server/prices.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
process.env.MULTI_CURRENCY = 'on';
const now = Date.now(), DAY = 86400000, db = await createDb({databaseUrl: '', dataDir: 'memory://'}), getDb = async () => db;
let rates = {INR: 90, PKR: 280, BDT: 120, NGN: 1500, IDR: 16200, SAR: 3.75, AED: 3.67, KWD: 0.307, QAR: 3.64, JOD: 0.709, MAD: 9.2, EUR: 0.86, GBP: 0.75, EGP: 54, USD: 1}, base = 'USD';
const srv = http.createServer((_q, r) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({result: 'success', base_code: base, rates})); });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/`, get = at => fetchRates({db: getDb, repo, url, now: at});
let n = 0; const price = (p, at = now - 1000) => repo.priceBook.add(db, {id: 'p' + n++, ...p, effectiveFrom: new Date(at).toISOString(), createdBy: 'a', reason: 'test'});
for (const p of PRICES_2026) await price(p);
const inr = async (country = 'IN', id = 'essential', term = 'monthly') => quote({...await loadQuoting(db, repo), country, id, term});

console.log('-- before any rate: USD only');
ok((await inr()).shown.currency === 'USD' && (await inr()).chargedMinor === 599, 'without a rate India sees USD 5.99');
ok((await get(now)).saved.length === 14, 'the daily read stores the listed currencies and the pound');

console.log('-- worked out from USD, never from EGP');
let q = await inr();
ok(q.shown.currency === 'INR' && q.shown.amountMinor === 53900 && q.chargedIn === 'USD' && q.chargedMinor === 599 && q.about === true, 'India: about INR 539 for USD 5.99, charged in USD');
await price({plan: 'essential', term: 'monthly', currency: 'EGP', amountMinor: 100}, now);
ok((await inr()).shown.amountMinor === 53900, 'an EGP price of 1 changes nothing for India');
const eg = await inr('EG');
ok(eg.shown.currency === 'EGP' && eg.chargedMinor === 100 && eg.usdMinor === null && eg.rate === null, 'Egypt pays the typed EGP price, with no conversion');
ok(eg.taxPercent === 14 && eg.taxMinor === 12, 'the Egyptian price holds 14% VAT inside it');

console.log('-- rounding');
ok(roundPrice(22.46, 'end99') === 21.99 && roundPrice(5.15, 'end99') === 4.99 + 1 && roundPrice(539.1, 'nearest9') === 539 && roundPrice(8985, 'nearest100') === 9000 && roundPrice(97038, 'nearest1000') === 97000 && roundPrice(1.839, 'tenth9') === 1.79 + 0, 'each rule gives the nearest friendly price');
let low = 0; for (const rule of ['end99', 'tenth9', 'nearest9', 'nearest100', 'nearest1000']) for (let x = 0.5; x < 200000; x = x * 1.07 + 0.01) if (roundPrice(x, rule) < x * (1 - MAX_BELOW) - 0.001) low++;
ok(low === 0, 'no rule goes more than 3% below the exact conversion');
const owners = {IN: 549, PK: 1699}; for (const [c, v] of Object.entries(owners)) { const a = (await inr(c)).shown.amountMinor / 100, off = Math.abs(a / v - 1); if (off > 0.15) console.log(`  NOTE: ${c} is ${Math.round(off * 100)}% away from the owner's sheet (${a} against ${v})`); }

console.log('-- jumps, stale rates, manual rate');
rates = {...rates, INR: 101, EGP: 63};
const second = await get(now + DAY);
ok(second.refused.join() === 'INR,EGP' && (await fxState(db, now + DAY)).currencies.find(c => c.code === 'INR').use.rate === 90, 'a move of more than 10% is refused and the last good rate stays');
ok((await fxAlertCount(db, repo)).fx_jump === 2, 'the owner gets an alert');
rates = {...rates, EGP: 59}; await get(now + 2 * DAY); rates = {...rates, EGP: 63.5}; await get(now + 3 * DAY);
ok(Math.abs(await egpDrift(db)) > 0.15 && (await fxAlertCount(db, repo)).egp_review === 1, 'a pound that moved more than 15% asks the owner to review the EGP prices');
ok((await fxState(db, now + (STALE_DAYS + 1) * DAY)).currencies.find(c => c.code === 'INR').use === null, 'a rate older than 7 days is not used');
base = 'EUR'; ok((await get(now + 4 * DAY)).ok === false, 'a table that is not based on USD is refused'); base = 'USD';
await db.query("UPDATE currencies SET manual_rate = 100 WHERE code = 'INR'");
ok((await inr()).shown.amountMinor === 59900, 'a manual rate always wins');
await db.query("UPDATE currencies SET charge = true WHERE code = 'INR'");
q = await inr(); ok(q.chargedIn === 'INR' && q.chargedMinor === 59900 && q.about === false && q.usdMinor === 599, 'with "charge" on, the local amount is charged');
await db.query("UPDATE currencies SET enabled = false WHERE code = 'INR'"); ok((await inr()).shown.currency === 'USD', 'a currency switched off shows USD');
await db.query("INSERT INTO tax_rates (country, percent, included, enabled) VALUES ('GB', 20, false, true)");
q = await inr('GB'); ok(q.chargedMinor === 599 + 120 && q.taxMinor === 120, 'a tax that is not inside the price is added, only where the owner turned it on');

console.log('-- the public answer');
const pub = await publicPrices(db, repo, ['essential', 'plus'], 'SA');
ok(pub.items.length === 5 && pub.items[0].shown.currency === 'SAR' && pub.attribution && pub.rateDate && !/"rate"|per_usd/.test(JSON.stringify(pub)), 'our prices, the date and the attribution, never the rate');
ok((await publicPrices(db, repo, ['essential'], 'US')).attribution === null, 'no attribution where no rate is used');
process.env.MULTI_CURRENCY = 'off';
ok((await publicPrices(db, repo, ['essential'], 'IN')).items.every(i => i.chargedIn === 'EGP'), 'switch off: EGP only');
let refused = false; try { parsePriceChange({plan: 'plus', term: 'monthly', currency: 'USD', amountMinor: 899}); } catch { refused = true; } ok(refused, 'switch off: a USD price is refused');
srv.close(); await db.close();
if (failures) { console.error(failures, 'failure(s)'); process.exit(1); }
console.log('currencies: all passed');
