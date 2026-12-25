// ADM-14 / FEA-21 / O19-10.3 price book. Money: prices are data (migration 008), checkout and the catalog read it,
// an order keeps the amount it was created with, and only prices.write (owner by default) can change a price, with
// step-up, a reason and an audit entry. Payments stay off (no Paymob keys in this test).
import {spawn} from 'node:child_process';
import {readClient} from './i18n-source.mjs';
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
  ok(refused === 3, 'the table refuses part pounds, zero and negative prices; USD cents are allowed (step 1.3)');
  await db.query("INSERT INTO price_book (id, plan, term, currency, amount_minor, effective_from, reason) VALUES ('eur','plus','monthly','EUR',100,now(),'x')").then(() => ok(false, 'EUR was accepted'), () => ok(true, 'only EGP and USD are typed'));
  await repo.priceBook.add(db, {id: 'later', plan: 'plus', term: 'monthly', currency: 'EGP', amountMinor: 50000, effectiveFrom: new Date(Date.now() + 86400000).toISOString(), createdBy: 'a1', reason: 'next month'});
  ok((await currentPrices(db, repo)).prices.plus.monthly === 450 && (await currentPrices(db, repo, new Date(Date.now() + 2 * 86400000).toISOString())).prices.plus.monthly === 500, 'a future price is not in force until its effective date');
  await db.tx(q => repo.users.create(q, {id: 'u-down', email: 'down@example.com', name: 'Down Tester', password: 'x'}));
  await repo.orders.create(db, {reference: 'USL-DOWN', userId: 'u-down', language: 'English', plan: 'essential', term: 'monthly', amount: 320, status: 'pending_contact', createdAt: new Date().toISOString()});
  await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/008_price_book.down.sql', import.meta.url), 'utf8')));
  ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'price_book'")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '008_price_book.sql'")).rows.length === 0, 'the down file removes the table and the migration record');
  ok((await repo.orders.byRef(db, 'USL-DOWN'))?.amount === 320, 'the down file keeps orders and their amounts (an order at 320 stays 320)');
  await db.close();
}

console.log('-- validation');
const now = Date.now(), bad = body => { try { parsePriceChange(body, now); return false; } catch (e) { return e.status === 400; } };
ok(JSON.stringify(parsePriceChange({plan: 'plus', term: 'yearly', amountMinor: 480000}, now)) === JSON.stringify({plan: 'plus', term: 'yearly', currency: 'EGP', amountMinor: 480000, effectiveFrom: new Date(now).toISOString()}), 'a valid change takes effect now by default');
ok([{plan: 'gold', term: 'monthly', amountMinor: 100}, {plan: 'plus', term: 'weekly', amountMinor: 100}, {plan: 'plus', term: 'monthly', amountMinor: 30050}, {plan: 'plus', term: 'monthly', amountMinor: '300'}, {plan: 'plus', term: 'monthly', amountMinor: 0},
  {plan: 'plus', term: 'monthly', amountMinor: 100, currency: 'USD'}, {plan: 'plus', term: 'monthly', amountMinor: 100, effectiveFrom: 'soon'}, {plan: 'plus', term: 'monthly', amountMinor: 100, effectiveFrom: new Date(now - 86400000).toISOString()}].every(bad), 'bad plan, term, part pounds, text, zero, currency, date or a past date -> 400');

