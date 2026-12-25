// Step 2.5 (MISSIONS=on): three missions a day that fit the learner. One at their level, one that repairs something (due
// words, or a scene worth a second try), and one they choose from two. The server checks each one from what it recorded or
// measured itself: no check, no reward. The streak does not depend on them. /platform/challenge stays for older clients.
import {randomUUID} from 'node:crypto';
import {learnerDay} from '../learning.js';
import {addDays} from '../nextactivity.js';
import {isFree} from '../../client/src/freePlan.js';
import {hash} from './challenges.js';
import {checkText, sceneDone, retryDone, reviewedSince, dayStart} from './tasks.js';
import {activityFor} from './seasons.js';
import {can} from '../catalog.js';

export const missionsOn = (env = process.env) => env.MISSIONS === 'on';
export const NO_REPEAT_DAYS = 14, BONUS_XP = 10, HARD_AFTER = 100, HARD_BELOW = 30;
const LEVELS = ['A1', 'A2', 'B1', 'B2'], CHECKS = ['voice', 'situation', 'listen', 'write', 'review', 'retry'];
const bad = (status, msg, more) => Object.assign(Error(msg), {status, ...more});
const levelOf = l => l === 'C1' || l === 'C2' ? 'B2' : LEVELS.includes(l) ? l : 'A2';

export function validateMission(m) {
  const t = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max, c = m?.check, out = [];
  for (const k of ['title', 'titleAr', 'do']) if (!t(m?.[k], 200)) out.push(`${k}: text, up to 200 characters.`);
  if (!LEVELS.includes(m?.level)) out.push('level: A1, A2, B1 or B2.');
  if (!Number.isInteger(m?.minutes) || m.minutes < 1 || m.minutes > 30) out.push('minutes: 1 to 30.');
  if (!CHECKS.includes(c?.type)) return [...out, `check.type: ${CHECKS.join(', ')}.`];
  if (['situation', 'retry'].includes(c.type) && !t(c.id, 40)) out.push('check.id: a scene id.');
  if (['voice', 'listen'].includes(c.type) && !(t(c.text, 200) && Number.isInteger(c.minScore) && c.minScore >= 30 && c.minScore <= 100)) out.push('check: text, and minScore from 30 to 100.');
  if (c.type === 'write' && !(Number.isInteger(c.minWords) && c.minWords >= 5 && c.minWords <= 300 && (c.include === undefined || (Array.isArray(c.include) && c.include.every(w => t(w, 30)))))) out.push('check: minWords from 5 to 300, and include as a list of words.');
  if (c.type === 'review' && !(Number.isInteger(c.cards) && c.cards >= 1 && c.cards <= 50)) out.push('check.cards: 1 to 50.');
  return out;
}

// Pure: the missions this learner can do today, in a daily order. ctx: {level, scenes:Set, due, played:Set (before today), recent:Set}
export function candidates(list, ctx, seed) {
  const ok = m => { const c = m.check; return c.type === 'situation' ? ctx.scenes.has(c.id) : c.type === 'retry' ? ctx.scenes.has(c.id) && ctx.played.has(c.id) : c.type === 'review' ? ctx.due >= c.cards : true; };
  const at = LEVELS.indexOf(levelOf(ctx.level)), far = m => Math.abs(LEVELS.indexOf(m.level) - at);
  return list.filter(ok).filter(m => m.check.type === 'retry' || !ctx.recent.has(m.id)).sort((a, b) => far(a) - far(b) || hash(seed + a.id) - hash(seed + b.id));
}
export function pickDay(list, ctx, seed) {
  const all = candidates(list, ctx, seed), used = new Set(), kinds = new Set();
  const take = test => { const m = all.find(x => !used.has(x.id) && !kinds.has(x.check.type) && test(x)); if (m) { used.add(m.id); kinds.add(m.check.type); } return m; };
  const repair = m => ['review', 'retry'].includes(m.check.type);
  const second = all.some(m => repair(m)) ? null : undefined;
  const one = take(m => !repair(m) && m.level === levelOf(ctx.level)) || take(m => !repair(m)), two = (second === null && take(repair)) || take(() => true), three = take(() => true);
  // the second choice for slot 3: another kind too, when there is one
  const other = all.find(m => !used.has(m.id) && !kinds.has(m.check.type)) || all.find(m => !used.has(m.id) && three && m.check.type === three.check.type);
  return [one, two, three].map((m, i) => m && {slot: i + 1, id: m.id, other: i === 2 ? other?.id || null : null}).filter(Boolean);
}

