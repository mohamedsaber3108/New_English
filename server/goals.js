// STATUS 4.7: the learner's own daily goal in minutes and a streak freeze they use on purpose (one per week).
// Off unless STREAK_FREEZE=on. State: one meta row per learner (server/streakfreeze.js).
// Minutes are an estimate: an activity counts metrics.minutes when the app sends it (1 to 60), otherwise a default for
// its kind. They only fill the learner's own goal ring; they give no XP, so a wrong number gains nothing.
import express from 'express';
import {learnerDay} from './learning.js';
import {lockMeta} from './db/repo.js';
import {streakFreezeEnabled, readState, cleanState, freezeKey, freezeCheck, MIN_GOAL, MAX_GOAL} from './streakfreeze.js';

export const DEFAULT_MINUTES = {simulation: 5, coach: 5, story: 4, writing: 6, pronunciation: 3};
export const FALLBACK_MINUTES = 3, MAX_ACTIVITY_MINUTES = 60;
export const minutesOf = a => {
  const m = Number(a?.metrics?.minutes);
  return Number.isFinite(m) && m >= 1 ? Math.min(MAX_ACTIVITY_MINUTES, Math.round(m)) : (DEFAULT_MINUTES[a?.kind] ?? FALLBACK_MINUTES);
};
const bad = (status, message) => Object.assign(Error(message), {status});

export function createGoals({now = Date.now} = {}) {
  const today = () => learnerDay(now());
  async function activity(q, userId, day) {
    return (await q.query("SELECT kind, metrics FROM learning_activities WHERE user_id = $1 AND day = $2 AND kind NOT IN ('legacy', 'bonus')", [userId, day])).rows;
  }
  async function activeDays(q, userId) {
    return new Set((await q.query("SELECT DISTINCT day FROM learning_activities WHERE user_id = $1 AND kind NOT IN ('legacy', 'bonus') ORDER BY day DESC LIMIT 400", [userId])).rows.map(r => r.day));
  }
  async function state(db, user) {
    const day = today(), s = await readState(db, user.id);
    const todayMinutes = (await activity(db, user.id, day)).reduce((n, a) => n + minutesOf(a), 0);
    const check = freezeCheck(s, await activeDays(db, user.id), day);
    return {goalMinutes: s.goal, todayMinutes, doneToday: s.goal != null && todayMinutes >= s.goal, estimate: true, minGoal: MIN_GOAL, maxGoal: MAX_GOAL,
      freeze: {available: check.ok, day: check.ok ? check.day : null, reason: check.ok ? null : check.reason}, frozenDays: s.days};
  }
  async function setGoal(db, user, minutes) {
    if (minutes === null) { /* clear the goal */ }
    else if (!Number.isInteger(minutes) || minutes < MIN_GOAL || minutes > MAX_GOAL) throw bad(400, `Choose a goal between ${MIN_GOAL} and ${MAX_GOAL} minutes.`);
    await db.tx(async q => {
      const s = cleanState(await lockMeta(q, freezeKey(user.id)));
      await q.query('UPDATE meta SET value = $2::jsonb WHERE key = $1', [freezeKey(user.id), JSON.stringify({...s, goal: minutes})]);
    });
    return state(db, user);
  }
  async function freeze(db, user) {
    await db.tx(async q => {
      await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
      const s = cleanState(await lockMeta(q, freezeKey(user.id)));
      const check = freezeCheck(s, await activeDays(q, user.id), today());
      if (!check.ok) throw bad(409, {not_missed: 'Yesterday is not a missed day.', no_streak: 'There is no streak to protect.', used_this_week: 'You already used this week\'s freeze.'}[check.reason]);
      await q.query('UPDATE meta SET value = $2::jsonb WHERE key = $1', [freezeKey(user.id), JSON.stringify({...s, days: [check.day, ...s.days].slice(0, 30)})]);
    });
    return state(db, user);
  }
  return {state, setGoal, freeze};
}

export function goalsRouter(customer, {log = () => {}, env = process.env, service = createGoals()} = {}) {
  const router = express.Router();
  const gate = (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); return streakFreezeEnabled(env) ? next() : res.status(404).json({error: 'Not found.'}); };
  const send = async (res, fn) => { try { res.json(await fn()); } catch (e) { if (!e.status) log('error', 'goal failed', {error: String(e?.message || e).slice(0, 200)}); res.status(e.status || 503).json({error: e.status ? e.message : 'This service is not available right now. Please try again.'}); } };
  router.get('/customer/goal', gate, customer.requireUser, (req, res) => send(res, async () => service.state(await customer.db(), req.customer)));
  router.put('/customer/goal', gate, customer.requireUser, (req, res) => send(res, async () => {
    const m = req.body?.minutes;
    return service.setGoal(await customer.db(), req.customer, m === null ? null : (typeof m === 'number' ? m : NaN));
  }));
  router.post('/customer/streak/freeze', gate, customer.requireUser, (req, res) => send(res, async () => service.freeze(await customer.db(), req.customer)));
  return router;
}
