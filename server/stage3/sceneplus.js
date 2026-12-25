// Step 2.1 (SCENE_PLUS=on): what a scene partner remembers, the map of finished scenes, and how the learner felt.
// The scene itself stays in the browser (router.js cleanState); only these small facts are stored, for signed-in learners.
import {randomUUID} from 'node:crypto';

export const scenePlusOn = (env = process.env) => env.SCENE_PLUS === 'on';
export const MEMORY_MAX = 20, CLEAN_FADE = 3;

export async function memoryFor(q, userId, partner) {
  const rows = (await q.query('SELECT key, value FROM scene_memory WHERE user_id = $1 AND partner = $2', [userId, partner])).rows;
  return Object.fromEntries(rows.map(r => [r.key, r.value]));
}
export async function remember(db, userId, partner, {key, value}) {
  await db.tx(async q => {
    await q.query(`INSERT INTO scene_memory (user_id, partner, key, value) VALUES ($1,$2,$3,$4)
      ON CONFLICT (user_id, partner, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [userId, partner, key, value]);
    await q.query(`DELETE FROM scene_memory WHERE user_id = $1 AND (partner, key) IN
      (SELECT partner, key FROM scene_memory WHERE user_id = $1 ORDER BY updated_at DESC, partner, key OFFSET $2)`, [userId, MEMORY_MAX]);
  });
}
export async function listMemory(q, userId) {
  return (await q.query('SELECT partner, key, value, updated_at FROM scene_memory WHERE user_id = $1 ORDER BY updated_at DESC', [userId])).rows
    .map(r => ({partner: r.partner, key: r.key, value: r.value, updatedAt: new Date(r.updated_at).toISOString()}));
}
// One line, or everything when no partner is given.
export async function forget(q, userId, {partner = null, key = null} = {}) {
  await q.query('DELETE FROM scene_memory WHERE user_id = $1 AND ($2::text IS NULL OR (partner = $2 AND key = $3))', [userId, partner, key]);
}

export const playId = () => randomUUID();
export const isPlayId = v => typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v);
// The same finished state sent twice is one play.
export async function recordPlay(q, userId, {play, situationId, summary, helped}) {
  await q.query(`INSERT INTO scene_plays (id, user_id, situation_id, status, score, stars, helped) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
    [play, userId, situationId, summary.status, summary.score, summary.stars, !!helped]);
}
export async function setFeeling(q, userId, play, feeling) {
  return (await q.query('UPDATE scene_plays SET feeling = $3 WHERE id = $1 AND user_id = $2 RETURNING id', [play, userId, feeling])).rows.length > 0;
}
export async function cleanPlays(q, userId) {
  return Number((await q.query(`SELECT count(*) AS n FROM scene_plays WHERE user_id = $1 AND status = 'success' AND NOT helped`, [userId])).rows[0].n);
}

// Compares the older half of the last ten answered scenes with the newer half. Says nothing with fewer than four.
export function feelingTrend(plays) {
  const rows = plays.filter(p => p.feeling).slice(0, 10).reverse();
  if (rows.length < 4) return null;
  const mid = Math.floor(rows.length / 2), avg = (a, k) => a.reduce((n, x) => n + Number(x[k]), 0) / a.length;
  const score = avg(rows.slice(mid), 'score') - avg(rows.slice(0, mid), 'score'), feeling = avg(rows.slice(mid), 'feeling') - avg(rows.slice(0, mid), 'feeling');
  const up = score >= 5, felt = feeling >= 0.3;
  return up && felt ? 'both_up' : up ? 'score_first' : felt ? 'feeling_first' : 'steady';
}
export async function sceneMap(q, userId, situations) {
  const best = new Map((await q.query(`SELECT situation_id, bool_or(NOT helped) AS alone, max(stars) AS stars FROM scene_plays WHERE user_id = $1 AND status = 'success' GROUP BY situation_id`, [userId])).rows
    .map(r => [r.situation_id, {state: r.alone ? 'alone' : 'with_help', stars: Number(r.stars)}]));
  const recent = (await q.query('SELECT situation_id, score, feeling, created_at FROM scene_plays WHERE user_id = $1 ORDER BY created_at DESC LIMIT 60', [userId])).rows;
  const scenes = situations.map(s => ({id: s.id, state: best.get(s.id)?.state || 'not_yet', stars: best.get(s.id)?.stars || 0}));
  const n = state => scenes.filter(s => s.state === state).length;
  return {scenes, total: scenes.length, alone: n('alone'), withHelp: n('with_help'), trend: feelingTrend(recent),
    feelings: recent.filter(r => r.feeling).slice(0, 10).map(r => ({situationId: r.situation_id, score: Number(r.score), feeling: Number(r.feeling), at: new Date(r.created_at).toISOString()}))};
}
export async function exportScenes(q, userId) {
  const plays = (await q.query('SELECT situation_id, status, score, stars, helped, feeling, created_at FROM scene_plays WHERE user_id = $1 ORDER BY created_at DESC LIMIT 2000', [userId])).rows;
  return {partnerMemory: await listMemory(q, userId), results: plays.map(r => ({situationId: r.situation_id, status: r.status, score: Number(r.score), stars: Number(r.stars), usedHelp: r.helped, feeling: r.feeling, at: new Date(r.created_at).toISOString()}))};
}

export function registerScenePlus(router, {customer, stage3, fail}) {
  const getDb = () => customer.db();
  const guard = fn => async (req, res) => {
    if (!scenePlusOn()) return res.status(404).json({error: 'This part is not open yet.'});
    try { res.setHeader('Cache-Control', 'private, no-store'); await fn(req, res, await getDb()); } catch (e) { fail(res, e); }
  };
  router.get('/platform/situations/map', customer.requireUser, guard(async (req, res, db) => {
    const ctl = await stage3.controlCached(getDb);
    res.json(await sceneMap(db, req.customer.id, ctl.engines.situations.enabled ? await stage3.allSituations(db, ctl) : []));
  }));
  router.post('/platform/situations/feeling', customer.requireUser, guard(async (req, res, db) => {
    const {play, feeling} = req.body || {};
    if (!isPlayId(play) || ![1, 2, 3].includes(feeling)) return res.status(400).json({error: 'Choose one of the three faces.'});
    if (!await setFeeling(db, req.customer.id, play, feeling)) return res.status(404).json({error: 'That scene was not found.'});
    res.json({ok: true});
  }));
  router.get('/platform/me/scene-memory', customer.requireUser, guard(async (req, res, db) => res.json({items: await listMemory(db, req.customer.id), max: MEMORY_MAX})));
  router.post('/platform/me/scene-memory/forget', customer.requireUser, guard(async (req, res, db) => {
    const {partner, key, all} = req.body || {};
    if (all !== true && (typeof partner !== 'string' || typeof key !== 'string')) return res.status(400).json({error: 'Choose what to forget.'});
    await forget(db, req.customer.id, all === true ? {} : {partner: partner.slice(0, 60), key: key.slice(0, 40)});
    res.json({items: await listMemory(db, req.customer.id), max: MEMORY_MAX});
  }));
}
