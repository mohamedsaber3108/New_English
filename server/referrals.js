// STATUS 4.8: referral codes. A friend who signs up with your code and then pays gives you a free week.
// Off unless REFERRALS=on. Tables: referral_codes and referrals (migration 029).
// Rules (defaults taken, owner may change): the code is used within 14 days of sign-up, before the first payment, once per
// learner, never your own; the reward is 7 days, once per referred learner, at most 8 weeks per sender.
// The reward is added to the sender's English entitlement (or a week of Essential if they have none). It runs inside the
// payment transaction behind a savepoint, so a problem here can never undo a payment.
import {randomInt, randomUUID} from 'node:crypto';
import express from 'express';
import * as repo from './db/repo.js';
import {learnerDay} from './learning.js';
import {lockMeta} from './db/repo.js';

export const referralsEnabled = (env = process.env) => String(env.REFERRALS || '').toLowerCase() === 'on';
export const REWARD_DAYS = 7, MAX_REWARDS = 8, USE_WITHIN_DAYS = 14, MAX_BAD_TRIES_PER_DAY = 10;
const DAY = 86400000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = (pick = randomInt) => Array.from({length: 8}, () => ALPHABET[pick(ALPHABET.length)]).join('');
export const cleanCode = raw => String(raw || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 8);
const bad = (status, message) => Object.assign(Error(message), {status});
const shortName = name => { const f = String(name || '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().split(/\s+/)[0] || 'A friend'; return f.includes('@') ? 'A friend' : f.slice(0, 16); };

export async function codeFor(db, userId) {
  const have = (await db.query('SELECT code FROM referral_codes WHERE user_id = $1', [userId])).rows[0];
  if (have) return have.code;
  for (let i = 0; i < 8; i++) {
    const r = await db.query('INSERT INTO referral_codes (user_id, code) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING code', [userId, newCode()]);
    if (r.rows[0]) return r.rows[0].code;
    const again = (await db.query('SELECT code FROM referral_codes WHERE user_id = $1', [userId])).rows[0];
    if (again) return again.code;
  }
  throw bad(503, 'Could not make a referral code. Try again.');
}

export async function summary(db, userId) {
  const r = (await db.query(`SELECT count(*) AS invited, count(*) FILTER (WHERE rewarded_at IS NOT NULL) AS rewarded, COALESCE(sum(reward_days), 0) AS days FROM referrals WHERE referrer_id = $1`, [userId])).rows[0];
  const mine = (await db.query('SELECT r.created_at, r.rewarded_at, u.name FROM referrals r JOIN users u ON u.id = r.referred_id WHERE r.referrer_id = $1 ORDER BY r.created_at DESC LIMIT 20', [userId])).rows;
  return {code: await codeFor(db, userId), invited: Number(r.invited), rewarded: Number(r.rewarded), daysEarned: Number(r.days), rewardDays: REWARD_DAYS, maxRewards: MAX_REWARDS,
    friends: mine.map(x => ({name: shortName(x.name), joinedAt: new Date(x.created_at).toISOString().slice(0, 10), rewarded: !!x.rewarded_at}))};
}

export async function redeem(db, user, rawCode, {now = Date.now} = {}) {
  const code = cleanCode(rawCode);
  return db.tx(async q => {
    await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const key = `referral-tries:${user.id}`, day = learnerDay(now()), t = await lockMeta(q, key), tries = t?.day === day ? t.n : 0;
    if (tries >= MAX_BAD_TRIES_PER_DAY) throw bad(429, 'Too many tries. Try again tomorrow.');
    const fail = async (status, message) => { await q.query('UPDATE meta SET value = $2::jsonb WHERE key = $1', [key, JSON.stringify({day, n: tries + 1})]); return {fail: {status, message}}; };
    if (code.length !== 8) return fail(400, 'Enter the 8-character code.');
    const owner = (await q.query('SELECT user_id FROM referral_codes WHERE code = $1', [code])).rows[0];
    if (!owner) return fail(404, 'No learner has that code.');
    if (owner.user_id === user.id) return fail(400, 'That is your own code. Share it with a friend.');
    const me = (await q.query('SELECT created_at FROM users WHERE id = $1', [user.id])).rows[0];
    if (!me || now() - new Date(me.created_at).getTime() > USE_WITHIN_DAYS * DAY) return fail(409, `A code can be used in the first ${USE_WITHIN_DAYS} days after sign-up.`);
    if ((await q.query('SELECT 1 FROM referrals WHERE referred_id = $1', [user.id])).rows.length) return fail(409, 'You already used a code.');
    if ((await q.query("SELECT 1 FROM orders WHERE user_id = $1 AND status = 'paid' LIMIT 1", [user.id])).rows.length || (await q.query('SELECT 1 FROM entitlements WHERE user_id = $1 LIMIT 1', [user.id])).rows.length) return fail(409, 'A code must be used before your first subscription.');
    await q.query('INSERT INTO referrals (id, referrer_id, referred_id, code) VALUES ($1,$2,$3,$4)', [randomUUID(), owner.user_id, user.id, code]);
    return {ok: true};
  }).then(r => { if (r.fail) throw bad(r.fail.status, r.fail.message); return {ok: true, message: 'Code accepted. Your friend gets a free week when you subscribe.'}; });
}

// Called inside the payment transaction (q) after the buyer's entitlement is saved. Never throws, never blocks a payment.
// Returns {rewarded: true, referrerId, days} or {rewarded: false, reason}.
export async function rewardOnPayment(q, userId, order, {env = process.env, now = Date.now} = {}) {
  if (!referralsEnabled(env)) return {rewarded: false, reason: 'off'};
  try {
    await q.query('SAVEPOINT referral_reward');
    const ref = (await q.query('SELECT id, referrer_id FROM referrals WHERE referred_id = $1 AND rewarded_at IS NULL FOR UPDATE', [userId])).rows[0];
    if (!ref) { await q.query('RELEASE SAVEPOINT referral_reward'); return {rewarded: false, reason: 'none'}; }
    const done = Number((await q.query('SELECT count(*) AS n FROM referrals WHERE referrer_id = $1 AND rewarded_at IS NOT NULL', [ref.referrer_id])).rows[0].n);
    if (done >= MAX_REWARDS) { await q.query('RELEASE SAVEPOINT referral_reward'); return {rewarded: false, reason: 'cap'}; }
    const language = order?.language || 'English', t = now();
    const prior = (await q.query('SELECT plan, expires_at, order_reference, source, granted_by, granted_at, catalog_versions FROM entitlements WHERE user_id = $1 AND language = $2 FOR UPDATE', [ref.referrer_id, language])).rows[0];
    const base = prior ? Math.max(t, Number(prior.expires_at)) : t, expiresAt = base + REWARD_DAYS * DAY;
    await repo.entitlements.set(q, ref.referrer_id, language, prior
      ? {plan: prior.plan, expiresAt, orderReference: prior.order_reference, source: prior.source, grantedBy: prior.granted_by, grantedAt: prior.granted_at, catalogVersions: prior.catalog_versions}
      : {plan: 'essential', expiresAt, source: 'referral'});
    await q.query('UPDATE referrals SET rewarded_at = now(), order_reference = $2, reward_days = $3 WHERE id = $1', [ref.id, order?.reference || null, REWARD_DAYS]);
    await q.query('RELEASE SAVEPOINT referral_reward');
    return {rewarded: true, referrerId: ref.referrer_id, days: REWARD_DAYS};
  } catch {
    try { await q.query('ROLLBACK TO SAVEPOINT referral_reward'); await q.query('RELEASE SAVEPOINT referral_reward'); } catch { /* the payment transaction decides */ }
    return {rewarded: false, reason: 'error'};
  }
}

export function referralsRouter(customer, {log = () => {}, env = process.env} = {}) {
  const router = express.Router();
  const gate = (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); return referralsEnabled(env) ? next() : res.status(404).json({error: 'Not found.'}); };
  const send = async (res, fn) => { try { res.json(await fn()); } catch (e) { if (!e.status) log('error', 'referral failed', {error: String(e?.message || e).slice(0, 200)}); res.status(e.status || 503).json({error: e.status ? e.message : 'This service is not available right now. Please try again.'}); } };
  router.get('/customer/referral', gate, customer.requireUser, (req, res) => send(res, async () => summary(await customer.db(), req.customer.id)));
  router.post('/customer/referral/redeem', gate, customer.requireUser, (req, res) => send(res, async () => redeem(await customer.db(), req.customer, req.body?.code)));
  return router;
}
