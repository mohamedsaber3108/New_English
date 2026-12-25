// ADM-10 overview KPIs against a real database (PGlite in memory): Cairo-day grouping, zero-filled period, the
// definitions and sources, refunded orders left out, and a failing query throwing (the route then answers an error).
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {KPI_DEFS, kpiReport, periodDays} from '../server/kpis.js';
import {readClient} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const hasIndex = async n => (await db.query('SELECT 1 FROM pg_indexes WHERE indexname = $1', [n])).rows.length === 1;
  ok(db.applied.includes('006_kpi_indexes.sql') && await hasIndex('orders_paid_at_idx') && await hasIndex('users_created_at_idx'), 'indexes for the KPI filters: users_created_at_idx (001) and orders_paid_at_idx (006)');
  const now = Date.parse('2026-12-02T10:00:00Z'); // Cairo 12:00, Dec 2
  ok(JSON.stringify(periodDays(3, now)) === '["2026-11-30","2026-12-01","2026-12-02"]', 'the period is the last N Cairo days, oldest first');
  // Egypt daylight saving: summer is UTC+3 (since 2023, from the last Friday of April to the last Thursday of October).
  const dst = periodDays(400, Date.parse('2026-12-02T10:00:00Z'));
  const gaps = dst.slice(1).filter((d, i) => (Date.parse(d) - Date.parse(dst[i])) !== 86400000);
  ok(dst.length === 400 && new Set(dst).size === 400 && gaps.length === 0, 'over 400 days (two DST changes) every calendar day appears once, none skipped or repeated');
  ok(JSON.stringify(periodDays(2, Date.parse('2026-07-15T21:30:00Z'))) === '["2026-07-15","2026-07-16"]', 'summer (UTC+3): 21:30Z is already the next Cairo day');
  const dstStart = periodDays(3, Date.parse('2026-04-24T21:30:00Z'));
  ok(JSON.stringify(dstStart) === '["2026-04-23","2026-04-24","2026-04-25"]', `the night summer time starts (Apr 24, 2026), 21:30Z is Apr 25 in Cairo and no day is skipped (${dstStart.join(', ')})`);
  const user = async (id, at) => { await db.tx(q => repo.users.create(q, {id, email: id + '@example.com', name: 'K ' + id, password: 'x'})); await db.query('UPDATE users SET created_at = $2 WHERE id = $1', [id, at]); };
  await user('u1', '2026-12-01T21:30:00Z'); // Cairo 23:30 Dec 1
  await user('u2', '2026-12-01T22:30:00Z'); // Cairo 00:30 Dec 2 (UTC still Dec 1)
  await user('u3', '2026-12-02T08:00:00Z');
  await user('old', '2026-10-01T08:00:00Z'); // outside the period
  const order = async (ref, uid, status, paidAt, amount) => db.tx(async q => {
    await repo.orders.create(q, {reference: ref, userId: uid, language: 'English', plan: 'essential', term: 'monthly', amount, status, createdAt: paidAt});
    await q.query('UPDATE orders SET paid_at = $2 WHERE reference = $1', [ref, paidAt]);
  });
  await user('s1', '2026-07-15T21:30:00Z'); // summer, UTC+3: Cairo 00:30 Jul 16
  const ss = (await repo.kpiDaily(db, {sinceDay: '2026-07-15'})).signups;
  ok(ss['2026-07-16'] === 1 && !ss['2026-07-15'], 'summer case in SQL: a 21:30Z signup counts on the next Cairo day (UTC+3)');
  // the range filter's start instant on the two DST nights (Egypt: summer from the last Friday of April, back on the
  // last Thursday of October): the first instant of 24 April is 2026-04-23T22:00Z (still UTC+2); of 25 April 21:00Z (UTC+3);
  // of 29 October 2026-10-28T21:00Z (UTC+3); of 30 October 2026-10-29T22:00Z (UTC+2 again)
  await user('apr23-late', '2026-04-23T21:59:00Z'); await user('apr24-first', '2026-04-23T22:00:00Z');
  await user('oct29-late', '2026-10-29T21:59:00Z'); await user('oct30-first', '2026-10-29T22:00:00Z');
  const startOf = async day => (await db.query("SELECT to_char(($1::date::timestamp AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI') AS u", [day])).rows[0].u;
  ok(await startOf('2026-04-24') === '2026-04-23T22:00' && await startOf('2026-04-25') === '2026-04-24T21:00' && await startOf('2026-10-29') === '2026-10-28T21:00' && await startOf('2026-10-30') === '2026-10-29T22:00', 'DST: the start instant of each Cairo day is right on both change nights (Apr 24 22:00Z before, Apr 25 21:00Z after; Oct 29 21:00Z, Oct 30 22:00Z)');
  const apr = (await repo.kpiDaily(db, {sinceDay: '2026-04-24'})).signups, oct = (await repo.kpiDaily(db, {sinceDay: '2026-10-30'})).signups;
  ok(apr['2026-04-24'] === 1 && !apr['2026-04-23'] && oct['2026-10-30'] === 1 && !oct['2026-10-29'], 'DST: a signup at 22:00Z on 23 April counts on 24 April and one at 21:59Z is left out; the same at the October change (22:00Z on 29 Oct is 30 Oct)');
  await user('edge', '2026-11-29T21:59:00Z'); // Cairo 23:59 Nov 29: just before the period start
  await user('start', '2026-11-29T22:00:00Z'); // Cairo 00:00 Nov 30: the first instant of the period
  await order('O1', 'u1', 'paid', '2026-12-02T09:00:00Z', 300);
  await order('O2', 'u2', 'paid', '2026-12-01T12:00:00Z', 450);
  await order('O3', 'u3', 'refunded', '2026-12-02T09:30:00Z', 300); // refunded: not counted
  await order('O4', 'u3', 'pending_payment', '2026-12-02T09:40:00Z', 300); // not paid
  const act = (id, uid, day) => db.tx(q => repo.learning.insertActivity(q, {id, userId: uid, clientId: null, kind: 'practice', ref: 'writing', title: 'W', skill: 'Writing', words: [], summary: '', metrics: {}, xp: 25, day, createdAt: new Date(now).toISOString()}));
  await act('a1', 'u1', '2026-12-02'); await act('a2', 'u1', '2026-12-02'); await act('a3', 'u2', '2026-12-02'); await act('a4', 'u2', '2026-12-01');

  // raw grouping (the SQL), before the report hides small learner counts
  const raw = await repo.kpiDaily(db, {sinceDay: '2026-11-30'});
  ok(raw.signups['2026-12-01'] === 1 && raw.signups['2026-12-02'] === 2 && raw.signups['2026-11-30'] === 1 && !raw.signups['2026-11-29'], 'signups by Cairo day (00:30 Cairo is Dec 2 although UTC says Dec 1); the range filter starts exactly at 00:00 Cairo (23:59 the day before is out)');
  ok(raw.paidOrders['2026-12-02'] === 1 && raw.paidOrders['2026-12-01'] === 1 && raw.revenueEGP['2026-12-02'] === 300 && raw.revenueEGP['2026-12-01'] === 450, 'paid orders and revenue per day; refunded and pending orders are left out');
  ok(raw.activeLearners['2026-12-02'] === 2 && raw.activeLearners['2026-12-01'] === 1, 'active learners count each learner once per day');

  const r = await kpiReport({db: async () => db, repo, days: 3, now});
  const by = Object.fromEntries(r.kpis.map(k => [k.id, Object.fromEntries(k.series.map(p => [p.day, p]))]));
  ok(r.period.from === '2026-11-30' && r.period.to === '2026-12-02' && r.period.days === 3 && r.timezone === 'Africa/Cairo' && r.generatedAt === new Date(now).toISOString(), 'the report states the period, the time zone and when it was made');
  ok(['2026-11-30', '2026-12-01', '2026-12-02'].every(d => by.signups[d].value === null && by.signups[d].suppressed === true) && by.activeLearners['2026-12-02'].suppressed && by.activeLearners['2026-12-01'].suppressed && by.activeLearners['2026-11-30'].value === 0, 'learner counts of 1-4 are not sent (value null, suppressed); 0 is shown');
  const sg = r.kpis.find(k => k.id === 'signups');
  ok(sg.total === null && sg.totalSuppressed === true && sg.suppressBelow === 5, 'when any day is hidden the total is hidden too (total minus visible days would give it back)');
  ok(by.paidOrders['2026-12-02'].value === 1 && by.revenueEGP['2026-12-01'].value === 450 && r.kpis.find(k => k.id === 'revenueEGP').total === 750 && r.kpis.find(k => k.id === 'paidOrders').suppressBelow === null, 'order and revenue figures are not suppressed (they are not learner counts)');
  ok(!JSON.stringify(r.kpis.filter(k => k.suppressBelow)).match(/"value":[1-4][,}]/), 'no learner value from 1 to 4 appears anywhere in the response');
  for (let i = 0; i < 5; i++) await user('many' + i, '2026-11-30T10:00:00Z');
  const r2 = await kpiReport({db: async () => db, repo, days: 3, now});
  const s2 = r2.kpis.find(k => k.id === 'signups');
  ok(s2.series.find(p => p.day === '2026-11-30').value === 6 && s2.totalSuppressed === true, 'a day with 5 or more is shown as its number; the total stays hidden while another day is hidden');
  const sinceSql = (await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8')).slice(0);
  ok(/WHERE created_at >= \$\{START\}/.test(sinceSql) && /paid_at >= \$\{START\}/.test(sinceSql) && !/WHERE \$\{CAIRO_DAY\('created_at'\)\} >=/.test(sinceSql) && !/AND \$\{CAIRO_DAY\('paid_at'\)\} >=/.test(sinceSql), 'the filters compare the raw column with one instant (index-friendly), not to_char(...) >= $1');
  ok(r.kpis.length === KPI_DEFS.length && r.kpis.every(k => k.definition && k.source && k.unit && k.series.length === 3), 'every KPI carries a definition, a source, a unit and one point per day');
  ok((await kpiReport({db: async () => db, repo, days: 'abc', now})).period.days === 14 && (await kpiReport({db: async () => db, repo, days: 500, now})).period.days === 90, 'days falls back to 14 and is capped at 90');
  let err = null; try { await kpiReport({db: async () => ({query: async () => { throw Error('db down'); }}), repo, now}); } catch (e) { err = e; }
  ok(err?.message === 'db down', 'a failing query throws (the route answers 500), never a series of zeros');
  await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/006_kpi_indexes.down.sql', import.meta.url), 'utf8')));
  ok(!(await db.query("SELECT 1 FROM pg_indexes WHERE indexname = 'orders_paid_at_idx'")).rows.length && !(await db.query("SELECT 1 FROM schema_migrations WHERE name = '006_kpi_indexes.sql'")).rows.length, 'the 006 down file drops the index and its migration record (no data touched)');
} finally { await db.close(); }

