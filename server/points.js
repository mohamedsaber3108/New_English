// FEA-11: the learning points ledger (migration 014), behind POINTS_LEDGER=true. Points reward learning (practice,
// retrieval, speaking, a better pronunciation score); they are separate from money: no amount, no currency, no link
// to wallets or orders. See docs/POINTS.md.
//
// Anti-farming: (1) the same source can earn a rule's points only once (UNIQUE user, rule, source), so repeating an
// activity on the same day, or grading the same card twice in a day, earns nothing more; (2) each rule has a daily cap
// per learner (Cairo learner day); (3) awards happen inside the learner's own write transaction, with the learner row
// locked, so parallel requests cannot pass the cap together. Manual changes are admin-only, with a reason, step-up and
// an audit row (server/admin.js).
//
// The rules are configurable: POINTS_RULES (JSON) can change the points and the daily cap of a known rule, as positive
// whole numbers; anything else keeps the default. Default taken, owner may change.
import {randomUUID} from 'node:crypto';
import {scoreOf} from './learnermodel.js';

export const DEFAULT_RULES = Object.freeze({
  practice: Object.freeze({points: 10, dailyCap: 10}),                 // a finished activity, once per ref per day
  speaking: Object.freeze({points: 15, dailyCap: 3}),                  // a pronunciation activity, once per ref per day
  'pronunciation-improved': Object.freeze({points: 20, dailyCap: 2}),  // a better score than the last one on that ref
  retrieval: Object.freeze({points: 2, dailyCap: 50}),                 // a review card remembered, once per card per day
});
export const MANUAL_REASONS = ['correction', 'goodwill', 'data-error', 'other'];
export const MANUAL_MAX = 10000;

// Limits for POINTS_RULES: points up to 100000 (the table's delta range), at most 100 awards a day per rule.
export const MAX_RULE_POINTS = 100000, MAX_DAILY_CAP = 100;
const inRange = (v, max) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= max;
// The rules in force: the defaults, with valid overrides from POINTS_RULES. An override with any bad or oversized value
// is ignored as a whole: that rule keeps its default (points and cap together).
export function rulesFrom(env = process.env) {
  let over = {};
  try { over = env.POINTS_RULES ? JSON.parse(env.POINTS_RULES) : {}; } catch { over = {}; }
  return Object.fromEntries(Object.entries(DEFAULT_RULES).map(([id, r]) => {
    const o = over && typeof over === 'object' && over[id] && typeof over[id] === 'object' ? over[id] : null;
    const points = o && 'points' in o ? o.points : r.points, dailyCap = o && 'dailyCap' in o ? o.dailyCap : r.dailyCap;
    const ok = inRange(points, MAX_RULE_POINTS) && inRange(dailyCap, MAX_DAILY_CAP);
    return [id, ok ? {points, dailyCap} : {points: r.points, dailyCap: r.dailyCap}];
  }));
}
export const pointsLedgerEnabled = (env = process.env) => env.POINTS_LEDGER === 'true';

// ---- data (plain SQL, the same on PGlite and PostgreSQL) ----
const lockUser = (q, userId) => q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
const countToday = async (q, userId, rule, day) => Number((await q.query('SELECT count(*) AS n FROM points_ledger WHERE user_id = $1 AND rule = $2 AND day = $3', [userId, rule, day])).rows[0].n);
const insert = async (q, row) => (await q.query('INSERT INTO points_ledger (id, user_id, delta, rule, source, day, actor, reason, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (user_id, rule, source) DO NOTHING',
  [row.id, row.userId, row.delta, row.rule, row.source, row.day, row.actor ?? null, row.reason ?? null, row.createdAt])).rowCount > 0;
export const balance = async (q, userId) => Number((await q.query('SELECT COALESCE(sum(delta), 0) AS n FROM points_ledger WHERE user_id = $1', [userId])).rows[0].n);
// What the learner may see of their own rows: no admin id and no reason.
export const recent = async (q, userId, limit = 20) => (await q.query('SELECT rule, delta, day, created_at FROM points_ledger WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2', [userId, limit])).rows
  .map(r => ({rule: r.rule, delta: Number(r.delta), day: r.day, createdAt: new Date(r.created_at).toISOString()}));
const todayCounts = async (q, userId, day) => Object.fromEntries((await q.query('SELECT rule, count(*) AS n FROM points_ledger WHERE user_id = $1 AND day = $2 GROUP BY rule', [userId, day])).rows.map(r => [r.rule, Number(r.n)]));

// Awards one rule's points for one source, if the flag is on, the source is new and today's cap is not reached.
// q must be the caller's transaction. Returns {rule, points} or null.
export async function award(q, {userId, rule, source, day, now = Date.now(), env = process.env}) {
  if (!pointsLedgerEnabled(env)) return null;
  const r = rulesFrom(env)[rule];
  if (!r) return null;
  await lockUser(q, userId);
  if (await countToday(q, userId, rule, day) >= r.dailyCap) return null;
  const ok = await insert(q, {id: randomUUID(), userId, delta: r.points, rule, source: String(source).slice(0, 120), day, createdAt: new Date(now).toISOString()});
  return ok ? {rule, points: r.points} : null;
}