console.log('-- saving text from the book');
{
  const {yearlySaving, monthsSaved, savingText, toggleSaving} = await import('../client/src/pricing.js');
  ok(yearlySaving(300, 3000) === 600 && monthsSaved(300, 3000) === 2 && savingText(300, 3000) === 'شهران توفير', '300/3000: saves 600 = two whole months ("شهران توفير")');
  ok(yearlySaving(320, 3000) === 840 && monthsSaved(320, 3000) === 0 && savingText(320, 3000) === 'توفير 840 جنيه' && !/شهر/.test(savingText(320, 3000)), '320/3000: no "two months" claim; the amount saved is shown instead');
  ok(savingText(300, 3600) === '' && savingText(300, 4000) === '' && savingText(undefined, 3000) === '' && monthsSaved(300, 3300) === 1 && savingText(300, 3300) === 'شهر توفير', 'no saving -> no claim; one month -> "شهر توفير"');
  ok(toggleSaving({essential: {monthly: 300, yearly: 3000}, plus: {monthly: 450, yearly: 4500}}) === 'شهران توفير' && toggleSaving({essential: {monthly: 320, yearly: 3000}, plus: {monthly: 450, yearly: 4500}}) === '' && toggleSaving(null) === '', 'the yearly toggle claims months only when every plan saves the same whole months');
}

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
  const keys = [['constructor', 'length'], ['__proto__', 'x'], ['toString', 'valueOf'], ['essential', 'constructor'], ['gold', 'monthly']];
  const keyAnswers = [];
  for (const [plan, term] of keys) keyAnswers.push((await call('/customer/orders', {method: 'POST', cookie: learner, body: {plan, term, language: 'English'}})).status);
  ok(keyAnswers.every(s => s === 400) && (await call('/customer/orders', {cookie: learner})).data.orders.length === 1, `prototype names and unknown plans -> 400, no order (${keyAnswers.join(', ')})`);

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
  // the learner saw 300 before the change: confirming 300 now gets 409 with the price that would be charged
  const countOrders = async () => (await call('/customer/orders', {cookie: learner})).data.orders.length;
  const n0 = await countOrders();
  const stale = await call('/customer/orders', {method: 'POST', cookie: learner, body: {plan: 'essential', term: 'monthly', language: 'English', expectedAmount: 300}});
  ok(stale.status === 409 && stale.data.amount === 320 && /320/.test(stale.data.error) && await countOrders() === n0, 'confirming the old price (300) -> 409 with the current price (320); no order');
  const confirmed = await call('/customer/orders', {method: 'POST', cookie: learner, body: {plan: 'essential', term: 'monthly', language: 'English', expectedAmount: 320}});
  ok(confirmed.status === 201 && await countOrders() === n0 + 1, 'confirming the shown price (320) creates the order');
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

console.log('-- price book missing a row, or unreadable');
for (const kind of ['missing-row', 'unreadable']) {
  const d2 = await mkdtemp(join(tmpdir(), 'usam-prices-' + kind + '-')), data = join(d2, 'pglite');
  const p2 = await freePort(), o2 = `http://127.0.0.1:${p2}`;
  {
    const db = await createDb({databaseUrl: '', dataDir: data});
    if (kind === 'missing-row') await db.query("DELETE FROM price_book WHERE id = 'seed-plus-yearly'");
    else await db.query('DROP TABLE price_book'); // simulates an unreadable price book (the migration stays recorded)
    await db.close();
  }
  const env2 = {...env, PORT: String(p2), PGLITE_DATA_DIR: data, CUSTOMER_DB_FILE: join(d2, 'db.json'), RATE_LIMIT_PREFIX: RUN + kind};
  let c2;
  const call2 = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o2 + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let j = {}; try { j = await r.json(); } catch {} return {status: r.status, data: j, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  try {
    c2 = spawn(process.execPath, ['server/index.js'], {env: env2, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o2 + '/api/health')).ok) break; } catch {} await sleep(100); }
    const me = (await call2('/customer/register', {method: 'POST', body: {name: 'Outage Tester', email: `outage-${kind}-${RUN}@example.com`, phone: '01000000000', password: PW}})).cookie;
    const cat = await call2('/customer/catalog');
    const plusYearly = await call2('/customer/orders', {method: 'POST', cookie: me, body: {plan: 'plus', term: 'yearly', language: 'English'}});
    if (kind === 'missing-row') {
      ok(cat.status === 200 && cat.data.pricesAvailable === true && cat.data.prices.plus.yearly === undefined && cat.data.prices.essential.monthly === 300, 'missing row: the catalog has the other prices and no plus/yearly');
      ok(plusYearly.status === 503 && !/الإنجليزية فقط/.test(plusYearly.data.error), 'missing row: ordering plus/yearly -> 503 (not the 400 "English only")');
      ok((await call2('/customer/orders', {method: 'POST', cookie: me, body: {plan: 'essential', term: 'monthly', language: 'English'}})).status === 201, 'missing row: the other plans can still be ordered');
    } else {
      ok(cat.status === 200 && cat.data.prices === null && cat.data.pricesAvailable === false && cat.data.accessEnforced === true && cat.data.checkoutAvailable === false, 'unreadable book: the catalog answers 200 with prices null, pricesAvailable false; access enforcement and checkout flags still correct');
      ok(plusYearly.status === 503, 'unreadable book: order creation answers 503');
      const who = await call2('/customer/me', {cookie: me});
      ok(who.status === 200 && who.data.user?.email === `outage-${kind}-${RUN}@example.com`, 'unreadable book: the learner stays signed in (/customer/me works)');
    }
    ok((await call2('/customer/orders', {cookie: me})).data.orders.every(x => x.plan !== 'plus' || x.term !== 'yearly'), `${kind}: no plus/yearly order was created`);
  } catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
  finally { if (c2) await stopServer(c2); await rm(d2, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); }
}

