// Stage 3 learner API, mounted at /api. Engines read their settings from the Control Center on every call (cached
// a few seconds), so an admin change applies at once. Routes:
//   GET  /platform/config                  public engine settings, announcement and the situations list
//   GET  /platform/challenge               today's challenge (and whether the signed-in learner finished it)
//   POST /platform/pronunciation/score     score a spoken attempt {target, transcript, durationMs?, confidence?}
//   POST /platform/situations/:id/start    first partner line and the starting state
//   POST /platform/situations/:id/turn     {state, reply} -> next state, partner reply, hint, feedback (+ summary at the end)
//   POST /platform/challenge/complete      {score?} the learner finished today's challenge: rewardXp once per day (signed in)
//   GET  /platform/leaderboard             weekly league (first names and initials only)
//   GET  /platform/me                      the learner's level, daily ring, achievements (signed in)
//   GET  /platform/messages                in-app messages; POST /platform/messages/:id/read
import {can} from '../catalog.js';
import express from 'express';
import {randomUUID} from 'node:crypto';
import {scorePronunciation} from './pronounce.js';
import {startSituation, roleplayTurn, summarise, nodeHelp} from './roleplay.js';
import {challengeFor} from './challenges.js';
import {learnerDay} from '../learning.js';
import {checkGrammar} from '../grammar.js';
import {scenePlusOn, memoryFor, remember, recordPlay, cleanPlays, playId, isPlayId, registerScenePlus, CLEAN_FADE} from './sceneplus.js';
import {registerSeasons, seasonsOn} from './seasons.js';
import {registerMissions, missionsOn, freeLocked} from './missions.js';
import {registerFirstMonth, firstMonthOn} from './firstmonth.js';
import {registerAgain} from './again.js';
import {registerErrorBank, errorBankOn, learnerNote} from '../errorbank.js';
import {isFree} from '../../client/src/freePlan.js';

const off = (res, what) => res.status(503).json({error: `${what} is switched off by the team for now.`, paused: true});

// The state comes back from the browser: only its expected shape is accepted, with hard size limits.
export function cleanState(s, situation, plus = false, plays = plus) {
  if (!s || typeof s !== 'object' || JSON.stringify(s).length > 24000) return null;
  if (s.situationId !== situation.id || typeof s.node !== 'string' || !Object.hasOwn(situation.nodes, s.node)) return null;
  const arr = (v, max) => Array.isArray(v) ? v.slice(0, max) : [];
  // Step 2.1: what this visit already told the partner (only values the scene itself can set), quiet turns, help used, the play's id.
  const own = plus ? Object.values(situation.nodes).flatMap(n => n.intents || []).map(i => i.remember).filter(Boolean) : [];
  const more = plus ? {mem: Object.fromEntries(own.filter(r => s.mem && typeof s.mem === 'object' && s.mem[r.key] === r.value).map(r => [r.key, r.value])), quiet: Math.max(0, Math.min(9, Number(s.quiet) || 0)), helped: s.helped === true} : {};
  if (plays && isPlayId(s.play)) more.play = s.play;
  return {situationId: situation.id, node: s.node, turn: Math.max(0, Math.min(99, Number(s.turn) || 0)), misses: Math.max(0, Math.min(99, Number(s.misses) || 0)), struggles: Math.max(0, Math.min(99, Number(s.struggles) || 0)),
    goals: arr(s.goals, 20).filter(g => situation.goals.some(x => x.id === g)), xp: Math.max(0, Math.min(2000, Number(s.xp) || 0)),
    vocabularyUsed: arr(s.vocabularyUsed, 30).filter(v => (situation.vocabulary || []).includes(v)), polite: Math.max(0, Math.min(99, Number(s.polite) || 0)),
    questions: Math.max(0, Math.min(99, Number(s.questions) || 0)), status: ['ongoing', 'success', 'failed'].includes(s.status) ? s.status : 'ongoing',
    transcript: arr(s.transcript, 70).map(t => ({who: t?.who === 'learner' ? 'learner' : 'partner', text: String(t?.text || '').slice(0, 600), ...(t?.mood ? {mood: String(t.mood).slice(0, 20)} : {})})), ...more};
}