const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/router\.get\('\/admin\/kpis', requireAdmin\('dashboard\.read'\)/.test(admin), 'route GET /api/admin/kpis needs dashboard.read (also in tests/route-permissions.test.mjs)');
const jsx = await readClient('Admin.jsx');
const panel = jsx.slice(jsx.indexOf('function KpiPanel('), jsx.indexOf('function Overview('));
ok(/if \(err\) return [^;]*<Notice kind="error">\{err\}<\/Notice>/.test(panel) && /<KpiPanel onAuthLost=\{onAuthLost\}\/>/.test(jsx), 'the overview shows the KPI panel; a failed load shows the error');
ok(/Period:/.test(panel) && /computed at:/.test(panel) && !/last refresh/i.test(panel) && /Source:/.test(panel) && /ar\.def/.test(panel), 'each card shows the period, the last update, the source and the definition');
ok(/className="ad-kpi-chart" aria-hidden="true"/.test(panel) && /<table className="ad-kpi-table">/.test(panel) && /<caption/.test(panel), 'each chart has a table beside it with the same numbers (the chart is decorative)');
ok(/<div className="ad-kpi-scroll" role="region" aria-label=\{`Table \$\{ar\.label\} per day`\} tabIndex=\{0\}>\s*<table/.test(panel), 'the table scrolls inside a focusable region with a label (keyboard can scroll it)');
const css = await readFile(new URL('../client/src/admin.css', import.meta.url), 'utf8');
ok(/\.ad-kpi-scroll\{max-height:200px;overflow:auto/.test(css) && /\.ad-kpi-scroll:focus-visible\{outline:2px solid/.test(css) && !/\.ad-kpi-table\{[^}]*display:block/.test(css), 'the scroll and a visible focus ring are on the wrapper; the table keeps table display (and its semantics)');
ok(KPI_DEFS.every(k => /deleted account/.test(k.definition)) && KPI_DEFS.filter(k => /Not a finance ledger/.test(k.definition)).map(k => k.id).join() === 'paidOrders,revenueEGP,revenueUSD', 'every definition says it counts surviving accounts; the money ones say they are not a finance ledger');
ok(/KPI_SURVIVING/.test(panel + jsx) && (jsx.match(/This is not a financial record/g) || []).length === 2, 'the definitions say the same');
ok(/const kpiText = \(v, hidden\) => hidden \? '<5' : v\.toLocaleString\('en-US'\)/.test(jsx) && /kpiText\(p\.value, p\.suppressed\)/.test(panel) && /k\.totalSuppressed \? '—'/.test(panel) && /KPI_SMALL/.test(jsx), 'the screen shows "<5" for a hidden day, "—" for a hidden total, and says why in the definition');
const ops = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/surviving accounts/.test(ops) && /not a finance ledger/.test(ops), 'docs/ADMIN_OPERATIONS.md says the KPIs count surviving accounts and are not a finance ledger');
ok(/The hiding is display level only/.test(ops) && /`users\.read` still sees the learner list with each account's creation date/.test(ops), 'docs: the "<5" hiding is display level; users.read still shows creation dates');
// the overview cards are all-time totals (no per-day learner count), so the "<5" rule does not apply to them
const repoSrc = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
const ov = repoSrc.slice(repoSrc.indexOf('export async function overview('), repoSrc.indexOf('\n}', repoSrc.indexOf('export async function overview(')));
ok(ov.length > 100 && !/created_at|paid_at|\bday\b|interval|AT TIME ZONE/i.test(ov) && (ov.match(/\$1/g) || []).length === 1 && /expires_at > \$1/.test(ov), 'repo.overview counts all-time totals (no date window except active subscriptions), so it has no small per-day learner counts');
// Since the starter roles (PR 45) a role can hold dashboard.read without users.read (security_auditor,
// ai_workflow_manager). The true rule: the overview is totals only (no learner rows), its learner counts need users.read,
// and learner rows come only from the users routes, which need users.read.
const { ROLES, OVERVIEW_NEEDS } = await import('../server/admin.js');
const overviewKeys = ['users', 'suspended', 'verified', 'activeEntitlements', 'paidOrders', 'pendingOrders', 'refundedOrders', 'revenuePaidEGP', 'openTickets', 'newLeads'];
ok(/return \{users: \+r\.users,/.test(ov) && overviewKeys.every(k => new RegExp(`\\b${k}: \\+r\\.`).test(ov)) && !/\.rows\.map|\.rows;|SELECT \*|\bemail\b|\bname\b/.test(ov), 'repo.overview returns only the 10 totals (numbers), no learner rows, ids, names or emails');
ok(['users', 'suspended', 'verified', 'activeEntitlements'].every(k => OVERVIEW_NEEDS[k] === 'users.read'), 'the overview learner counts need users.read (a role without it gets none of them)');
ok(/router\.get\('\/admin\/users', requireAdmin\('users\.read'\)/.test(admin) && /router\.get\('\/admin\/users\/:id', requireAdmin\('users\.read'\)/.test(admin), 'learner rows (the list and one learner) need users.read');
ok(Object.values(ROLES).some(r => r.permissions.includes('dashboard.read') && !r.permissions.includes('users.read')), 'some roles open the overview without users.read (the starter roles), so the checks above are what keeps learner rows from them');

if (failures) { console.error(`\nKPI tests FAILED (${failures}).`); process.exit(1); }
console.log('\nKPI tests passed.');
