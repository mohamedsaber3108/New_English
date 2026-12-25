// ADM-10 / O19-11.1: overview KPIs with a definition, period, last update and source for each, and a daily series
// (Cairo day) that the screen shows as a chart with a table beside it. Real SQL only (repo.kpiDaily); a failing query
// throws, so the route answers an error and the screen never shows made-up zeros.
import {learnerDay} from './learning.js';

// All four count surviving accounts only: deleting an account removes its users, orders and learning_activities rows,
// so past days can go down afterwards. These figures are not a finance ledger.
const SURVIVING = ' Counts accounts that still exist: a deleted account leaves these figures, so past days can go down.';
// Learner counts from 1 to SUPPRESS_BELOW - 1 are not sent: a day with "2 new learners" could point at real people.
// Such a point is {value: null, suppressed: true} and the screen shows "<5". Zero is shown (it names nobody).
export const SUPPRESS_BELOW = 5;
const LEARNER_NOTE = ` Days with 1 to ${SUPPRESS_BELOW - 1} learners show "<${SUPPRESS_BELOW}".`;
export const KPI_DEFS = [
  {id: 'signups', unit: 'learners', suppress: true, definition: 'New learner accounts created on that day.' + SURVIVING + LEARNER_NOTE, source: 'users.created_at'},
  {id: 'activeLearners', unit: 'learners', suppress: true, definition: 'Learners who finished at least one learning activity on that day (legacy imports excluded).' + SURVIVING + LEARNER_NOTE, source: 'learning_activities.day, distinct user_id'},
  {id: 'paidOrders', unit: 'orders', definition: 'Orders marked paid on that day and still paid now (refunded orders are not counted).' + SURVIVING + ' Not a finance ledger.', source: "orders.paid_at, status = 'paid'"},
  {id: 'revenueEGP', unit: 'EGP', definition: 'Amount of those paid orders, in Egyptian pounds, as recorded; money returned outside the system is not seen here.' + SURVIVING + ' Not a finance ledger.', source: "orders.amount, status = 'paid', currency = 'EGP'"},
  {id: 'revenueUSD', unit: 'USD', definition: 'Amount of the paid orders charged in US dollars. It is never added to the EGP figure; an order charged in another currency is in neither (see the Orders list).' + SURVIVING + ' Not a finance ledger.', source: "orders.amount_minor / 100, status = 'paid', currency = 'USD'"},
];

// The `days` Cairo days ending today, oldest first. Steps by calendar day from a noon anchor (as prevDay in
// server/learning.js), so a daylight-saving change in Egypt can never skip or repeat a day.
export function periodDays(days, now = Date.now()) {
  const out = [learnerDay(now)];
  const t = new Date(out[0] + 'T12:00:00Z');
  for (let i = 1; i < days; i++) { t.setUTCDate(t.getUTCDate() - 1); out.unshift(t.toISOString().slice(0, 10)); }
  return out;
}

export async function kpiReport({db, repo, days = 14, now = Date.now()}) {
  const n = Math.min(90, Math.max(1, Math.floor(Number(days)) || 14));
  const list = periodDays(n, now);
  const data = await repo.kpiDaily(await db(), {sinceDay: list[0]});
  return {
    generatedAt: new Date(now).toISOString(), timezone: 'Africa/Cairo', period: {from: list[0], to: list[list.length - 1], days: list.length},
    kpis: KPI_DEFS.map(({suppress, ...k}) => {
      const hide = v => suppress && v > 0 && v < SUPPRESS_BELOW;
      const raw = list.map(day => ({day, value: data[k.id][day] || 0}));
      const total = raw.reduce((a, p) => a + p.value, 0);
      const series = raw.map(p => hide(p.value) ? {day: p.day, value: null, suppressed: true} : p);
      // The total is hidden too when any day is hidden: total minus the visible days would give the hidden value back.
      const totalHidden = hide(total) || series.some(p => p.suppressed);
      return {...k, suppressBelow: suppress ? SUPPRESS_BELOW : null, total: totalHidden ? null : total, totalSuppressed: totalHidden, series};
    }),
  };
}