export function platformRouter(customer, stage3, {log = () => {}} = {}) {
  const router = express.Router();
  const getDb = () => customer.db();
  const fail = (res, e) => { if (!e.status) log('error', 'platform route failed', {error: String(e?.message || e).slice(0, 300)}); res.status(e.status || 503).json({error: e.status ? e.message : 'This service is not available right now. Please try again.'}); };
  // Scene funnel counts (anonymous) are written after the answer, and a failure never affects the learner.
  const countAsync = (id, node) => { getDb().then(q => stage3.countStep(q, id, node)).catch(e => log('warn', 'scene count failed', {error: String(e?.message || e).slice(0, 120)})); };
  const optionalUser = async req => { try { return (await customer.sessionFromRequest(req))?.user || null; } catch { return null; } };

  // C19: the signed-in learner's id, but only while an A/B test is running (no extra session lookup otherwise).
  // If the test list cannot be read, learners get the plain settings instead of an error.
  const expUser = async req => { try { return (await stage3.experiments.running(getDb)).length ? ((await optionalUser(req))?.id || null) : null; } catch { return null; } };

  router.get('/platform/config', async (req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json(await stage3.platformConfig(getDb, await expUser(req))); } catch (e) { fail(res, e); }
  });

  router.get('/platform/challenge', async (req, res) => {
    try {
      const ctl = await stage3.controlCached(getDb), day = learnerDay();
      const situations = ctl.engines.situations.enabled ? await stage3.allSituations(await getDb(), ctl) : [];
      const user = await optionalUser(req);
      // free plan: the daily scene is one the learner can open
      const pool = customer.freeTierOn?.() && customer.enforcementEnabled?.() && !can(user, 'situations.library') ? situations.filter(x => isFree('situations', x.id)) : situations;
      const challenge = challengeFor(day, ctl.engines.challenges, pool.length ? pool : situations);
      let done = false;
      if (user) done = (await (await getDb()).query('SELECT 1 FROM learning_activities WHERE user_id = $1 AND ref = $2 LIMIT 1', [user.id, `challenge-${day}`])).rows.length > 0;
      res.setHeader('Cache-Control', 'no-store');
      res.json({challenge, done});
    } catch (e) { fail(res, e); }
  });

  router.post('/platform/challenge/complete', customer.requireUser, async (req, res) => {
    try {
      const ctl = await stage3.controlCached(getDb), day = learnerDay(), db = await getDb();
      const c = challengeFor(day, ctl.engines.challenges, ctl.engines.situations.enabled ? await stage3.allSituations(db, ctl) : []);
      if (!c) return res.status(404).json({error: 'There is no challenge today.'});
      // Proof: a recorded activity from today that meets the challenge (the reward is never granted on the claim alone).
      const proofSql = {
        situation: [`ref LIKE 'situation-%' AND ($3::text IS NULL OR ref = $3) AND (metrics->>'stars') ~ '^[0-9]$' AND (metrics->>'stars')::int >= $4`, [c.situationId ? `situation-${c.situationId}`.slice(0, 40) : null, c.minStars || 1]],
        speak: [`ref = 'pronunciation' AND (metrics->>'score') ~ '^[0-9]{1,3}$' AND (metrics->>'score')::int >= $3`, [c.passScore || 0]],
        listen: [`ref = 'pronunciation' AND (metrics->>'score') ~ '^[0-9]{1,3}$' AND (metrics->>'score')::int >= $3`, [c.passScore || 0]],
        words: [`(ref = 'writing' OR ref LIKE 'situation-%')`, []],
        write: [`ref = 'writing'`, []],
      };
      const [cond, extra] = Object.hasOwn(proofSql, c.kind) ? proofSql[c.kind] : proofSql.write;
      const proof = await db.query(`SELECT 1 FROM learning_activities WHERE user_id = $1 AND day = $2 AND ${cond} LIMIT 1`, [req.customer.id, day, ...extra]);
      if (!proof.rows.length) return res.status(409).json({error: 'Finish today\'s challenge first. Your result has not reached the target yet.'});
      const score = Number(req.body?.score);
      const r = await db.query(`INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at)
        VALUES ($1,$2,$3,'simulation',$4,$5,'Functional English',$6::jsonb,$7,$8::jsonb,$9,$10,now()) ON CONFLICT DO NOTHING RETURNING id`,
        [randomUUID(), req.customer.id, `challenge-${day}`, `challenge-${day}`, `Daily challenge: ${c.title}`.slice(0, 120), JSON.stringify((c.words || []).slice(0, 8)), `Completed the ${c.kind} challenge`, JSON.stringify({engine: 'challenges', kind: c.kind, ...(Number.isFinite(score) ? {score: Math.max(0, Math.min(100, Math.round(score)))} : {})}), c.rewardXp, day]);
      res.status(r.rows.length ? 201 : 200).json({ok: true, duplicate: !r.rows.length, xp: r.rows.length ? c.rewardXp : 0, progress: await customer.learning.progress(db, req.customer)});
    } catch (e) { fail(res, e); }
  });
  router.post('/platform/pronunciation/score', async (req, res) => {
    try {
      const v = (await stage3.controlFor(getDb, await expUser(req))).engines.voice;
      if (!v.enabled) return off(res, 'The Voice Studio');
      const b = req.body || {};
      res.json(scorePronunciation({target: String(b.target || '').slice(0, 400), transcript: String(b.transcript || '').slice(0, 600), durationMs: Math.min(120000, Math.max(0, Number(b.durationMs) || 0)), confidence: typeof b.confidence === 'number' ? b.confidence : null, config: {passScore: v.passScore, l1Tips: v.arabicSpeakerTips !== false}}));
    } catch (e) { fail(res, e); }
  });

  registerScenePlus(router, {customer, stage3, fail});
  const more = {customer, stage3, repo: customer.repo, lockedFor: freeLocked(customer), fail};
  registerSeasons(router, more); registerMissions(router, more); registerAgain(router, more); registerFirstMonth(router, more); registerErrorBank(router, more);

  const loadSituation = async (req, res) => {
    const ctl = await stage3.controlFor(getDb, await expUser(req));
    if (!ctl.engines.situations.enabled) { off(res, 'Situations'); return null; }
    const s = await stage3.situationById(await getDb(), ctl, String(req.params.id || '').slice(0, 40));
    if (!s) { res.status(404).json({error: 'That situation was not found.'}); return null; }
    // FREE_TIER=on: without a subscription only the free-plan situations open (client/src/freePlan.js).
    if (customer.freeTierOn?.() && customer.enforcementEnabled?.() && !isFree('situations', s.id) && !can(await optionalUser(req), 'situations.library')) { res.status(402).json({error: 'This situation is part of the full course.', errorEn: 'This situation is part of the full course.', locked: true}); return null; }
    // a finished scene is recorded by the server when scenes teach (2.1) or when a season or a mission has to check it
    const plus = scenePlusOn(), plays = plus || seasonsOn() || missionsOn() || firstMonthOn(), user = plays || errorBankOn() ? await optionalUser(req) : null;
    return {s, cfg: ctl.engines.situations, plus, plays, user};
  };
  router.post('/platform/situations/:id/start', async (req, res) => {
    try { const x = await loadSituation(req, res); if (!x) return;
      const db = x.user ? await getDb() : null, state = startSituation(x.s, x.plus && x.user ? await memoryFor(db, x.user.id, x.s.partner.name) : {}); countAsync(x.s.id, '_start:');
      if (x.plus) Object.assign(state, {mem: {}, quiet: 0, helped: false});
      if (x.plays) state.play = playId();
      const extra = x.plus ? {help: nodeHelp(x.s.nodes[x.s.start]), waits: !!x.s.nodes[x.s.start].silence, whisperOff: x.user ? await cleanPlays(db, x.user.id) >= CLEAN_FADE : false} : {};
      res.json({...extra, state, reply: state.transcript[0].text, suggestions: x.cfg.showSuggestions ? (x.s.nodes[x.s.start].intents || []).slice(0, 3).map(i => i.label || i.id) : []}); } catch (e) { fail(res, e); }
  });
  router.post('/platform/situations/:id/turn', async (req, res) => {
    try {
      const x = await loadSituation(req, res); if (!x) return;
      const state = cleanState(req.body?.state, x.s, x.plus, x.plays);
      if (!state) return res.status(400).json({error: 'This conversation could not be continued. Please start it again.'});
      const reply = String(req.body?.reply || '').slice(0, 500);
      const silent = x.plus && req.body?.silent === true && !reply.trim();
      if (x.plus && req.body?.helped === true) state.helped = true;
      if (!silent && !reply.trim()) return res.status(400).json({error: 'Type or say a reply first.'});
      const memory = x.plus && x.user ? await memoryFor(await getDb(), x.user.id, x.s.partner.name) : {};
      const out = roleplayTurn(x.s, state, reply, x.plus ? {...x.cfg, plus: true, silent, memory} : x.cfg);
      // Counted only when this turn moves an ongoing scene on: a finished state sent again (the browser holds the state) counts nothing.
      if (state.status === 'ongoing') { if (out.status !== 'ongoing') countAsync(x.s.id, '_end:' + out.status); else if (out.node && out.node !== state.node) countAsync(x.s.id, out.node); }
      if (!x.cfg.showSuggestions) out.suggestions = [];
      const summary = out.status !== 'ongoing' ? summarise(x.s, out) : null;
      if (x.plus) {
        out.waits = out.status === 'ongoing' && !!x.s.nodes[out.node].silence;
        out.help = out.status === 'ongoing' ? nodeHelp(x.s.nodes[out.node]) : null;
        if (summary) { summary.helped = !!out.helped; summary.takeaway = x.s.takeaway || null; }
        if (x.user) {
          const db = await getDb();
          if (out.remembered) await remember(db, x.user.id, x.s.partner.name, out.remembered);
        }
        delete out.remembered;
      }
      if (x.plays && x.user && summary && state.status === 'ongoing' && out.play) { await recordPlay(await getDb(), x.user.id, {play: out.play, situationId: x.s.id, summary, helped: x.plus ? out.helped : state.misses > 0 || out.misses > 0 || out.struggles > 0}); if (x.plus) summary.play = out.play; }
      // Step 2.6: one mistake from the error bank at most, and only when the policy says "now".
      if (errorBankOn() && !silent) out.note = await learnerNote({getDb, repo: customer.repo, items: await stage3.content.resolve(await getDb(), 'errors'), user: x.user, text: reply, level: x.user?.profile?.level || x.s.level, source: 'scene', log});
      res.json({...out, summary});
    } catch (e) { fail(res, e); }
  });

  // Signed-in learners only: the table shows other learners' first names. The table itself is cached for 60 s.
  router.get('/platform/leaderboard', customer.requireUser, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(await stage3.leaderboard(await getDb(), await stage3.controlFor(getDb, req.customer.id), req.customer.id));
    } catch (e) { fail(res, e); }
  });
  router.get('/platform/me', customer.requireUser, async (req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json(await stage3.learnerStats(await getDb(), req.customer.id, await stage3.controlFor(getDb, req.customer.id))); } catch (e) { fail(res, e); }
  });
  // Upgrade 12: the learner's own weak sounds over the last 8 weeks (from their Voice Studio attempts).
  router.get('/platform/me/sounds', customer.requireUser, async (req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json(await stage3.weakSounds(await getDb(), req.customer.id)); } catch (e) { fail(res, e); }
  });
  router.post('/platform/me/sounds', customer.requireUser, async (req, res) => {
    try { res.json({recorded: await stage3.recordSounds(await getDb(), req.customer.id, req.body?.sounds)}); } catch (e) { fail(res, e); }
  });
  // Feature 7: grammar and style checks from a self-hosted LanguageTool server (off unless LANGUAGETOOL_URL is set).
  // Signed-in learners only, with its own rate limit (server/index.js) and an in-flight cap (server/grammar.js).
  router.post('/platform/grammar', customer.requireUser, async (req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json(await checkGrammar(req.body?.text)); } catch (e) { fail(res, e); }
  });
  router.get('/platform/messages', customer.requireUser, async (req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json({messages: await stage3.messages(await getDb(), req.customer.id)}); } catch (e) { fail(res, e); }
  });
  router.post('/platform/messages/:id/read', customer.requireUser, async (req, res) => {
    try { await stage3.markRead(await getDb(), req.customer.id, String(req.params.id).slice(0, 64)); res.json({ok: true}); } catch (e) { fail(res, e); }
  });
  return router;
}
