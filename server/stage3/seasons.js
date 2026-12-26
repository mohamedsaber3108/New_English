// Step 2.3 (SEASONS=on): one engine for every season. A season is a start day, a list of short tasks and how many finish it.
// One tap joins. Day n opens on the n-th Cairo day; a missed day can be done on any later day of the season. The reward (a
// badge, the season certificate and, if the team allows it, a free week) is given once, in the same transaction as the task.
import {learnerDay} from '../learning.js';
import {addDays} from '../nextactivity.js';
import {newNumber} from '../certificates.js';
import {isFree, FREE_PLAN} from '../../client/src/freePlan.js';
import {checkText, sceneDone, dayStart, TEXT_TYPES} from './tasks.js';

export const seasonsOn = (env = process.env) => env.SEASONS === 'on';
export const seasonToday = () => process.env.NODE_ENV === 'test' && /^\d{4}-\d{2}-\d{2}$/.test(process.env.SEASON_TODAY || '') ? process.env.SEASON_TODAY : learnerDay();
export const KINDS = ['scene', ...TEXT_TYPES], AUDIENCES = ['all', 'subscribers'], BOARD = 30, FREE_DAYS = 7;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const bad = (status, msg) => Object.assign(Error(msg), {status});

export function validateSeason(s) {
  const t = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max, out = [];
  for (const k of ['title', 'titleAr']) if (!t(s?.[k], 80)) out.push(`${k}: up to 80 characters.`);
  if (s?.start !== 'first-sunday' && !(DAY.test(s?.start || '') && !Number.isNaN(Date.parse(s.start)))) out.push('start: a day (2027-02-08) or first-sunday.');
  if (!Array.isArray(s?.days) || !s.days.length || s.days.length > (s?.start === 'first-sunday' ? 28 : 60)) out.push('days: 1 to 60 tasks (28 for a monthly season).');
  else s.days.forEach((d, i) => {
    const at = `day ${i + 1}`;
    if (!KINDS.includes(d?.kind)) out.push(`${at}: kind is one of ${KINDS.join(', ')}.`);
    else if (!t(d.title, 120)) out.push(`${at}: a title.`);
    else if (d.kind === 'scene' && !t(d.ref, 40)) out.push(`${at}: the scene id in ref.`);
    else if (['voice', 'listen'].includes(d.kind) && !t(d.text, 200)) out.push(`${at}: the sentence in text.`);
  });
  if (!Number.isInteger(s?.finish) || s.finish < 1 || s.finish > (s?.days?.length || 0)) out.push('finish: how many tasks finish the season, not more than its days.');
  if (s?.audience !== undefined && !AUDIENCES.includes(s.audience)) out.push(`audience: ${AUDIENCES.join(' or ')}.`);
  return out;
}

const firstSunday = month => { const d = new Date(month + '-01T12:00:00Z'); return addDays(month + '-01', (7 - d.getUTCDay()) % 7); };
// The season as it stands today: its own id and dates, or null when it is not shown or has ended.
export function current(s, today) {
  if (s.live === false) return null;
  const month = today.slice(0, 7), start = s.start === 'first-sunday' ? firstSunday(month) : s.start, end = addDays(start, s.days.length - 1);
  if (today > end || today < addDays(start, -14)) return null; // shown two weeks before it opens
  return {...s, id: s.start === 'first-sunday' ? `${s.id}-${month}` : s.id, start, end};
}
export const dayNumber = (s, today) => today < s.start ? 0 : Math.round((Date.parse(today) - Date.parse(s.start)) / 86400000) + 1;

// A learner on the free plan gets a free scene in place of a locked one, so no day is ever closed to them.
export const freeTask = (task, n, locked) => task.kind === 'scene' && locked && !isFree('situations', task.ref) ? {...task, ref: FREE_PLAN.situations[n % FREE_PLAN.situations.length], swapped: true} : task;

const member = async (q, userId, id, lock = '') => (await q.query(`SELECT * FROM season_members WHERE user_id = $1 AND season_id = $2 ${lock}`, [userId, id])).rows[0];
const doneDays = async (q, userId, id) => (await q.query('SELECT day FROM season_days WHERE user_id = $1 AND season_id = $2 ORDER BY day', [userId, id])).rows.map(r => Number(r.day));