// The awards for one recorded activity (inside recordActivity's transaction): practice; for a pronunciation activity
// also speaking and, when its score beats the learner's previous scored one on the same ref, pronunciation-improved.
export async function awardActivity(q, {userId, activity, day, now = Date.now(), env = process.env}) {
  if (!pointsLedgerEnabled(env) || activity.kind === 'legacy') return [];
  const out = [];
  const add = r => { if (r) out.push(r); };
  add(await award(q, {userId, rule: 'practice', source: `${activity.ref}:${day}`, day, now, env}));
  if (activity.kind === 'pronunciation') {
    add(await award(q, {userId, rule: 'speaking', source: `${activity.ref}:${day}`, day, now, env}));
    const score = scoreOf(activity.metrics);
    if (score !== null) {
      const prev = (await q.query("SELECT metrics FROM learning_activities WHERE user_id = $1 AND kind = 'pronunciation' AND ref = $2 AND id <> $3 AND (created_at, id) < ($4::timestamptz, $3) ORDER BY created_at DESC, id DESC LIMIT 20", [userId, activity.ref, activity.id, activity.createdAt])).rows
        .map(r => scoreOf(r.metrics)).find(s => s !== null);
      if (prev !== undefined && score > prev) add(await award(q, {userId, rule: 'pronunciation-improved', source: activity.id, day, now, env}));
    }
  }
  return out;
}

// A manual change by an admin (inside the admin action's transaction). Refuses a change that would take the balance
// below 0. The source is the new row id, so every manual change is its own row.
export async function adjust(q, {userId, delta, reason, actor, day, now = Date.now()}) {
  await lockUser(q, userId);
  const before = await balance(q, userId);
  if (before + delta < 0) return {error: 'The balance cannot go below 0.', before};
  const id = randomUUID();
  await insert(q, {id, userId, delta, rule: 'manual', source: id, day, actor, reason, createdAt: new Date(now).toISOString()});
  return {id, before, after: before + delta};
}

// The note loses control characters (C0, DEL, C1) and invisible or direction characters (U+061C, U+200B-U+200F,
// U+202A-U+202E, U+2060-U+206F, U+FEFF), the same list as the placement override note.
// Validates a manual change body: a whole delta (not 0, at most MANUAL_MAX either way), a reason from the list, and a
// 3-200 character note only with 'other'.
export function manualFrom(body = {}) {
  // a real JSON number only: true, [5], "5" and 2.5 are refused
  const delta = typeof body?.delta === 'number' ? body.delta : NaN;
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > MANUAL_MAX) return {error: `Points must be a whole number from -${MANUAL_MAX} to ${MANUAL_MAX}, not 0.`};
  const reason = String(body?.reason ?? '').trim();
  if (!MANUAL_REASONS.includes(reason)) return {error: `Choose a reason: ${MANUAL_REASONS.join(', ')}.`};
  const note = body?.note == null ? '' : String(body.note).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (reason !== 'other' && note) return {error: 'A note is only for the reason "other".'};
  if (reason === 'other' && (note.length < 3 || note.length > 200)) return {error: 'With "other", add a note of 3 to 200 characters.'};
  return {delta, reason, ...(reason === 'other' ? {note} : {})};
}

// For the learner's data export: every points row (rule, points, source, day, time) and the total. The admin id and
// the reason of a manual row are not the learner's data and stay in the audit log, as for the placement override.
// With the table missing (the 014 down file has run) the export still works: no points, {total: 0, rows: []}.
export async function exportRows(q, userId) {
  let raw;
  try { raw = (await q.query('SELECT rule, delta, source, day, created_at FROM points_ledger WHERE user_id = $1 ORDER BY created_at, id', [userId])).rows; }
  catch (e) { if (e?.code === '42P01' || /points_ledger.*does not exist|does not exist.*points_ledger/i.test(e?.message || '')) return {total: 0, rows: []}; throw e; }
  const rows = raw
    .map(r => ({rule: r.rule, delta: Number(r.delta), source: r.rule === 'manual' ? 'manual' : r.source, day: r.day, createdAt: new Date(r.created_at).toISOString()}));
  return {total: rows.reduce((n, r) => n + r.delta, 0), rows};
}

// The learner's own summary: balance, today's count per rule with its cap, recent rows (no admin, no reason).
export async function summary(q, userId, day, env = process.env) {
  const rules = rulesFrom(env), counts = await todayCounts(q, userId, day);
  return {balance: await balance(q, userId), today: Object.fromEntries(Object.entries(rules).map(([id, r]) => [id, {count: counts[id] || 0, cap: r.dailyCap, points: r.points}])), recent: await recent(q, userId)};
}
