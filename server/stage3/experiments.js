// C19: A/B tests on engine settings. An experiment tries ONE setting value (B) on a share of signed-in learners; the
// rest keep the Control Center value (A). A learner always lands in the same group (a hash of the experiment id and
// the learner id), is never told which group, and is recorded once per experiment. Results compare two things from
// server-recorded activity: how many learners came back at least a day later, and their XP. Nothing is changed
// automatically: the team reads the result and, if B wins, changes the setting itself in the Control Center.
//
// Only settings that are safe to differ per learner can be tested (TESTABLE). Shared or global ones (the daily
// challenge, streak freezes, automation, announcements, "engine on") are not on the list.
import {createHash, randomUUID} from 'node:crypto';
import {validateControl, ENGINE_CATALOG} from './control.js';
import {experimentsDb} from '../db/experiments.js';

export const EXPERIMENTS_KEY = 'experiments';
export const TESTABLE = {
  voice: ['accent', 'ttsRate', 'slowRate', 'passScore', 'shadowing', 'listeningDrills', 'arabicSpeakerTips'],
  situations: ['maxTurns', 'strictness', 'hintsAfterMisses', 'xpPerGoal', 'xpFinish', 'adaptiveHints', 'voiceReplies', 'showSuggestions'],
  gamification: ['dailyGoalXp', 'levelBase', 'levelGrowth', 'leaderboard', 'confetti'],
  motion: ['level', 'ambient', 'pageTransitions', 'microInteractions', 'celebrate'],
};
export const LIMITS = {stored: 20, running: 3, name: 80, note: 300, minPerGroup: 100, minSplit: 10, maxSplit: 90};
const bad = (status, message) => Object.assign(Error(message), {status});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const isTestable = (engine, param) => Object.hasOwn(TESTABLE, engine) && TESTABLE[engine].includes(param);

// ---------------------------------------------------------------- pure helpers
// 0..99, the same for the same experiment and learner every time.
export const bucketFor = (experimentId, userId) => createHash('sha256').update(`${experimentId}:${userId}`).digest().readUInt32BE(0) % 100;
export const variantFor = (exp, userId) => bucketFor(exp.id, userId) < exp.split ? 'B' : 'A';

// The Control Center settings as one learner should see them: running experiments change one value for their B group.
export function applyExperiments(ctl, running, userId) {
  let engines = null;
  for (const exp of running || []) {
    if (!isTestable(exp.engine, exp.param) || variantFor(exp, userId) !== 'B' || !ctl.engines?.[exp.engine]) continue;
    engines ??= {...ctl.engines};
    engines[exp.engine] = {...engines[exp.engine], [exp.param]: exp.value};
  }
  return engines ? {...ctl, engines} : ctl;
}

// Validates a new experiment against the current settings. Returns the clean definition (without id and status).
export function cleanExperiment(input = {}, currentCtl) {
  const name = String(input.name ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
  if (name.length < 3) throw bad(400, 'Give the experiment a name (at least 3 characters).');
  const engine = String(input.engine ?? ''), param = String(input.param ?? '');
  if (!isTestable(engine, param)) throw bad(400, `"${engine}.${param}" cannot be tested. Testable settings: ${Object.entries(TESTABLE).map(([e, p]) => `${e} (${p.join(', ')})`).join('; ')}.`);
  const split = input.split == null || input.split === '' ? 50 : Number(input.split);
  if (!Number.isInteger(split) || split < LIMITS.minSplit || split > LIMITS.maxSplit) throw bad(400, `split is the percentage of learners who get B, a whole number from ${LIMITS.minSplit} to ${LIMITS.maxSplit}.`);
  // The value must already be the right kind: the Control Center's own coercion would turn null, '' or true into 0 or 1.
  const type = ENGINE_CATALOG.find(e => e.id === engine)?.params[param]?.type;
  if ((type === 'number' && !(typeof input.value === 'number' && Number.isFinite(input.value))) || (type === 'boolean' && typeof input.value !== 'boolean') || (type === 'enum' && typeof input.value !== 'string')) throw bad(400, `B must be a ${type === 'number' ? 'number' : type === 'boolean' ? 'true or false value' : 'listed choice'}.`);
  // The same checks the Control Center applies to the setting itself (type, range, allowed values).
  const value = validateControl(currentCtl, {[engine]: {[param]: input.value}})[engine][param];
  if (same(value, currentCtl.engines[engine][param])) throw bad(400, 'B is the same as the current value. Choose a different value to test.');
  return {name, engine, param, value, control: currentCtl.engines[engine][param], split, note: String(input.note ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, LIMITS.note)};
}

// Standard normal distribution function (Abramowitz and Stegun 7.1.26 for the error function).
export function normalCdf(z) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
  return 0.5 * (1 + Math.sign(z) * erf);
}
// Two-proportion z-test with a pooled rate. Returns {z, p} (two-sided) or null when it cannot be computed.
export function twoProportionTest(r1, n1, r2, n2) {
  if (!(n1 > 0 && n2 > 0)) return null;
  const p1 = r1 / n1, p2 = r2 / n2, pool = (r1 + r2) / (n1 + n2), se = Math.sqrt(pool * (1 - pool) * (1 / n1 + 1 / n2));
  if (!(se > 0)) return {z: 0, p: 1};
  const z = (p2 - p1) / se;
  return {z, p: 2 * (1 - normalCdf(Math.abs(z)))};
}

