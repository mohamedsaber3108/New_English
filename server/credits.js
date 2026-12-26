// Step 1.6: coach messages as credits (table coach_credits). COACH_ALLOWANCE=on needs PLAN_CATALOG=on. One message = one
// credit; the credit that expires first is spent first; a failed call gives it back. The month is the Cairo month.
// Every change runs under one lock per learner, so two messages at the same moment cannot spend the same credit.
import {randomUUID} from 'node:crypto';
import {catalogOn, limitOf} from './catalog.js';
import {learnerDay} from './learning.js';
import {PRODUCTS} from './prices.js';

const DAY = 86400000;
export const allowanceOn = (env = process.env) => env.COACH_ALLOWANCE === 'on' && catalogOn(env);
export const topupOn = (env = process.env) => env.COACH_TOPUP === 'on' && allowanceOn(env);

// The first moment of the next Cairo month, found from the Cairo day itself (daylight saving can move the offset).
export function monthOf(now = Date.now()) {
  const period = learnerDay(now).slice(0, 7), [y, m] = period.split('-').map(Number);
  let end = Date.UTC(y, m, 1) - 4 * 3600000;
  while (learnerDay(end).slice(0, 7) === period) end += 1800000;
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return {period, prev, endsAt: end};
}
const lock = (q, userId) => q.query("SELECT pg_advisory_xact_lock(hashtext('coach-credits:' || $1))", [userId]);
const add = (q, c) => q.query('INSERT INTO coach_credits (id, user_id, kind, amount, remaining, valid_from, expires_at, order_reference, period) VALUES ($1,$2,$3,$4,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
  [randomUUID(), c.userId, c.kind, c.amount, new Date(c.from).toISOString(), new Date(c.until).toISOString(), c.order || null, c.period || null]);

// This month's allowance. A better plan inside the month raises it by the difference; it is never cut.
async function ensureMonth(q, user, now) {
  const {period, prev, endsAt} = monthOf(now), limit = Number(limitOf(user, 'coach.monthly', now)) || 0;
  const row = (await q.query("SELECT id, amount FROM coach_credits WHERE user_id = $1 AND kind = 'monthly' AND period = $2", [user.id, period])).rows[0];
  if (row) { if (limit > Number(row.amount)) await q.query('UPDATE coach_credits SET amount = $2::int, remaining = remaining + $2::int - amount WHERE id = $1', [row.id, limit]); return; }
  if (!limit) return;
  await add(q, {userId: user.id, kind: 'monthly', amount: limit, from: now, until: endsAt, period});
  if (!(Number(limitOf(user, 'coach.rollover_months', now)) > 0)) return;
  // Only last month's own allowance moves on, once: a rollover row is never rolled again.
  const left = Number((await q.query("SELECT remaining FROM coach_credits WHERE user_id = $1 AND kind = 'monthly' AND period = $2", [user.id, prev])).rows[0]?.remaining || 0);
  if (left) await add(q, {userId: user.id, kind: 'rollover', amount: Math.min(left, limit), from: now, until: endsAt, period});
}
const open = 'user_id = $1 AND remaining > 0 AND valid_from <= $2 AND expires_at > $2';

// -> the id of the credit used, or null when none is left.
export const spend = (db, user, now = Date.now()) => db.tx(async q => {
  await lock(q, user.id); await ensureMonth(q, user, now);
  const at = new Date(now).toISOString(), c = (await q.query(`SELECT id FROM coach_credits WHERE ${open} ORDER BY expires_at, valid_from, id LIMIT 1`, [user.id, at])).rows[0];
  if (!c) return null;
  await q.query('UPDATE coach_credits SET remaining = remaining - 1 WHERE id = $1', [c.id]);
  return c.id;
});
export const giveBack = (db, id) => db.query('UPDATE coach_credits SET remaining = remaining + 1 WHERE id = $1 AND remaining < amount', [id]);

export const allowance = (db, user, now = Date.now()) => db.tx(async q => {
  await lock(q, user.id); await ensureMonth(q, user, now);
  const {period, endsAt} = monthOf(now);
  const rows = (await q.query(`SELECT kind, amount, remaining, expires_at FROM coach_credits WHERE user_id = $1 AND expires_at > $2 ORDER BY expires_at`, [user.id, new Date(now).toISOString()])).rows;
  const left = rows.reduce((a, r) => a + Number(r.remaining), 0), total = rows.reduce((a, r) => a + Number(r.amount), 0);
  return {period, total, used: total - left, left, resetsAt: new Date(endsAt).toISOString(), daysUntilReset: Math.max(1, Math.ceil((endsAt - now) / DAY)), nearLimit: total > 0 && left <= total * 0.2,
    extra: rows.filter(r => r.kind !== 'monthly').map(r => ({kind: r.kind, left: Number(r.remaining), until: new Date(r.expires_at).toISOString()})), topup: topupOn()};
});
export async function grantTopup(q, userId, order, now) { const p = PRODUCTS[order.productId]; await add(q, {userId, kind: 'topup', amount: p.messages, from: now, until: now + p.days * DAY, order: order.reference}); return now + p.days * DAY; }
// A refunded top-up takes back only what is left of it; messages already used stay used.
export const revokeTopup = async (q, reference) => (await q.query('UPDATE coach_credits SET remaining = 0 WHERE order_reference = $1 AND remaining > 0', [reference])).rowCount > 0;
export async function grantGift(q, userId, amount, days, now = Date.now()) { await add(q, {userId, kind: 'gift', amount, from: now, until: now + days * DAY}); }
// For the learner's own data export: their messages, not the payment ids.
export const exportCredits = async (q, userId) => (await q.query('SELECT kind, amount, remaining, valid_from, expires_at FROM coach_credits WHERE user_id = $1 ORDER BY valid_from', [userId])).rows;