export async function view(q, s, userId, {today, locked = false}) {
  const m = userId ? await member(q, userId, s.id) : null, done = m ? await doneDays(q, userId, s.id) : [], now = dayNumber(s, today);
  const next = m ? s.days.findIndex((_, i) => i < now && !done.includes(i + 1)) : -1, order = m && now >= 1 && !done.includes(now) ? now - 1 : next;
  return {id: s.id, title: s.title, titleAr: s.titleAr, about: s.about || '', aboutAr: s.aboutAr || '', start: s.start, end: s.end, length: s.days.length, finish: s.finish, day: Math.max(0, now),
    joined: !!m, honour: !!m?.honour, done, missed: m ? s.days.map((_, i) => i + 1).filter(d => d < now && !done.includes(d)) : [], finished: !!m?.finished_at, number: m?.number || null,
    task: order >= 0 ? {day: order + 1, ...freeTask(s.days[order], order, locked)} : null,
    tasks: m ? s.days.slice(0, Math.max(0, now)).map((t, i) => ({day: i + 1, kind: t.kind, title: t.title, titleAr: t.titleAr, done: done.includes(i + 1)})) : []};
}
export async function join(q, s, userId, honour) {
  await q.query(`INSERT INTO season_members (user_id, season_id, season, honour) VALUES ($1,$2,$3::jsonb,$4) ON CONFLICT (user_id, season_id) DO UPDATE SET honour = EXCLUDED.honour`,
    [userId, s.id, JSON.stringify({title: s.title, titleAr: s.titleAr, start: s.start, end: s.end, finish: s.finish, length: s.days.length}), honour === true]);
}
// First names only, and only of learners who finished and said yes.
export async function board(q, seasonId) {
  return (await q.query(`SELECT u.name FROM season_members m JOIN users u ON u.id = m.user_id WHERE m.season_id = $1 AND m.honour AND m.finished_at IS NOT NULL AND u.status = 'active' ORDER BY m.finished_at LIMIT ${BOARD}`, [seasonId])).rows
    .map(r => String(r.name || '').trim().split(/\s+/)[0].slice(0, 24)).filter(Boolean);
}

// Marks one task done after its check, and gives the reward the first time the count is reached.
export async function completeDay(db, repo, s, user, {day, text, today, locked = false}) {
  const n = Number(day), now = dayNumber(s, today);
  if (!Number.isInteger(n) || n < 1 || n > s.days.length) throw bad(400, 'Choose a day of the season.');
  if (n > now) throw bad(409, 'This day is not open yet.');
  const task = freeTask(s.days[n - 1], n - 1, locked);
  let result = {ok: true};
  if (task.kind === 'scene') {
    if (!await sceneDone(db, user.id, task.ref, {since: new Date(dayStart(s.start)).toISOString()})) throw bad(409, 'Finish the scene first, then come back here.');
  } else { result = checkText({...task, type: task.kind}, text); if (!result.ok) throw Object.assign(bad(409, result.need), {score: result.score}); }
  return db.tx(async q => {
    const m = await member(q, user.id, s.id, 'FOR UPDATE');
    if (!m) throw bad(409, 'Join the season first.');
    const fresh = (await q.query('INSERT INTO season_days (user_id, season_id, day) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING day', [user.id, s.id, n])).rows.length > 0;
    const count = (await doneDays(q, user.id, s.id)).length;
    let reward = null;
    if (!m.finished_at && count >= s.finish) {
      reward = {number: newNumber(), freeDays: 0};
      await q.query('UPDATE season_members SET finished_at = now(), number = $3 WHERE user_id = $1 AND season_id = $2', [user.id, s.id, reward.number]);
      if (s.freeWeek === true) { await freeWeek(q, repo, user.id); reward.freeDays = FREE_DAYS; }
    }
    return {fresh, count, score: result.score, task, reward};
  });
}
// The same rule as the referral reward: a week after what the learner already has.
async function freeWeek(q, repo, userId) {
  const p = (await q.query("SELECT plan, expires_at, order_reference, source, granted_by, granted_at, catalog_versions FROM entitlements WHERE user_id = $1 AND language = 'English' FOR UPDATE", [userId])).rows[0];
  const expiresAt = Math.max(Date.now(), Number(p?.expires_at) || 0) + FREE_DAYS * 86400000;
  await repo.entitlements.set(q, userId, 'English', p ? {plan: p.plan, expiresAt, orderReference: p.order_reference, source: p.source, grantedBy: p.granted_by, grantedAt: p.granted_at, catalogVersions: p.catalog_versions} : {plan: 'essential', expiresAt, source: 'season'});
}