// outcomes: {A: {n, xp, eligible, returned}, B: {...}} from experimentsDb.outcomes.
export function analyse(outcomes = {}, {minPerGroup = LIMITS.minPerGroup} = {}) {
  const view = o => {
    const n = o?.n || 0, eligible = o?.eligible || 0, returned = o?.returned || 0;
    return {n, eligible, returned, returnRate: eligible ? +(100 * returned / eligible).toFixed(1) : null, avgXp: n ? +((o.xp || 0) / n).toFixed(1) : null};
  };
  const A = view(outcomes.A), B = view(outcomes.B);
  const test = twoProportionTest(A.returned, A.eligible, B.returned, B.eligible);
  let verdict, summary;
  if (A.eligible < minPerGroup || B.eligible < minPerGroup) {
    verdict = 'not-enough-data';
    summary = `Not enough data yet. Each group needs at least ${minPerGroup} learners who were shown their version at least a day ago (A has ${A.eligible}, B has ${B.eligible}).`;
  } else if (test.p >= 0.05) {
    verdict = 'no-clear-difference';
    summary = `No clear difference in how many learners came back (A ${A.returnRate}%, B ${B.returnRate}%; p = ${test.p.toFixed(3)}). Keep the current setting, or let the test run longer.`;
  } else {
    verdict = B.returnRate > A.returnRate ? 'b-better' : 'a-better';
    summary = `${verdict === 'b-better' ? 'B' : 'A'} brought more learners back (A ${A.returnRate}%, B ${B.returnRate}%; p = ${test.p.toFixed(3)}). ${verdict === 'b-better' ? 'To use B, change the setting in the Control Center.' : 'Keep the current setting.'} One test is evidence, not proof: check XP and run it again if the change is big.`;
  }
  return {A, B, test: test && {z: +test.z.toFixed(2), p: +test.p.toFixed(4)}, verdict, summary};
}