const row = r => ({slot: Number(r.slot), id: r.mission_id, other: r.other_id, swapped: r.swapped, startedAt: r.started_at, doneAt: r.done_at});
const today3 = async (q, userId, day) => (await q.query('SELECT * FROM mission_days WHERE user_id = $1 AND day = $2 ORDER BY slot', [userId, day])).rows.map(row);
async function context(q, repo, user, day, scenes) {
  const {due} = await repo.learning.cardCounts(q, user.id, Date.now());
  const recent = (await q.query('SELECT DISTINCT mission_id FROM mission_days WHERE user_id = $1 AND day > $2 AND day < $3', [user.id, addDays(day, -NO_REPEAT_DAYS), day])).rows.map(r => r.mission_id);
  const played = (await q.query('SELECT DISTINCT situation_id FROM scene_plays WHERE user_id = $1 AND created_at < $2', [user.id, new Date(dayStart(day)).toISOString()])).rows.map(r => r.situation_id);
  return {level: user.profile?.level, scenes, due, played: new Set(played), recent: new Set(recent)};
}
export async function ensureDay(db, repo, user, {day, list, scenes}) {
  const have = await today3(db, user.id, day);
  if (have.length) return have;
  const picks = pickDay(list, await context(db, repo, user, day, scenes), user.id + day);
  await db.tx(async q => { for (const p of picks) await q.query('INSERT INTO mission_days (user_id, day, slot, mission_id, other_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [user.id, day, p.slot, p.id, p.other]); });
  return today3(db, user.id, day);
}

const youCan = (m, scene) => { const c = m.check, low = s => s.charAt(0).toLowerCase() + s.slice(1);
  return c.type === 'situation' && scene ? `You can now ${low(scene.goal)}` : c.type === 'voice' ? `You can now say this clearly: "${c.text}"` : c.type === 'listen' ? 'You can now catch a sentence like this by ear.' : c.type === 'write' ? 'You can now write this by yourself.' : c.type === 'review' ? `You brought back ${c.cards} words before you forgot them.` : 'You did it as well as the first time, or better.'; };
const publicMission = (m, scene) => m && {id: m.id, level: m.level, title: m.title, titleAr: m.titleAr, do: m.do, minutes: m.minutes, check: m.check, sceneTitle: scene?.title};

// Has this mission really been done? Throws a clear 409 when not.
export async function verify(q, userId, m, {text, day}) {
  const c = m.check, since = new Date(dayStart(day)).toISOString();
  if (c.type === 'situation') { if (!await sceneDone(q, userId, c.id, {minStars: c.minStars || 1, since})) throw bad(409, `Finish the scene today with ${c.minStars || 1} stars first.`); return {}; }
  if (c.type === 'retry') { if (!await retryDone(q, userId, c.id, since)) throw bad(409, 'Play the scene again today. It counts when the score is the same as your first time, or better.'); return {}; }
  if (c.type === 'review') { const n = await reviewedSince(q, userId, dayStart(day)); if (n < c.cards) throw bad(409, `You reviewed ${n} words today. You need ${c.cards}.`); return {}; }
  const r = checkText(c, text); if (!r.ok) throw bad(409, r.need, {score: r.score}); return r;
}
export async function complete(db, user, m, slot, {text, day}) {
  const r = await verify(db, user.id, m, {text, day});
  return db.tx(async q => {
    const fresh = (await q.query('UPDATE mission_days SET done_at = now(), other_id = NULL, started_at = COALESCE(started_at, now()) WHERE user_id = $1 AND day = $2 AND slot = $3 AND mission_id = $4 AND done_at IS NULL RETURNING slot', [user.id, day, slot, m.id])).rows.length > 0;
    if (fresh) await q.query(`INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,$3,'bonus',$4,$5,'Functional English','[]'::jsonb,'Mission done',$6::jsonb,$7,$8,now()) ON CONFLICT DO NOTHING`,
      [randomUUID(), user.id, `mission-${day}-${slot}`, `mission-${m.id}`.slice(0, 40), m.title.slice(0, 120), JSON.stringify({engine: 'missions'}), BONUS_XP, day]);
    return {fresh, score: r.score};
  });
}

// ---------------- the week: one goal the learner picks from two, and one real-life task
export const monday = day => addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));
const VOICE = `kind = 'pronunciation' AND (metrics->>'score') ~ '^[0-9]{1,3}$'`;
export async function goalProgress(q, userId, goal, week) {
  const from = new Date(dayStart(week)).toISOString(), to = new Date(dayStart(addDays(week, 7))).toISOString(), g = goal.goal;
  const one = async (sql, more = []) => Number((await q.query(sql, [userId, from, to, ...more])).rows[0]?.n) || 0;
  const acts = where => one(`SELECT count(*) AS n FROM learning_activities WHERE user_id = $1 AND created_at >= $2 AND created_at < $3 AND ${where}`);
  switch (g.of) {
    case 'situation': return one(`SELECT count(*) AS n FROM scene_plays WHERE user_id = $1 AND created_at >= $2 AND created_at < $3 AND status = 'success' ${g.withoutHints ? 'AND NOT helped' : ''}`);
    case 'retry': return one(`SELECT count(*) AS n FROM scene_plays p WHERE p.user_id = $1 AND p.created_at >= $2 AND p.created_at < $3 AND p.score >= (SELECT f.score FROM scene_plays f WHERE f.user_id = $1 AND f.situation_id = p.situation_id ORDER BY f.created_at LIMIT 1) AND EXISTS (SELECT 1 FROM scene_plays e WHERE e.user_id = $1 AND e.situation_id = p.situation_id AND e.created_at < p.created_at)`);
    case 'voice': return acts(`${VOICE} AND (metrics->>'score')::int >= ${Number(g.minScore) || 0}`);
    case 'review': return one('SELECT count(*) AS n FROM review_events WHERE user_id = $1 AND created_at >= $2 AND created_at < $3');
    case 'error-bank': return one('SELECT count(DISTINCT item_id) AS n FROM error_events WHERE user_id = $1 AND created_at >= $2 AND created_at < $3 AND was_right');
    case 'spoken-minutes': return Math.floor(await one(`SELECT COALESCE(sum(LEAST(600, (metrics->>'seconds')::numeric)), 0) AS n FROM learning_activities WHERE user_id = $1 AND created_at >= $2 AND created_at < $3 AND (metrics->>'seconds') ~ '^[0-9]{1,4}$'`) / 60);
    case 'kinds': { // from the missions done this week
      const ids = (await q.query('SELECT DISTINCT mission_id FROM mission_days WHERE user_id = $1 AND day >= $2 AND day < $3 AND done_at IS NOT NULL', [userId, week, addDays(week, 7)])).rows.map(r => r.mission_id);
      return new Set(ids.map(id => goal.types?.[id]).filter(k => g.kinds.includes(k))).size; }
    case 'missions-together': return Number((await q.query(`SELECT COALESCE(max(n), 0) AS n FROM (SELECT f.id, (SELECT count(*) FROM mission_days d WHERE d.user_id IN ($1, f.id) AND d.day >= $2 AND d.day < $3 AND d.done_at IS NOT NULL) AS n FROM (SELECT CASE WHEN requester_id = $1 THEN addressee_id ELSE requester_id END AS id FROM friendships WHERE (requester_id = $1 OR addressee_id = $1) AND status = 'accepted') f) x`, [userId, week, addDays(week, 7)])).rows[0].n);
    default: return 0;
  }
}
const needsSwitch = g => g.goal.of !== 'error-bank' || process.env.ERROR_BANK === 'on';
export async function weekView(q, user, {week, goals, real, daily, friends}) {
  const w = (await q.query('SELECT * FROM mission_weeks WHERE user_id = $1 AND week = $2', [user.id, week])).rows[0], seed = user.id + week;
  const pool = goals.filter(needsSwitch).filter(g => g.goal.of !== 'missions-together' || friends > 0).sort((a, b) => hash(seed + a.id) - hash(seed + b.id));
  const chosen = w?.goal_id ? goals.find(g => g.id === w.goal_id) : null, lv = levelOf(user.profile?.level);
  const used = new Set((await q.query('SELECT real_id FROM mission_weeks WHERE user_id = $1 AND real_done IS NOT NULL', [user.id])).rows.map(r => r.real_id));
  const at = LEVELS.indexOf(lv), task = (w?.real_id && real.find(r => r.id === w.real_id)) || real.filter(r => !used.has(r.id) && LEVELS.indexOf(r.level) <= at).sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level) || hash(seed + a.id) - hash(seed + b.id))[0] || null;
  let goal = null;
  if (chosen) { const n = await goalProgress(q, user.id, {...chosen, types: Object.fromEntries(daily.map(m => [m.id, m.check.type]))}, week), done = n >= chosen.goal.count;
    if (done && !w.goal_done) await q.query('UPDATE mission_weeks SET goal_done = now() WHERE user_id = $1 AND week = $2 AND goal_done IS NULL', [user.id, week]);
    goal = {id: chosen.id, title: chosen.title, titleAr: chosen.titleAr, count: chosen.goal.count, now: Math.min(n, chosen.goal.count), done: done || !!w.goal_done}; }
  return {week, goal, choices: chosen ? [] : pool.slice(0, 2).map(g => ({id: g.id, title: g.title, titleAr: g.titleAr})), real: task && {id: task.id, task: task.task, taskAr: task.taskAr, question: task.question, done: !!w?.real_done && w.real_id === task.id},
    realBadges: used.size};
}
export async function exportMissions(q, userId) {
  return {daily: (await q.query('SELECT day, slot, mission_id, done_at FROM mission_days WHERE user_id = $1 ORDER BY day DESC, slot LIMIT 2000', [userId])).rows.map(r => ({day: r.day, mission: r.mission_id, done: !!r.done_at})),
    weekly: (await q.query('SELECT week, goal_id, goal_done, real_id, real_done FROM mission_weeks WHERE user_id = $1 ORDER BY week DESC LIMIT 300', [userId])).rows.map(r => ({week: r.week, goal: r.goal_id, goalDone: !!r.goal_done, realLife: r.real_id, realLifeDone: !!r.real_done})),
    mistakes: (await q.query('SELECT item_id, source, was_right, created_at FROM error_events WHERE user_id = $1 ORDER BY id DESC LIMIT 2000', [userId])).rows.map(r => ({item: r.item_id, where: r.source, right: r.was_right, at: new Date(r.created_at).toISOString()}))};
}
// For the team: how often each mission is started and finished; "too hard?" after 100 starts with under 30% finished.
export async function missionStats(q) {
  return Object.fromEntries((await q.query('SELECT mission_id, count(*) AS starts, count(done_at) AS done FROM mission_days WHERE started_at IS NOT NULL GROUP BY mission_id')).rows
    .map(r => { const starts = Number(r.starts), done = Number(r.done), pct = Math.round(100 * done / starts); return [r.mission_id, {starts, done, pct, tooHard: starts >= HARD_AFTER && pct < HARD_BELOW}]; }));
}