export const badges = async (q, userId) => (await q.query('SELECT season_id, season, finished_at FROM season_members WHERE user_id = $1 AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 20', [userId])).rows
  .map(r => ({id: 'season-' + r.season_id, title: r.season.title, titleAr: r.season.titleAr, at: new Date(r.finished_at).toISOString()}));
const certRow = r => r && {number: r.number, userId: r.user_id, season: r.season, days: Number(r.days), finishedAt: new Date(r.finished_at).toISOString().slice(0, 10), name: r.name};
const CERT = 'SELECT m.number, m.user_id, m.season, m.finished_at, u.name, (SELECT count(*) FROM season_days d WHERE d.user_id = m.user_id AND d.season_id = m.season_id) AS days FROM season_members m JOIN users u ON u.id = m.user_id WHERE m.number = $1';
export const certificate = async (q, number) => certRow((await q.query(CERT, [number])).rows[0]);
export async function exportSeasons(q, userId) {
  const m = (await q.query('SELECT season_id, season, honour, joined_at, finished_at, number FROM season_members WHERE user_id = $1 ORDER BY joined_at', [userId])).rows, out = [];
  for (const r of m) out.push({season: r.season_id, title: r.season.title, honourBoard: r.honour, joinedAt: new Date(r.joined_at).toISOString(), finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : null, certificate: r.number, daysDone: await doneDays(q, userId, r.season_id)});
  return out;
}

export function registerSeasons(router, {customer, stage3, repo, lockedFor, fail}) {
  const getDb = () => customer.db();
  const guard = fn => async (req, res) => {
    if (!seasonsOn()) return res.status(404).json({error: 'There is no season now.'});
    try { res.setHeader('Cache-Control', 'private, no-store'); await fn(req, res, await getDb()); } catch (e) { if (e.score !== undefined && e.status) return res.status(e.status).json({error: e.message, score: e.score}); fail(res, e); }
  };
  const open = async (db, user) => { const sub = user?.entitlements?.English?.expiresAt > Date.now(); return (await stage3.content.resolve(db, 'seasons')).map(s => current(s, seasonToday())).filter(s => s && (s.audience !== 'subscribers' || sub)); };
  const one = async (db, req) => { const s = (await open(db, req.customer)).find(x => x.id === req.params.id); if (!s) throw bad(404, 'This season is not open.'); return s; };
  router.get('/platform/seasons', customer.requireUser, guard(async (req, res, db) => {
    const out = []; for (const s of await open(db, req.customer)) out.push({...await view(db, s, req.customer.id, {today: seasonToday(), locked: lockedFor(req.customer)}), board: await board(db, s.id)});
    res.json({seasons: out, badges: await badges(db, req.customer.id)});
  }));
  router.post('/platform/seasons/:id/join', customer.requireUser, guard(async (req, res, db) => {
    const s = await one(db, req); await join(db, s, req.customer.id, req.body?.honour);
    res.json({season: await view(db, s, req.customer.id, {today: seasonToday(), locked: lockedFor(req.customer)})});
  }));
  router.post('/platform/seasons/:id/days/:day', customer.requireUser, guard(async (req, res, db) => {
    const s = await one(db, req), today = seasonToday(), locked = lockedFor(req.customer);
    const r = await completeDay(db, repo, s, req.customer, {day: req.params.day, text: req.body?.text, today, locked});
    if (r.fresh && r.task.kind !== 'scene') await customer.learning.recordActivity(db, req.customer, activityFor(r.task, `${s.id}-d${req.params.day}`, 'seasons', r.score));
    res.json({...r, task: undefined, season: await view(db, s, req.customer.id, {today, locked}), progress: await customer.learning.progress(db, req.customer)});
  }));
}
// A text task counts as normal practice (XP, streak) once.
export const activityFor = (task, key, engine, score) => ({ref: ['write', 'words'].includes(task.kind || task.type) ? 'writing' : 'pronunciation', title: task.title, summary: 'Finished a short task.', words: [], clientId: key.replace(/[^A-Za-z0-9_-]/g, '-').padEnd(8, '-').slice(0, 64), metrics: {engine, ...(score === undefined ? {} : {score})}});