console.log('-- client');
{
  const custSrc = await readClient('Customer.jsx'), mainSrc = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
  ok(/Promise\.all\(\[customerApi\('me'\),customerApi\('orders'\)\]\)/.test(custSrc) && !/Promise\.all\([^)]*catalog/.test(custSrc), 'the account page fetches the catalog on its own (a price-book problem cannot sign the learner out)');
  ok(/catch\(\(\)=>setCatalog\(c=>\(\{\.\.\.c,accessEnforced:true,pricesAvailable:false\}\)\)\)/.test(mainSrc), 'main.jsx: a catalog error keeps access enforcement on (fail closed)');
  ok(/expectedAmount/.test(custSrc) && /تأكيد بمبلغ/.test(custSrc) && /err\.status===409\)loadCatalog\(\)/.test(custSrc), 'the confirm step shows the amount from the server, sends it as expectedAmount, and reloads the price on 409');
  ok(/disabled=\{!!busy\|\|p\[term\]==null\}/.test(custSrc) && /priceUnavailable\(getActiveLang\(\)\)/.test(custSrc) && /href="#contact">تواصل معنا/.test(custSrc), 'no price: "السعر غير متاح الآن" with a contact link, and the pay button is disabled');
  {
    // loading vs unavailable: "unavailable" only when the server says so (or a row is missing); never while loading
    const {priceView, PREVIEW_NOTE, PRICE_LOADING} = await import('../client/src/pricing.js');
    const book = {prices: {essential: {monthly: 300}}, pricesAvailable: true};
    ok(priceView({checkoutAvailable: false}, undefined) === 'loading' && priceView({}, undefined) === 'loading', 'before the catalog arrives: loading, not "unavailable"');
    ok(priceView({prices: null, pricesAvailable: false}, undefined) === 'unavailable' && priceView(book, undefined) === 'unavailable' && priceView(book, 300) === 'price', 'pricesAvailable false, or a missing row in a read book: unavailable; a price: shown');
    ok(priceView({}, undefined, true) === 'preview' && priceView(book, 300, true) === 'preview' && PREVIEW_NOTE.en && /[\u0600-\u06FF]/.test(PREVIEW_NOTE.ar) && PRICE_LOADING, 'static preview: a preview note (English and Arabic) in place of the price');
    const mk = await readClient('Marketing.jsx');
    ok(/priceView\(\{prices,pricesAvailable\},price\(plan\.id,term\),preview\)/.test(mk) && /pricesAvailable=\{pricesAvailable\} preview=\{preview\}/.test(mk) && /pricesAvailable=\{catalog\.pricesAvailable\}/.test(mainSrc) && /pricesAvailable:false\}\)/.test(mainSrc), 'the pricing page uses priceView with pricesAvailable and the preview flag; a failed catalog sets pricesAvailable false');
    ok(/priceView\(\{prices,pricesAvailable\},p\[term\]\)/.test(custSrc) && /pricesAvailable=\{catalog\.pricesAvailable\}/.test(custSrc) && /setCatalog\(c=>\(\{\.\.\.c,pricesAvailable:false\}\)\)/.test(custSrc), 'the account plans use priceView too; a failed catalog there is "unavailable", not loading forever');
    ok(/aria-label="تأكيد الطلب"><p role="status">/.test(custSrc), 'the confirm text is a status, so a changed amount is announced');
  }
}
const cust = await readClient('Customer.jsx'), mkt = await readClient('Marketing.jsx');
{
  // every client source file and index.html (pricing.js only computes from the book): no seed price in Latin or
  // Arabic digits, and no plan object with a number price
  const {readdir} = await import('node:fs/promises');
  const files = (await readdir(new URL('../client/src/', import.meta.url))).filter(f => /\.(js|jsx)$/.test(f) && f !== 'pricing.js').map(f => '../client/src/' + f).concat(['../client/index.html']);
  const PRICE = /(^|[^\d.,٠-٩])(300|450|3000|4500|3,000|4,500|٣٠٠|٤٥٠|٣٠٠٠|٤٥٠٠|٣٬٠٠٠|٤٬٥٠٠)(?![\d٠-٩])/;
  const hits = [];
  for (const f of files) {
    const text = (await readFile(new URL(f, import.meta.url), 'utf8')).split('\n');
    text.forEach((line, i) => { const m = line.match(PRICE); if (m && !/setTimeout|timeout|ms\b|duration|delay|\bdebounce|tick,|, ?\d{3,4}\)/i.test(line.slice(Math.max(0, m.index - 40), m.index + 20))) hits.push(`${f.replace('../client/', '')}:${i + 1}: ${m[2]}`); });
  }
  ok(['monthly:450', 'يبدأ من ٣٠٠ جنيه', 'EGP 4,500', '٣٠٠٠ ج/سنة', '<b>3000</b>'].every(s => PRICE.test(s)) && !['30000', '1300', '3001', '4501', '٣٠٠١'].some(s => PRICE.test(s)), 'the scan catches real prices (Latin and Arabic) and not other numbers');
  ok(['Customer.jsx', 'Marketing.jsx', 'landingContent.js'].every(f => files.includes('../client/src/' + f)), 'the scan covers Customer.jsx, Marketing.jsx and landingContent.js (the fixed billing FAQ answers)');
  ok(hits.length === 0, `no seed price (300, 450, 3000, 4500, Latin or Arabic digits) in client/src or index.html${hits.length ? ' - FOUND: ' + hits.join('; ') : ''}`);
  ok(!/monthly:\s*\d|yearly:\s*\d/.test(cust + mkt), 'no plan object with a number price');
}
ok(/prices=\{catalog\.prices\}/.test(await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8')) && /prices\?\.\[id\]\?\.\[t\]/.test(mkt), 'the pricing page reads catalog.prices');
{
  const adm = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
  const screen = adm.slice(adm.indexOf('function PricesScreen'), adm.indexOf('Price history'));
  ok(/<div [^>]*aria-live="polite"[^>]*data-testid="prices-live"[^>]*><Notice kind=\{act\.msg\.kind\} live=\{false\}>/.test(screen), 'the price form result sits in an always-mounted aria-live region (PR 49 low)');
  ok(/role=\{live \?/.test(adm), 'Notice drops its own role inside a live region (no double announcement)');
}

if (failures) { console.error(`\nPrice book tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPrice book tests passed.');
process.exit(0);