export function registerMissions(router, {customer, stage3, repo, lockedFor, fail}) {
  const getDb = () => customer.db();
  const guard = fn => async (req, res) => {
    if (!missionsOn()) return res.status(404).json({error: 'Missions are not open yet.'});
    try { res.setHeader('Cache-Control', 'private, no-store'); await fn(req, res, await getDb()); } catch (e) { if (e.score !== undefined && e.status) return res.status(e.status).json({error: e.message, score: e.score}); fail(res, e); }
  };
  async function load(db, user) {
    const ctl = await stage3.controlCached(getDb), locked = lockedFor(user), all = ctl.engines.situations.enabled ? await stage3.allSituations(db, ctl) : [];
    const list = await stage3.content.resolve(db, 'missions'), day = learnerDay(), byId = new Map(all.map(s => [s.id, s]));
    // the learner's level comes from the last placement result when the profile has none
    const latest = user.profile?.level ? null : await repo.learning.latestAssessment(db, user.id), u = latest ? {...user, profile: {...user.profile, level: latest.result.level}} : user;
    const rows = await ensureDay(db, repo, u, {day, list, scenes: new Set(all.filter(s => !locked || isFree('situations', s.id)).map(s => s.id))});
    return {list, day, rows, byId, user: u, scenes: new Set(all.map(s => s.id)), find: id => list.find(m => m.id === id), sceneOf: m => byId.get(m?.check.id)};
  }
  async function answer(res, db, user, extra = {}) {
    const x = await load(db, user), show = id => { const m = x.find(id); return publicMission(m, x.sceneOf(m)); }, friends = Number((await db.query("SELECT count(*) AS n FROM friendships WHERE (requester_id = $1 OR addressee_id = $1) AND status = 'accepted'", [user.id])).rows[0].n);
    res.json({day: x.day, missions: x.rows.map(r => ({slot: r.slot, ...(r.other && !r.doneAt ? {options: [show(r.id), show(r.other)].filter(Boolean)} : {mission: show(r.id)}), done: !!r.doneAt, line: r.doneAt && x.find(r.id) ? youCan(x.find(r.id), x.sceneOf(x.find(r.id))) : null})).filter(m => m.mission || m.options?.length),
      canSwap: !x.rows.some(r => r.swapped), week: await weekView(db, x.user, {week: monday(x.day), goals: await stage3.content.resolve(db, 'weekly'), real: await stage3.content.resolve(db, 'real-life'), daily: x.list, friends}), ...extra});
  }
  const slotOf = async (db, req) => { const x = await load(db, req.customer), r = x.rows.find(y => y.slot === Number(req.params.slot)); if (!r) throw bad(404, 'That mission was not found.'); if (r.doneAt) throw bad(409, 'This mission is already done.'); return {x, r}; };
  const user = customer.requireUser;
  router.get('/platform/missions', user, guard((req, res, db) => answer(res, db, req.customer)));
  // start (counts for the "too hard?" mark), and the choice in slot 3
  router.post('/platform/missions/:slot/start', user, guard(async (req, res, db) => {
    const {x, r} = await slotOf(db, req), id = r.other && req.body?.id === r.other ? r.other : r.id;
    await db.query('UPDATE mission_days SET mission_id = $4, other_id = NULL, started_at = COALESCE(started_at, now()) WHERE user_id = $1 AND day = $2 AND slot = $3 AND done_at IS NULL', [req.customer.id, x.day, r.slot, id]);
    await answer(res, db, req.customer);
  }));
  router.post('/platform/missions/:slot/swap', user, guard(async (req, res, db) => {
    const {x, r} = await slotOf(db, req);
    if (x.rows.some(y => y.swapped)) throw bad(409, 'You already changed one mission today.');
    const ctx = await context(db, repo, x.user, x.day, new Set([...x.scenes].filter(id => !lockedFor(req.customer) || isFree('situations', id)))), busy = new Set(x.rows.flatMap(y => [y.id, y.other])), kinds = new Set(x.rows.filter(y => y.slot !== r.slot).map(y => x.find(y.id)?.check.type));
    const next = candidates(x.list, ctx, req.customer.id + x.day + 'swap').find(m => !busy.has(m.id) && !kinds.has(m.check.type));
    if (!next) throw bad(409, 'There is no other mission for today.');
    await db.query('UPDATE mission_days SET mission_id = $4, other_id = NULL, started_at = NULL, swapped = true WHERE user_id = $1 AND day = $2 AND slot = $3 AND done_at IS NULL', [req.customer.id, x.day, r.slot, next.id]);
    await answer(res, db, req.customer);
  }));
  router.post('/platform/missions/:slot/complete', user, guard(async (req, res, db) => {
    const {x, r} = await slotOf(db, req); if (r.other) throw bad(409, 'Choose one of the two missions first.');
    const m = x.find(r.id); if (!m) throw bad(404, 'That mission was not found.');
    const out = await complete(db, req.customer, m, r.slot, {text: req.body?.text, day: x.day});
    if (out.fresh && ['voice', 'listen', 'write'].includes(m.check.type)) await customer.learning.recordActivity(db, req.customer, activityFor({...m, type: m.check.type}, `m-${x.day}-${r.slot}-${m.id}`, 'missions', out.score));
    await answer(res, db, req.customer, {score: out.score, progress: await customer.learning.progress(db, req.customer)});
  }));
  router.post('/platform/missions/week/goal', user, guard(async (req, res, db) => {
    const week = monday(learnerDay()), id = String(req.body?.id || ''); if (!(await stage3.content.resolve(db, 'weekly')).some(g => g.id === id)) throw bad(404, 'That goal was not found.');
    await db.query('INSERT INTO mission_weeks (user_id, week, goal_id) VALUES ($1,$2,$3) ON CONFLICT (user_id, week) DO UPDATE SET goal_id = COALESCE(mission_weeks.goal_id, EXCLUDED.goal_id)', [req.customer.id, week, id]);
    await answer(res, db, req.customer);
  }));
  // Real life: the answer is one sentence. It gives a badge and no XP, because nobody can check it; it is not stored.
  router.post('/platform/missions/week/real', user, guard(async (req, res, db) => {
    const week = monday(learnerDay()), id = String(req.body?.id || ''); if (!(await stage3.content.resolve(db, 'real-life')).some(r => r.id === id)) throw bad(404, 'That task was not found.');
    if (String(req.body?.answer || '').trim().split(/\s+/).filter(Boolean).length < 2) throw bad(400, 'Answer in one short sentence.');
    await db.query('INSERT INTO mission_weeks (user_id, week, real_id, real_done) VALUES ($1,$2,$3,now()) ON CONFLICT (user_id, week) DO UPDATE SET real_id = EXCLUDED.real_id, real_done = COALESCE(mission_weeks.real_done, now())', [req.customer.id, week, id]);
    await answer(res, db, req.customer);
  }));
}
export const freeLocked = customer => user => !!(customer.freeTierOn?.() && customer.enforcementEnabled?.()) && !can(user, 'situations.library');