// ---------------------------------------------------------------- service
export function createExperiments(repo, {control, controlCached}) {
  const items = async q => (await repo.meta.get(q, EXPERIMENTS_KEY))?.items || [];
  const save = (q, list) => repo.meta.set(q, EXPERIMENTS_KEY, {items: list});
  const audit = (q, event, actor, exp, meta = {}) => repo.audit.append(q, {event, actor: actor || null, target: {type: 'experiment', id: exp.id}, meta: {name: exp.name, engine: exp.engine, param: exp.param, ...meta}});
  const publicView = e => ({id: e.id, name: e.name, engine: e.engine, param: e.param, control: e.control, value: e.value, split: e.split, status: e.status, note: e.note, createdAt: e.createdAt, startedAt: e.startedAt || null, stoppedAt: e.stoppedAt || null, createdBy: e.createdBy || null});

  let cache = null, cacheAt = 0, inflight = null;
  const CACHE_MS = 5000, invalidate = () => { cache = null; };
  async function running(getDb) {
    if (cache && Date.now() - cacheAt < CACHE_MS) return cache;
    if (inflight) return inflight;
    inflight = (async () => { cache = (await items(await getDb())).filter(e => e.status === 'running'); cacheAt = Date.now(); return cache; })().finally(() => { inflight = null; });
    return inflight;
  }
  // Engine settings as one signed-in learner sees them (the plain settings when no experiment is running).
  async function controlFor(getDb, userId) {
    const ctl = await controlCached(getDb);
    if (!userId) return ctl;
    const live = await running(getDb);
    return live.length ? applyExperiments(ctl, live, userId) : ctl;
  }
  // Records which group a learner is in, once. A small in-memory set keeps repeat visits from writing again.
  const seen = new Set();
  async function expose(getDb, userId) {
    if (!userId) return 0;
    const live = await running(getDb);
    let n = 0;
    for (const exp of live) {
      const key = `${exp.id}:${userId}`;
      if (seen.has(key)) continue;
      if (seen.size > 50000) seen.clear();
      if (await experimentsDb.expose(await getDb(), exp.id, userId, variantFor(exp, userId))) n++;
      seen.add(key); // only after the write worked, so a failed write is tried again on the next visit
    }
    return n;
  }

  const list = async q => (await items(q)).map(publicView);
  async function create(db, {input, by, reason, actor}) {
    const def = cleanExperiment(input, await control(db));
    return db.tx(async q => {
      await repo.lockMeta(q, EXPERIMENTS_KEY);
      const all = await items(q);
      if (all.length >= LIMITS.stored) throw bad(409, `At most ${LIMITS.stored} experiments are kept. Delete an old one first.`);
      const exp = {id: randomUUID(), ...def, status: 'draft', createdAt: new Date().toISOString(), createdBy: by || null};
      await save(q, [exp, ...all]);
      await audit(q, 'experiment_created', actor, exp, {reason: String(reason || '').slice(0, 300), value: exp.value, control: exp.control, split: exp.split});
      return publicView(exp);
    });
  }
  async function start(db, id, {reason, actor} = {}) {
    const current = await control(db);
    const out = await db.tx(async q => {
      await repo.lockMeta(q, EXPERIMENTS_KEY);
      const all = await items(q), exp = all.find(e => e.id === id);
      if (!exp) throw bad(404, 'No experiment with that id.');
      if (exp.status !== 'draft') throw bad(409, 'Only a draft can be started. Stopped experiments cannot be restarted: make a new one.');
      const live = all.filter(e => e.status === 'running');
      if (live.length >= LIMITS.running) throw bad(409, `At most ${LIMITS.running} experiments can run at once.`);
      if (live.some(e => e.engine === exp.engine && e.param === exp.param)) throw bad(409, 'Another experiment is already testing this setting.');
      // still valid against today's settings (the setting may have changed since the draft was made)
      const fresh = cleanExperiment({...exp}, current);
      const started = {...exp, value: fresh.value, control: fresh.control, status: 'running', startedAt: new Date().toISOString()};
      await save(q, all.map(e => e.id === id ? started : e));
      await audit(q, 'experiment_started', actor, started, {reason: String(reason || '').slice(0, 300), value: started.value, control: started.control, split: started.split});
      return publicView(started);
    });
    invalidate();
    return out;
  }
  async function stop(db, id, {reason, actor} = {}) {
    const out = await db.tx(async q => {
      await repo.lockMeta(q, EXPERIMENTS_KEY);
      const all = await items(q), exp = all.find(e => e.id === id);
      if (!exp) throw bad(404, 'No experiment with that id.');
      if (exp.status !== 'running') throw bad(409, 'This experiment is not running.');
      const stopped = {...exp, status: 'stopped', stoppedAt: new Date().toISOString()};
      await save(q, all.map(e => e.id === id ? stopped : e));
      await audit(q, 'experiment_stopped', actor, stopped, {reason: String(reason || '').slice(0, 300), exposed: await experimentsDb.exposureCount(q, id)});
      return publicView(stopped);
    });
    invalidate();
    return out;
  }
  async function remove(db, id, {reason, actor} = {}) {
    const out = await db.tx(async q => {
      await repo.lockMeta(q, EXPERIMENTS_KEY);
      const all = await items(q), exp = all.find(e => e.id === id);
      if (!exp) throw bad(404, 'No experiment with that id.');
      if (exp.status === 'running') throw bad(409, 'Stop the experiment before deleting it.');
      await save(q, all.filter(e => e.id !== id));
      await q.query('DELETE FROM experiment_exposures WHERE experiment_id = $1', [id]);
      await audit(q, 'experiment_deleted', actor, exp, {reason: String(reason || '').slice(0, 300)});
      return {ok: true};
    });
    invalidate();
    return out;
  }
  async function results(db, id, now = Date.now()) {
    const exp = (await items(db)).find(e => e.id === id);
    if (!exp) throw bad(404, 'No experiment with that id.');
    if (!exp.startedAt) return {experiment: publicView(exp), ...analyse({})};
    const end = exp.stoppedAt ? Date.parse(exp.stoppedAt) : now;
    // While a test runs, an edit of the tested value means group A is no longer the value the test started with.
    // After a stop, edits cannot affect the outcome (a winner is applied by hand), so no warning is shown.
    const nowValue = (await control(db)).engines?.[exp.engine]?.[exp.param];
    const warning = exp.status === 'running' && !same(nowValue, exp.control) ? `The ${exp.engine}.${exp.param} setting was changed in the Control Center after this test started (from ${JSON.stringify(exp.control)} to ${JSON.stringify(nowValue)}). Group A may not be what you meant to compare. Stop this test and start a new one.` : null;
    return {experiment: publicView(exp), warning, ...analyse(await experimentsDb.outcomes(db, id, new Date(end).toISOString()))};
  }
  return {list, create, start, stop, remove, results, controlFor, expose, running, invalidate};
}