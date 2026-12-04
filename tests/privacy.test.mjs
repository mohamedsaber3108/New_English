// SEC-7 privacy: account deletion leaves no row tied to the learner in any table, usage events age out, and the privacy
// page and the AI screens name the providers. Real router, real database (PGlite; PostgreSQL too when DATABASE_URL is set).
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes, randomUUID} from 'node:crypto';
import express from 'express';
import {freePort} from './helpers.mjs';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const rnd = () => randomBytes(32).toString('hex'); // generated per run, never a literal (secret scan)
const RUN = 'pv' + Date.now() + Math.random().toString(36).slice(2, 6);
const dir = await mkdtemp(join(tmpdir(), 'usam-privacy-'));
let pgAdmin = null, pgDb = null;
if (process.env.DATABASE_URL) {
  const {default: pg} = await import('pg');
  pgAdmin = new pg.Client({connectionString: process.env.DATABASE_URL}); await pgAdmin.connect();
  pgDb = 'usam_pv_' + RUN.toLowerCase().replace(/[^a-z0-9]/g, '');
  await pgAdmin.query(`CREATE DATABASE ${pgDb}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + pgDb; process.env.DATABASE_URL = u.toString();
}
Object.assign(process.env, {NODE_ENV: 'test', CUSTOMER_DB_FILE: join(dir, 'c.json'), AUDIT_HMAC_KEY: rnd(), REDIS_URL: '', RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', REQUIRE_VERIFIED_EMAIL: 'false', AUTH_DELETE_WINDOW_MS: '6000', AUTH_DELETE_LIMIT: '3'});
const {customerRouter, purgeOldAnalytics, analyticsRetentionDays} = await import('../server/customer.js');
const customer = customerRouter();
const app = express(); app.set('trust proxy', true); app.use(express.json()); app.use('/api', customer.router); // trust proxy: the test sends two client IPs
const port = await freePort();
const server = await new Promise(r => { const s = app.listen(port, '127.0.0.1', () => r(s)); });
const origin = `http://127.0.0.1:${port}`;
const call = async (path, {method = 'GET', body, cookie, headers = {}} = {}) => {
  const r = await fetch(origin + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {}), ...headers}, body: body ? JSON.stringify(body) : undefined});
  let data = {}; try { data = await r.json(); } catch {}
  return {status: r.status, data, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0]};
};
try {
  const db = await customer.db();
  const register = async n => { const pw = rnd(); const r = await call('/api/customer/register', {method: 'POST', body: {name: 'Privacy ' + n, email: `${n}-${RUN}@example.com`, phone: '01000000000', password: pw}}); return {id: r.data.user?.id, cookie: r.cookie, pw}; };
  const a = await register('a'), b = await register('b');
  ok(!!a.id && !!b.id && a.cookie.startsWith('usam_session='), 'two learners register');
  const at = new Date().toISOString();
  await db.tx(async q => {
    for (const u of [a, b]) {
      await repo.analytics.add(q, {id: randomUUID(), name: 'page_view', userId: u.id, path: '/home', meta: {}, at});
      await repo.aiUsage.add(q, {userId: u.id, day: at.slice(0, 10), route: 'coach', tokensIn: 10, tokensOut: 20});
      await repo.orders.create(q, {reference: `ORD-${RUN}-${u === a ? 'a' : 'b'}`, userId: u.id, language: 'English', plan: 'essential', term: 'monthly', amount: 300, status: 'pending_contact', createdAt: at});
    }
    await repo.analytics.add(q, {id: randomUUID(), name: 'page_view', userId: null, path: '/landing', meta: {}, at});
  });
  // every table with a user_id column, found from the schema (a new table is checked without editing this test)
  const tables = (await db.query("SELECT table_name FROM information_schema.columns WHERE column_name = 'user_id' AND table_schema = current_schema() AND table_name NOT IN ('audit_log')")).rows.map(r => r.table_name);
  const rowsOf = async id => { const out = {}; for (const t of tables) out[t] = Number((await db.query(`SELECT count(*) AS n FROM ${t} WHERE user_id = $1`, [id])).rows[0].n); return out; };
  const before = await rowsOf(a.id);
  ok(tables.includes('analytics_events') && tables.includes('ai_usage') && before.analytics_events === 1 && before.ai_usage === 1 && before.orders === 1 && before.sessions >= 1, `learner A has rows in ${tables.length} user tables before deletion`);
  ok((await call('/api/customer/account', {method: 'DELETE', cookie: a.cookie, body: {password: 'wrong-' + rnd()}})).status === 403, 'deletion with a wrong password -> 403, nothing removed');
  const del = await call('/api/customer/account', {method: 'DELETE', cookie: a.cookie, body: {password: a.pw}});
  ok(del.status === 200 && (await call('/api/customer/me', {cookie: a.cookie})).status === 401, 'deletion succeeds and the old session no longer works');
  const after = await rowsOf(a.id), left = Object.entries(after).filter(([, n]) => n > 0);
  ok(left.length === 0, `no row tied to learner A remains in any user table${left.length ? ' - LEFT: ' + left.map(([t, n]) => `${t}=${n}`).join(', ') : ''}`);
  ok(Number((await db.query('SELECT count(*) AS n FROM users WHERE id = $1', [a.id])).rows[0].n) === 0, 'the account row is gone');
  const bRows = await rowsOf(b.id);
  ok(bRows.analytics_events === 1 && bRows.ai_usage === 1 && bRows.orders === 1, 'learner B keeps all rows');
  ok(Number((await db.query('SELECT count(*) AS n FROM analytics_events WHERE user_id IS NULL')).rows[0].n) >= 1, 'anonymous usage events are not touched by a deletion');

  // ---- the delete-account password check is rate-limited (AUTH_DELETE_LIMIT=3 per AUTH_DELETE_WINDOW_MS=6000 here) ----
  const c = await register('c'), d = await register('d');
  const exists = async (u = c) => Number((await db.query('SELECT count(*) AS n FROM users WHERE id = $1', [u.id])).rows[0].n) === 1;
  const delFrom = (u, password, ip) => call('/api/customer/account', {method: 'DELETE', cookie: u.cookie, body: {password}, headers: {'X-Forwarded-For': ip}});
  const wrong = [];
  for (let i = 0; i < 3; i++) wrong.push((await delFrom(c, 'wrong-' + rnd(), i < 2 ? '203.0.113.1' : '203.0.113.2')).status);
  ok(wrong.every(s => s === 403), `3 wrong passwords from two IPs: 403 each (${wrong.join(', ')})`);
  const limited = await delFrom(c, c.pw, '203.0.113.3');
  ok(limited.status === 429 && /محاولات كثيرة/.test(limited.data.error) && /Too many attempts/.test(limited.data.errorEn), 'the 4th attempt, from a third IP and with the right password, gets 429: the learner key holds across IPs');
  ok(/جرّب بعد دقيقة\./.test(limited.data.error) && /Try again in 1 minute\./.test(limited.data.errorEn) && Number(limited.headers.get('retry-after')) >= 1 && Number(limited.headers.get('retry-after')) <= 6, `the messages use the real window (6 s -> 1 minute) and Retry-After comes from the limiter (${limited.headers.get('retry-after')} s)`);
  ok(await exists() && (await call('/api/customer/me', {cookie: c.cookie})).status === 200, 'inside the window nothing is deleted and the session still works');
  const other = await delFrom(d, 'wrong-' + rnd(), '203.0.113.1');
  ok(other.status === 403 && await exists(d), 'learner B on the same IP is not limited (403 for a wrong password, not 429)');
  await new Promise(r => setTimeout(r, 6200));
  const later = await call('/api/customer/account', {method: 'DELETE', cookie: c.cookie, body: {password: c.pw}});
  ok(later.status === 200 && !await exists(), 'after the window the right password deletes the account');

  // ---- retention: usage events older than ANALYTICS_RETENTION_DAYS ----
  const day = 86400000, now = Date.now();
  await db.tx(async q => {
    await repo.analytics.add(q, {id: 'old-' + RUN, name: 'page_view', userId: null, path: '/old', meta: {}, at: new Date(now - 200 * day).toISOString()});
    await repo.analytics.add(q, {id: 'new-' + RUN, name: 'page_view', userId: null, path: '/new', meta: {}, at: new Date(now - 10 * day).toISOString()});
  });
  ok(analyticsRetentionDays() === 180, 'default retention is 180 days');
  const removed = await purgeOldAnalytics(now);
  const has = async id => Number((await db.query('SELECT count(*) AS n FROM analytics_events WHERE id = $1', [id])).rows[0].n) === 1;
  ok(removed >= 1 && !await has('old-' + RUN) && await has('new-' + RUN), 'the purge deletes a 200-day-old event and keeps a 10-day-old one');
  process.env.ANALYTICS_RETENTION_DAYS = '7';
  ok(analyticsRetentionDays() === 7 && await purgeOldAnalytics(now) >= 1 && !await has('new-' + RUN), 'ANALYTICS_RETENTION_DAYS=7 removes the 10-day-old event');
  ok(['0', '-3', 'abc'].every(bad => { process.env.ANALYTICS_RETENTION_DAYS = bad; return analyticsRetentionDays() === 180; }), 'invalid ANALYTICS_RETENTION_DAYS values (0, -3, abc) fall back to 180');
  delete process.env.ANALYTICS_RETENTION_DAYS;
} finally {
  await new Promise(r => server.close(r));
  await customer.storageClose();
  if (pgAdmin) { await pgAdmin.query(`DROP DATABASE IF EXISTS ${pgDb} WITH (FORCE)`).catch(() => {}); await pgAdmin.end(); }
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

// ---- what the learner is told ----
const cust = await readFile(new URL('../client/src/Customer.jsx', import.meta.url), 'utf8');
const privacy = cust.slice(cust.indexOf('privacy:{'), cust.indexOf('terms:{'));
ok(['OpenAI', 'Paymob', 'Resend'].every(p => privacy.includes(p)), 'privacy page names OpenAI, Paymob and Resend');
ok(privacy.includes('مدة الاحتفاظ') && ['٣٠ يومًا', '١٨٠ يومًا', '١٢ شهرًا'].every(s => privacy.includes(s)), 'privacy page has a retention section with the session, usage-event, audit and backup periods');
const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
ok(/coach-privacy"><span lang="en" dir="ltr">Your messages go to OpenAI/.test(main) && /your replies go to OpenAI/.test(main), 'the coach and the live scene say that messages go to OpenAI');
ok(/<span lang="ar" dir="rtl" style=\{\{display:'block',marginTop:6\}\}>تُرسل رسائلك إلى OpenAI/.test(main) && /lang="ar" dir="rtl" className="scene-privacy-ar"/.test(main), 'both notices carry an Arabic line marked lang="ar" dir="rtl"');
ok((main.match(/in Chrome, Google/g) || []).length === 2 && (main.match(/في Chrome هي Google/g) || []).length === 2 && /في Chrome هو Google/.test(privacy), 'the coach, the scene and the privacy page say the browser speech service (Google in Chrome) may process voice');
ok(/ولا تُحفظ في قاعدة البيانات أو السجلات/.test(privacy) && /٣ دقائق/.test(privacy), 'rooms: text is not stored; the name and room code go within about 3 minutes');
ok(/النسخ المحلية تُحذف بعد ٣٠ يومًا/.test(privacy) && /النسخة الخارجية تتبع قاعدة الحذف/.test(privacy) && /حتى ١٢ شهرًا عند تشغيل مهمة الحذف/.test(privacy), 'backup and audit periods are worded as they really work');
const doc = await readFile(new URL('../docs/PRIVACY_RETENTION.md', import.meta.url), 'utf8');
ok(/ANALYTICS_RETENTION_DAYS/.test(doc) && /analytics\.removeForUser/.test(doc), 'docs/PRIVACY_RETENTION.md documents the deletion steps and the retention setting');
ok(/npm run audit:retention/.test(doc) && /lifecycle rule of 30 days or less/.test(doc) && /edit the privacy page text/.test(doc), 'the doc names the audit job, the bucket lifecycle rule, and the page edit when a setting changes');
// What the rooms keep in Redis, and its expiry after a heartbeat, is tested in tests/rooms.test.mjs (fake Redis client).
ok(/الاسم الذي تظهر به في الغرفة/.test(privacy) && /٢٤ حرفًا/.test(privacy), 'rooms: the page names the display name (account first name or typed, up to 24 characters)');
ok(/<a href="#privacy" target="_blank" rel="noopener noreferrer" aria-label="Privacy \(opens in a new tab\)">/.test(main), 'the coach privacy link opens in a new tab and says so');

if (failures) { console.error(`\nPrivacy tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPrivacy tests passed.');
process.exit(0);
