// ADM-10 overview KPIs against a real database (PGlite in memory): Cairo-day grouping, zero-filled period, the
// definitions and sources, refunded orders left out, and a failing query throwing (the route then answers an error).
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {KPI_DEFS, kpiReport, periodDays} from '../server/kpis.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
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
  const summer = await kpiReport({db: async () => db, repo, days: 2, now: Date.parse('2026-07-16T10:00:00Z')});
  const ss = Object.fromEntries(summer.kpis.find(k => k.id === 'signups').series.map(p => [p.day, p.value]));
  ok(ss['2026-07-16'] === 1 && ss['2026-07-15'] === 0, 'summer case in SQL: a 21:30Z signup counts on the next Cairo day (UTC+3)');
  await order('O1', 'u1', 'paid', '2026-12-02T09:00:00Z', 300);
  await order('O2', 'u2', 'paid', '2026-12-01T12:00:00Z', 450);
  await order('O3', 'u3', 'refunded', '2026-12-02T09:30:00Z', 300); // refunded: not counted
  await order('O4', 'u3', 'pending_payment', '2026-12-02T09:40:00Z', 300); // not paid
  const act = (id, uid, day) => db.tx(q => repo.learning.insertActivity(q, {id, userId: uid, clientId: null, kind: 'practice', ref: 'writing', title: 'W', skill: 'Writing', words: [], summary: '', metrics: {}, xp: 25, day, createdAt: new Date(now).toISOString()}));
  await act('a1', 'u1', '2026-12-02'); await act('a2', 'u1', '2026-12-02'); await act('a3', 'u2', '2026-12-02'); await act('a4', 'u2', '2026-12-01');

  const r = await kpiReport({db: async () => db, repo, days: 3, now});
  const by = Object.fromEntries(r.kpis.map(k => [k.id, Object.fromEntries(k.series.map(p => [p.day, p.value]))]));
  ok(r.period.from === '2026-11-30' && r.period.to === '2026-12-02' && r.period.days === 3 && r.timezone === 'Africa/Cairo' && r.generatedAt === new Date(now).toISOString(), 'the report states the period, the time zone and when it was made');
  ok(by.signups['2026-12-01'] === 1 && by.signups['2026-12-02'] === 2 && by.signups['2026-11-30'] === 0, 'signups are grouped by Cairo day (00:30 Cairo counts on Dec 2 although UTC says Dec 1); empty days are 0');
  ok(by.paidOrders['2026-12-02'] === 1 && by.paidOrders['2026-12-01'] === 1 && by.revenueEGP['2026-12-02'] === 300 && by.revenueEGP['2026-12-01'] === 450, 'paid orders and revenue per day; refunded and pending orders are left out');
  ok(by.activeLearners['2026-12-02'] === 2 && by.activeLearners['2026-12-01'] === 1, 'active learners count each learner once per day');
  ok(r.kpis.find(k => k.id === 'signups').total === 3 && r.kpis.find(k => k.id === 'revenueEGP').total === 750, 'totals are the sum over the period (the account from October is outside it)');
  ok(r.kpis.length === KPI_DEFS.length && r.kpis.every(k => k.definition && k.source && k.unit && k.series.length === 3), 'every KPI carries a definition, a source, a unit and one point per day');
  ok((await kpiReport({db: async () => db, repo, days: 'abc', now})).period.days === 14 && (await kpiReport({db: async () => db, repo, days: 500, now})).period.days === 90, 'days falls back to 14 and is capped at 90');
  let err = null; try { await kpiReport({db: async () => ({query: async () => { throw Error('db down'); }}), repo, now}); } catch (e) { err = e; }
  ok(err?.message === 'db down', 'a failing query throws (the route answers 500), never a series of zeros');
} finally { await db.close(); }

const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/router\.get\('\/admin\/kpis', requireAdmin\('dashboard\.read'\)/.test(admin), 'route GET /api/admin/kpis needs dashboard.read (also in tests/route-permissions.test.mjs)');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const panel = jsx.slice(jsx.indexOf('function KpiPanel('), jsx.indexOf('function Overview('));
ok(/if \(err\) return [^;]*<Notice kind="error">\{err\}<\/Notice>/.test(panel) && /<KpiPanel onAuthLost=\{onAuthLost\}\/>/.test(jsx), 'the overview shows the KPI panel; a failed load shows the error');
ok(/الفترة:/.test(panel) && /حُسبت عند:/.test(panel) && !/آخر تحديث/.test(panel) && /المصدر:/.test(panel) && /ar\.def/.test(panel), 'each card shows the period, the last update, the source and the definition');
ok(/className="ad-kpi-chart" aria-hidden="true"/.test(panel) && /<table className="ad-kpi-table">/.test(panel) && /<caption/.test(panel), 'each chart has a table beside it with the same numbers (the chart is decorative)');
ok(/<div className="ad-kpi-scroll" role="region" aria-label=\{`جدول \$\{ar\.label\} لكل يوم`\} tabIndex=\{0\}>\s*<table/.test(panel), 'the table scrolls inside a focusable region with an Arabic label (keyboard can scroll it)');
const css = await readFile(new URL('../client/src/admin.css', import.meta.url), 'utf8');
ok(/\.ad-kpi-scroll\{max-height:200px;overflow:auto/.test(css) && /\.ad-kpi-scroll:focus-visible\{outline:2px solid/.test(css) && !/\.ad-kpi-table\{[^}]*display:block/.test(css), 'the scroll and a visible focus ring are on the wrapper; the table keeps table display (and its semantics)');
ok(KPI_DEFS.every(k => /deleted account/.test(k.definition)) && KPI_DEFS.filter(k => /Not a finance ledger/.test(k.definition)).map(k => k.id).join() === 'paidOrders,revenueEGP', 'every definition says it counts surviving accounts; the money ones say they are not a finance ledger');
ok(/KPI_SURVIVING/.test(panel + jsx) && (jsx.match(/ليست سجلًا ماليًا/g) || []).length === 2, 'the Arabic definitions say the same');
const ops = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/surviving accounts/.test(ops) && /not a finance ledger/.test(ops), 'docs/ADMIN_OPERATIONS.md says the KPIs count surviving accounts and are not a finance ledger');

if (failures) { console.error(`\nKPI tests FAILED (${failures}).`); process.exit(1); }
console.log('\nKPI tests passed.');
