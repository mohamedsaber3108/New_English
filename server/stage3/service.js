// Stage 3 database services: the Control Center config, automation rules and runs, custom situations, learner
// messages, stats and the leaderboard. q is a db or transaction handle (server/db). repo is server/db/repo.js.
import {randomUUID, createHash} from 'node:crypto';
import {CONTROL_KEY, CONTROL_HISTORY_KEY, HISTORY_LIMIT, mergeControl, validateControl, diffControl, publicControl} from './control.js';
import {PRESET_RULES, validateRule, matchRule, fillTemplate, periodKey} from './automation.js';
import {BUILTIN_SITUATIONS} from './situations.js';
import {validateSituation, situationCard} from './roleplay.js';
import {scenePlusOn} from './sceneplus.js';
import {createContentSets} from './contentset.js';
import {CONTENT_SETS} from './contentsets.js';
import {workWritingOn} from '../content/work-writing.js';
import {seasonsOn, badges as seasonBadges} from './seasons.js';
import {missionsOn} from './missions.js';
import {errorBankOn} from '../errorbank.js';
import {sayAgainOn} from './again.js';
import {firstMonthOn} from './firstmonth.js';
import {nextActivityPlanEnabled} from '../nextactivity.js';
import {sessionReportEnabled} from '../sessionreport.js';
import {placementV2Enabled} from '../placement.js';
import {challengeFor} from './challenges.js';
import {grammarConfigured} from '../grammar.js';
import {createExperiments} from './experiments.js';
import {cleanAudience, compileAudience} from './audience.js';
import {SOUND_IDS, SOUND_LABELS, cleanSounds} from './soundlib.js';
import {achievements, levelFromXp, leagueTable, settleLeague, leagueZones, LEAGUES, dailyRing} from './gamify.js';
import {learnerDay, streakFrom, streakInfo, setStreakFreezes} from '../learning.js';
import {streakFreezeEnabled, readFrozen, mergeDays} from '../streakfreeze.js';

export const SCHEDULE_KEY = 'control_center_schedule', RULES_KEY = 'automation_rules', SITUATIONS_KEY = 'custom_situations', LEASE_KEY = 'automation_lease';
const bad = (status, msg) => Object.assign(Error(msg), {status});
const num = v => Number(v) || 0;
const FACTS_PAGE = 2000, BROADCAST_BATCH = 5000, PRUNE_CHUNK = 5000, PRUNE_MAX_CHUNKS = 200;

export function createStage3(repo) {
  let cache = null, cacheAt = 0;
  const content = createContentSets(repo, CONTENT_SETS); // practice content the team edits (steps 2.3, 2.5, 2.6)
  const CACHE_MS = 5000;
  // C19: A/B tests on engine settings (server/stage3/experiments.js).
  const experiments = createExperiments(repo, {control, controlCached});

  // Every read of the settings also sets the streak freeze rule used by the whole app (learning.js).
  async function control(q) { const c = mergeControl(await repo.meta.get(q, CONTROL_KEY)); const g = c.engines?.gamification; setStreakFreezes(g?.enabled ? g.streakFreezes ?? 1 : 0); return c; }
  // One settings read at a time per instance (requests arriving during a refresh share it).
  let inflight = null;
  async function controlCached(getDb) {
    if (cache && Date.now() - cacheAt < CACHE_MS) return cache;
    if (inflight) return inflight;
    inflight = (async () => {
      const db = await getDb();
      try { await applyDue(db); } catch (e) { scheduleLog('warn', 'scheduled settings change could not be applied; it stays scheduled', {error: String(e?.message || e).slice(0, 120)}); }
      cache = await control(db); cacheAt = Date.now(); return cache;
    })().finally(() => { inflight = null; });
    return inflight;
  }
  // ---------------- scheduled settings changes (upgrade 1): a patch with a time, applied on the first settings read
  // after that time (within seconds) as one new version. Applying, removing and auditing happen in one transaction:
  // a database error leaves the change scheduled (tried again on the next read); a patch that is no longer valid is
  // removed and its failure audited. Audits are written here, so no caller can forget them.
  const SCHEDULER = {type: 'system', id: 'scheduler'};
  let scheduleLog = () => {};
  const setScheduleLog = fn => { scheduleLog = typeof fn === 'function' ? fn : () => {}; };
  async function scheduled(q) { return (await repo.meta.get(q, SCHEDULE_KEY))?.items || []; }
  async function scheduleChange(db, {engines, at, by, reason, actor}) {
    const when = new Date(at).getTime();
    if (!Number.isFinite(when) || when < Date.now() + 60000 || when > Date.now() + 90 * 86400000) throw bad(400, 'at: a time from one minute to 90 days from now.');
    const ok = validateControl(await control(db), engines); // must be valid now; checked again when applied
    // Keep only what was asked for, in its checked form: unknown keys never reach the stored item or the audit log.
    const patch = {};
    for (const [e, params] of Object.entries(engines && typeof engines === 'object' ? engines : {})) {
      if (!Object.hasOwn(ok, e) || !params || typeof params !== 'object') continue;
      for (const k of Object.keys(params)) if (Object.hasOwn(ok[e], k)) (patch[e] ??= {})[k] = ok[e][k];
    }
    if (!Object.keys(patch).length || JSON.stringify(patch).length > 20000) throw bad(400, 'engines: nothing to schedule, or too large.');
    return db.tx(async q => {
      await repo.lockMeta(q, SCHEDULE_KEY);
      const items = await scheduled(q);
      if (items.length >= 20) throw bad(400, 'At most 20 scheduled changes.');
      const item = {id: randomUUID(), at: new Date(when).toISOString(), engines: patch, by: by || null, actorId: actor?.id || null, actorRole: actor?.role || null, reason: String(reason || '').slice(0, 300), createdAt: new Date().toISOString()};
      await repo.meta.set(q, SCHEDULE_KEY, {items: [...items, item].sort((a, b) => (a.at < b.at ? -1 : 1))});
      await repo.audit.append(q, {event: 'control_change_scheduled', actor: actor || null, target: {type: 'setting', id: 'control_center'}, meta: {reason: item.reason, id: item.id, at: item.at, engines: patch}});
      return item;
    });
  }
  async function cancelScheduled(db, id, {reason = '', actor = null} = {}) {
    return db.tx(async q => {
      await repo.lockMeta(q, SCHEDULE_KEY);
      const items = await scheduled(q), item = items.find(x => x.id === id);
      if (!item) throw bad(404, 'No scheduled change with that id.');
      await repo.meta.set(q, SCHEDULE_KEY, {items: items.filter(x => x.id !== id)});
      await repo.audit.append(q, {event: 'control_change_unscheduled', actor, target: {type: 'setting', id: 'control_center'}, meta: {reason: String(reason).slice(0, 300), id: item.id, at: item.at, engines: item.engines}});
      return item;
    });
  }
  async function applyDue(db, now = Date.now()) {
    if (!(await scheduled(db)).some(x => new Date(x.at).getTime() <= now)) return 0;
    const n = await db.tx(async q => {
      await repo.lockMeta(q, SCHEDULE_KEY);
      const all = await scheduled(q), ready = all.filter(x => new Date(x.at).getTime() <= now);
      for (const item of ready) {
        try {
          // The person who scheduled it must still be an active administrator with the same role.
          if (item.actorId) {
            const a = (await q.query('SELECT role, status FROM admins WHERE id = $1', [item.actorId])).rows[0];
            if (!a || a.status !== 'active' || (item.actorRole && a.role !== item.actorRole)) throw bad(403, 'The administrator who scheduled this change is no longer allowed to.');
          }
          await saveControlTx(q, item.engines, {email: 'scheduler'}, (q2, r) => r.changes.length ? repo.audit.append(q2, {event: 'control_engines_changed', actor: SCHEDULER, target: {type: 'setting', id: 'control_center'}, meta: {reason: `scheduled: ${item.reason}`, version: r.config.version, changes: r.changes.slice(0, 40), scheduledId: item.id, scheduledBy: item.by}}) : null);
        } catch (e) {
          if (!(e.status >= 400 && e.status < 500)) throw e; // database or other error: roll back, keep everything scheduled
          await repo.audit.append(q, {event: 'control_scheduled_change_failed', actor: SCHEDULER, target: {type: 'setting', id: 'control_center'}, meta: {id: item.id, at: item.at, error: String(e.message).slice(0, 200), scheduledBy: item.by}});
          scheduleLog('warn', 'scheduled settings change was not valid any more and was removed', {id: item.id});
        }
      }
      if (ready.length) await repo.meta.set(q, SCHEDULE_KEY, {items: all.filter(x => !ready.includes(x))});
      return ready.length;
    });
    if (n) invalidate();
    return n;
  }
  const invalidate = () => { cache = null; };

  // The change itself, inside the caller's transaction (used by saves and by scheduled changes).
  async function saveControlTx(q, patch, actor, onSaved) {
    {
      await repo.lockMeta(q, CONTROL_KEY);
      const before = await control(q), engines = validateControl(before, patch), changes = diffControl(before.engines, engines);
      if (!changes.length) return {config: before, changes};
      const next = {version: before.version + 1, engines, updatedAt: new Date().toISOString(), updatedBy: actor?.email || actor?.id || null};
      await repo.meta.set(q, CONTROL_KEY, next);
      const hist = (await repo.meta.get(q, CONTROL_HISTORY_KEY))?.items || [];
      await repo.meta.set(q, CONTROL_HISTORY_KEY, {items: [{version: next.version, at: next.updatedAt, by: next.updatedBy, changes, engines}, ...hist].slice(0, HISTORY_LIMIT)});
      const result = {config: mergeControl(next), changes};
      { const g = result.config.engines?.gamification; setStreakFreezes(g?.enabled ? g.streakFreezes ?? 1 : 0); }
      if (onSaved) await onSaved(q, result); // audit row commits or rolls back with the change
      return result;
    }
  }
  async function saveControl(db, patch, actor, onSaved) {
    const out = await db.tx(q => saveControlTx(q, patch, actor, onSaved));
    invalidate();
    return out;
  }
  async function history(q) { return ((await repo.meta.get(q, CONTROL_HISTORY_KEY))?.items || []).map(({engines, ...h}) => h); }
  async function rollback(db, version, actor, onSaved) {
    const h = ((await repo.meta.get(await db, CONTROL_HISTORY_KEY))?.items || []).find(x => x.version === Number(version));
    if (!h) throw bad(404, 'That version is not in the history.');
    return saveControl(db, h.engines, actor, onSaved);
  }

  // ---------------- situations
  async function customSituations(q) { return (await repo.meta.get(q, SITUATIONS_KEY))?.items || []; }
  async function allSituations(q, ctl) {
    const hidden = new Set(ctl.engines.situations.disabledBuiltins || []);
    const custom = (await customSituations(q)).filter(s => s.enabled !== false).map(s => ({...s, custom: true}));
    return [...BUILTIN_SITUATIONS.filter(s => !hidden.has(s.id)), ...custom];
  }
  async function situationById(q, ctl, id) { return (await allSituations(q, ctl)).find(s => s.id === id) || null; }
  async function saveSituation(db, input, onSaved) {
    const s = {...input, enabled: input.enabled !== false};
    const errors = validateSituation(s);
    if (errors.length) throw Object.assign(bad(400, errors.slice(0, 5).join(' ')), {errors});
    if (BUILTIN_SITUATIONS.some(b => b.id === s.id)) throw bad(409, 'That id belongs to a built-in situation. Choose another id.');
    if (JSON.stringify(s).length > 40000) throw bad(400, 'This situation is too large (40 KB at most).');
    return db.tx(async q => {
      await repo.lockMeta(q, SITUATIONS_KEY);
      const items = (await customSituations(q)).filter(x => x.id !== s.id);
      if (items.length >= 100) throw bad(400, 'At most 100 custom situations.');
      const saved = {...s, updatedAt: new Date().toISOString()};
      await repo.meta.set(q, SITUATIONS_KEY, {items: [...items, saved]});
      if (onSaved) await onSaved(q, saved);
      return saved;
    });
  }
  async function deleteSituation(db, id, onSaved) {
    return db.tx(async q => {
      await repo.lockMeta(q, SITUATIONS_KEY);
      const items = await customSituations(q);
      if (!items.some(x => x.id === id)) throw bad(404, 'No custom situation with that id.');
      await repo.meta.set(q, SITUATIONS_KEY, {items: items.filter(x => x.id !== id)});
      if (onSaved) await onSaved(q, {id});
      return {ok: true};
    });
  }

  // ---------------- public config
  async function platformConfig(getDb, userId = null) {
    // A signed-in learner in a running A/B test sees their group's value; everyone else sees the Control Center's.
    const ctl = userId ? await experiments.controlFor(getDb, userId) : await controlCached(getDb), db = await getDb();
    if (userId) experiments.expose(getDb, userId).catch(() => {}); // recorded once; a failure never affects the learner
    const pub = publicControl(ctl);
    const situations = pub.engines.situations.enabled ? (await allSituations(db, ctl)).map(situationCard) : [];
    if (scenePlusOn()) pub.engines = {...pub.engines, situations: {...pub.engines.situations, plus: true}};
    return {...pub, situations, grammar: grammarConfigured(), practice: {seasons: seasonsOn(), missions: missionsOn(), errors: errorBankOn(), again: sayAgainOn(), firstMonth: firstMonthOn(), today: nextActivityPlanEnabled(), report: sessionReportEnabled(), placement: placementV2Enabled(), workWriting: workWritingOn()}};
  }

  // ---------------- automation
  async function rules(q) { const v = await repo.meta.get(q, RULES_KEY); return v?.rules || PRESET_RULES.map(r => ({...r})); }
  async function saveRules(db, list, onSaved) {
    if (!Array.isArray(list) || list.length > 50) throw bad(400, 'Send 0 to 50 rules.');
    const clean = list.map(validateRule);
    if (new Set(clean.map(r => r.id)).size !== clean.length) throw bad(400, 'Rule ids must be unique.');
    await db.tx(async q => { await repo.lockMeta(q, RULES_KEY); await repo.meta.set(q, RULES_KEY, {rules: clean, updatedAt: new Date().toISOString()}); if (onSaved) await onSaved(q, clean); });
    return clean;
  }

  async function learnerFacts(q, {limit = FACTS_PAGE, now = Date.now(), after = null} = {}) {
    const rows = (await q.query(`SELECT u.id, u.name, u.status, u.email_verified, u.created_at, COALESCE((u.preferences->>'learning') <> 'false', true) AS reminders,
        (SELECT max(a.created_at) FROM learning_activities a WHERE a.user_id = u.id AND a.kind <> 'legacy') AS last_at,
        (SELECT COALESCE(sum(a.xp), 0) FROM learning_activities a WHERE a.user_id = u.id) AS xp,
        (SELECT COALESCE(sum(a.xp), 0) FROM learning_activities a WHERE a.user_id = u.id AND a.created_at > $1::timestamptz) AS week_xp,
        (SELECT count(*) FROM learning_activities a WHERE a.user_id = u.id AND a.kind NOT IN ('legacy', 'bonus')) AS sessions,
        (SELECT count(*) FROM learning_activities a WHERE a.user_id = u.id AND a.ref LIKE 'situation-%') AS situations,
        EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = u.id AND e.expires_at > $2) AS sub
      FROM users u WHERE ($4::text IS NULL OR u.id > $4::text) ORDER BY u.id LIMIT $3`, [new Date(now - 7 * 86400000).toISOString(), now, limit, after])).rows;
    const days = new Map();
    for (const r of (await q.query(`SELECT user_id, day FROM learning_activities WHERE kind NOT IN ('legacy', 'bonus') AND created_at > $1::timestamptz AND user_id = ANY($2::text[]) GROUP BY user_id, day`, [new Date(now - 90 * 86400000).toISOString(), rows.map(r => r.id)])).rows) {
      if (!days.has(r.user_id)) days.set(r.user_id, []); days.get(r.user_id).push(r.day);
    }
    const today = learnerDay(now), dayMs = 86400000;
    return rows.map(r => {
      const created = new Date(r.created_at).getTime(), last = r.last_at ? new Date(r.last_at).getTime() : null;
      return {id: r.id, firstName: String(r.name || '').trim().split(/\s+/)[0] || 'there', name: r.name, status: r.status, emailVerified: r.email_verified ? 'yes' : 'no',
        subscription: r.sub ? 'active' : 'none', reminders: !!r.reminders, xp: num(r.xp), weekXp: num(r.week_xp), sessions: num(r.sessions), situationsDone: num(r.situations),
        daysSinceSignup: Math.floor((now - created) / dayMs), daysInactive: Math.floor((now - (last ?? created)) / dayMs), streak: streakFrom((days.get(r.id) || []).sort().reverse(), today)};
    });
  }

  // Every learner, one page at a time (keyset on id), so memory stays flat however many learners there are.
  async function* learnerPages(q, {now = Date.now(), pageSize = FACTS_PAGE} = {}) {
    let after = null;
    for (;;) {
      const page = await learnerFacts(q, {limit: pageSize, now, after});
      if (!page.length) return;
      yield page;
      if (page.length < pageSize) return;
      after = page[page.length - 1].id;
    }
  }

  // Runs every enabled rule once. dryRun: counts only, writes nothing but the run row.
  async function runAutomation(db, opts = {}) {
    const {trigger = 'schedule', actor = null, dryRun = false, now = Date.now()} = opts;
    const ctl = await control(db), cfg = ctl.engines.automation;
    if (!cfg.enabled && trigger === 'schedule') return {skipped: 'engine off'};
    const list = (await rules(db)).filter(r => r.enabled);
    const runId = randomUUID(), detail = {rules: []};
    let matched = 0, acted = 0, learners = 0;
    const state = list.map(rule => {
      const key = periodKey(rule, now);
      return {rule, key, clientId: ('auto-' + key).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64), matched: 0, done: 0, sample: [], already: null};
    });
    // Learners each rule already reached in this period are skipped (no repeated no-op inserts).
    if (!dryRun) for (const st of state) st.already = new Set((st.rule.action.type === 'message'
      ? await db.query('SELECT user_id FROM learner_messages WHERE period_key = $1', [st.key])
      : st.rule.action.type === 'bonus_xp' ? await db.query('SELECT user_id FROM learning_activities WHERE client_id = $1', [st.clientId]) : {rows: []}).rows.map(r => r.user_id));
    // Upgrade 5: automatic messages each learner got in the last 7 days (broadcasts do not count).
    const weekCap = Number(cfg.maxMessagesPerWeek ?? 3), weekCount = new Map();
    if (weekCap > 0) for (const r of (await db.query("SELECT user_id, count(*) AS n FROM learner_messages WHERE source LIKE 'automation:%' AND created_at > $1::timestamptz GROUP BY user_id", [new Date(now - 7 * 86400000).toISOString()])).rows) weekCount.set(r.user_id, Number(r.n));
    for await (const page of learnerPages(db, {now, pageSize: Math.min(5000, Math.max(100, Number(opts.pageSize) || FACTS_PAGE))})) {
      learners += page.length;
      for (const st of state) {
        const {rule, key, clientId} = st;
        const hits = page.filter(f => matchRule(rule, f));
        st.matched += hits.length; matched += hits.length;
        for (const f of hits) if (st.sample.length < 8) st.sample.push({id: f.id, name: f.firstName});
        if (dryRun) {
          // A dry run applies the weekly cap too, so it reports what a real run would send.
          if (rule.action.type === 'message' && weekCap > 0) for (const f of hits) { if (!f.reminders || st.already?.has?.(f.id)) continue; const n = weekCount.get(f.id) || 0; if (n < weekCap) { weekCount.set(f.id, n + 1); st.wouldSend = (st.wouldSend || 0) + 1; } }
          continue;
        }
        for (const f of hits) {
          if (acted >= cfg.maxActionsPerRun) break;
          if (st.already.has(f.id)) continue;
          if (rule.action.type === 'message') {
            if (!f.reminders) continue; // the learner turned learning reminders off (account preferences)
            if (weekCap > 0 && (weekCount.get(f.id) || 0) >= weekCap) continue; // weekly cap reached
            const r = await db.query(`INSERT INTO learner_messages (id, user_id, source, period_key, title, body, tone) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
              [randomUUID(), f.id, `automation:${rule.id}`, key, fillTemplate(rule.action.title, f).slice(0, 120), fillTemplate(rule.action.body, f).slice(0, 700), rule.action.tone]);
            if (r.rows.length) { st.done++; acted++; weekCount.set(f.id, (weekCount.get(f.id) || 0) + 1); }
          } else if (rule.action.type === 'bonus_xp') {
            const r = await db.query(`INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at)
              VALUES ($1,$2,$3,'bonus','bonus',$4,'Functional English','[]'::jsonb,$5,$6::jsonb,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id`,
              [randomUUID(), f.id, clientId, rule.action.title, `Automation: ${rule.name}`, JSON.stringify({automation: rule.id}), rule.action.amount, learnerDay(now), new Date(now).toISOString()]);
            if (r.rows.length) { st.done++; acted++; }
          }
        }
      }
    }
    for (const st of state) detail.rules.push({id: st.rule.id, name: st.rule.name, action: st.rule.action.type, matched: st.matched, acted: st.done, ...(dryRun && st.wouldSend != null ? {wouldSend: st.wouldSend} : {}), sample: st.sample});
    const keepKeyedDays = (await rules(db)).filter(r => r.action?.type === 'message').reduce((m, r) => Math.max(m, Number(r.cooldownDays) || 0), 0);
    const pruned = dryRun ? 0 : await pruneMessages(db, {now, days: cfg.messageRetentionDays, keepKeyedDays});
    if (pruned) detail.pruned = pruned;
    await db.query(`INSERT INTO automation_runs (id, started_at, finished_at, trigger, actor, rules, matched, acted, detail) VALUES ($1,$2,now(),$3,$4,$5,$6,$7,$8::jsonb)`,
      [runId, new Date(now).toISOString(), dryRun ? 'dry-run' : trigger, actor, list.length, matched, acted, JSON.stringify(detail)]);
    return {id: runId, trigger: dryRun ? 'dry-run' : trigger, rules: list.length, learners, matched, acted, detail};
  }
  async function runs(q, limit = 20) { return (await q.query('SELECT * FROM automation_runs ORDER BY started_at DESC LIMIT $1', [limit])).rows.map(r => ({id: r.id, startedAt: r.started_at, finishedAt: r.finished_at, trigger: r.trigger, actor: r.actor, rules: r.rules, matched: r.matched, acted: r.acted, detail: r.detail})); }

  // One instance at a time: a lease row in meta, taken under a row lock.
  async function takeLease(db, owner, ms) {
    return db.tx(async q => {
      const cur = await repo.lockMeta(q, LEASE_KEY), now = Date.now();
      if (cur && cur.until > now && cur.owner !== owner) return false;
      await repo.meta.set(q, LEASE_KEY, {owner, until: now + ms});
      return true;
    });
  }
  function startScheduler(getDb, {log = () => {}, tickMs = 60000} = {}) {
    const owner = randomUUID();
    let last = 0, busy = false;
    const tick = async () => {
      if (busy) return; busy = true;
      try {
        const db = await getDb(), cfg = (await controlCached(getDb)).engines.automation;
        if (cfg.enabled && Date.now() - last >= cfg.intervalMinutes * 60000 && await takeLease(db, owner, cfg.intervalMinutes * 60000)) {
          last = Date.now();
          const r = await runAutomation(db, {trigger: 'schedule'});
          log('info', 'automation run', {matched: r.matched, acted: r.acted});
        }
      } catch (e) { log('error', 'automation run failed', {error: String(e?.message || e).slice(0, 300)}); }
      busy = false;
    };
    const t = setInterval(tick, tickMs); t.unref?.();
    setTimeout(tick, 15000).unref?.();
    return () => clearInterval(t);
  }

  // ---------------- scene funnel (upgrade 10): anonymous counts of how far learners get in each scene
  async function countStep(q, situationId, node) {
    const id = String(situationId || '').slice(0, 40), n = String(node || '').slice(0, 60);
    if (!id || !n) return;
    await q.query('INSERT INTO situation_funnel (situation_id, node, day, visits) VALUES ($1,$2,$3,1) ON CONFLICT (situation_id, node, day) DO UPDATE SET visits = situation_funnel.visits + 1', [id, n, learnerDay()]);
    // Retention: about once per 500 counts, rows older than 400 days are removed (counts only; no learner data).
    if (Math.random() < 0.002) await q.query('DELETE FROM situation_funnel WHERE day < $1', [learnerDay(Date.now() - 400 * 86400000)]);
  }
  const sinceDay = days => learnerDay(Date.now() - Math.max(1, Math.min(365, Number(days) || 30)) * 86400000);
  // One scene: starts, finishes by outcome, and how many starts reached each step (most visited first).
  async function funnel(q, situationId, {days = 30} = {}) {
    const rows = (await q.query('SELECT node, sum(visits) AS n FROM situation_funnel WHERE situation_id = $1 AND day >= $2 GROUP BY node', [String(situationId).slice(0, 40), sinceDay(days)])).rows.map(r => ({node: r.node, visits: num(r.n)}));
    // Markers hold a colon, which a scene step name can never have (so no step can be mistaken for them).
    const starts = rows.find(r => r.node === '_start:')?.visits || 0;
    const steps = rows.filter(r => r.node !== '_start:' && !r.node.startsWith('_end:')).sort((a, b) => b.visits - a.visits);
    const ends = Object.fromEntries(rows.filter(r => r.node.startsWith('_end:')).map(r => [r.node.slice(5), r.visits]));
    const finished = Object.values(ends).reduce((a, b) => a + b, 0);
    const pct = n => (starts ? Math.min(100, Math.round(100 * n / starts)) : null);
    return {situationId, days, starts, finished, finishedPct: pct(finished), droppedPct: starts ? Math.max(0, 100 - pct(finished)) : null, ends, steps: steps.map(x => ({...x, reachedPct: pct(x.visits)}))};
  }
  // All scenes: starts and finishes, most started first.
  async function funnelSummary(q, {days = 30} = {}) {
    const rows = (await q.query(`SELECT situation_id, COALESCE(sum(visits) FILTER (WHERE node = '_start:'), 0) AS starts, COALESCE(sum(visits) FILTER (WHERE left(node, 5) = '_end:'), 0) AS finished
      FROM situation_funnel WHERE day >= $1 GROUP BY situation_id ORDER BY 2 DESC LIMIT 50`, [sinceDay(days)])).rows;
    return rows.map(r => ({situationId: r.situation_id, starts: num(r.starts), finished: num(r.finished), finishedPct: num(r.starts) ? Math.min(100, Math.round(100 * num(r.finished) / num(r.starts))) : null}));
  }
  // ---------------- challenge calendar (upgrade 17): the next days' challenges, from the same rule learners get
  async function challengeCalendar(q, {days = 30} = {}) {
    const ctl = await control(q), n = Math.max(1, Math.min(60, Number(days) || 30));
    const situations = ctl.engines.situations.enabled ? await allSituations(q, ctl) : [];
    const out = [];
    for (let i = 0; i < n; i++) { const day = learnerDay(Date.now() + i * 86400000); out.push({day, challenge: challengeFor(day, ctl.engines.challenges, situations)}); }
    return out;
  }
  // ---------------- import scenes (upgrade 9): every scene is checked first; nothing is saved unless all are valid
  // Only the fields the built-in scenes use are kept from an imported file (nothing else is stored).
  const KNOWN_SCENE_FIELDS = new Set([...BUILTIN_SITUATIONS.flatMap(b => Object.keys(b)), 'enabled', 'opening', 'takeaway', 'pack']);
  const pickKnown = s => Object.fromEntries(Object.entries(s).filter(([k]) => KNOWN_SCENE_FIELDS.has(k)));
  async function importSituations(db, list, onSaved) {
    if (!Array.isArray(list) || !list.length) throw bad(400, 'Send a list of situations.');
    if (list.length > 20) throw bad(400, 'Import at most 20 situations at a time.');
    const ids = list.map(s => s?.id);
    if (new Set(ids).size !== ids.length) throw bad(400, 'Two situations in the file have the same id.');
    const problems = [];
    for (const s of list) {
      const e = validateSituation({...s, enabled: s?.enabled !== false});
      if (e.length) problems.push(`${String(s?.id || '?').slice(0, 40)}: ${e[0]}`);
      else if (BUILTIN_SITUATIONS.some(b => b.id === s.id)) problems.push(`${s.id}: that id belongs to a built-in situation.`);
      else if (JSON.stringify(s).length > 40000) problems.push(`${s.id}: too large (40 KB at most).`);
    }
    if (problems.length) throw Object.assign(bad(400, problems.slice(0, 5).join(' ')), {errors: problems});
    return db.tx(async q => {
      await repo.lockMeta(q, SITUATIONS_KEY);
      const now = new Date().toISOString(), incoming = list.map(s => ({...pickKnown(s), enabled: s.enabled !== false, updatedAt: now}));
      const items = (await customSituations(q)).filter(x => !ids.includes(x.id));
      if (items.length + incoming.length > 100) throw bad(400, 'At most 100 custom situations.');
      await repo.meta.set(q, SITUATIONS_KEY, {items: [...items, ...incoming]});
      if (onSaved) await onSaved(q, incoming);
      return incoming;
    });
  }
  // ---------------- weak sounds (upgrade 12): which sounds a learner swapped, over the last 8 weeks.
  // Every scored attempt (passed or not) records its sounds in voice_sound_events (migration 021).
  async function recordSounds(q, userId, list, {now = Date.now()} = {}) {
    const ids = cleanSounds(list);
    if (!ids.length) return 0;
    await q.query('INSERT INTO voice_sound_events (user_id, sound, created_at) SELECT $1, s, $3::timestamptz FROM unnest($2::text[]) AS s', [userId, ids, new Date(now).toISOString()]);
    if (Math.random() < 0.01) await q.query('DELETE FROM voice_sound_events WHERE created_at < $1::timestamptz', [new Date(now - 120 * 86400000).toISOString()]);
    return ids.length;
  }
  async function weakSounds(q, userId, {now = Date.now()} = {}) {
    const since = new Date(now - 56 * 86400000).toISOString();
    const rows = (await q.query('SELECT sound, created_at FROM voice_sound_events WHERE user_id = $1 AND created_at > $2::timestamptz ORDER BY created_at DESC LIMIT 2000', [userId, since])).rows;
    const attempts = num((await q.query("SELECT count(*) AS n FROM learning_activities WHERE user_id = $1 AND ref = 'pronunciation' AND created_at > $2::timestamptz", [userId, since])).rows[0]?.n);
    const by = new Map();
    for (const r of rows) {
      if (!SOUND_IDS.includes(r.sound)) continue;
      const week = Math.min(7, Math.max(0, Math.floor((now - new Date(r.created_at).getTime()) / (7 * 86400000))));
      const e = by.get(r.sound) || {id: r.sound, label: SOUND_LABELS[r.sound], total: 0, weeks: Array(8).fill(0)};
      e.total++; e.weeks[7 - week]++; by.set(r.sound, e);
    }
    return {passedAttempts: attempts, sounds: [...by.values()].sort((a, b) => b.total - a.total)};
  }
  // ---------------- retention cohorts (upgrade 30): learners grouped by the Cairo week (Monday start) they signed up,
  // and the share who practised in their 1st-4th week after signup. A week is shown only for members for whom it has
  // fully passed (members still inside it are left out of that column). Counts only, the last 8 signup weeks.
  async function cohorts(q, {now = Date.now(), weeks = 8} = {}) {
    const n = Math.max(1, Math.min(12, Number(weeks) || 8)), WEEK = 7 * 86400000;
    const thisWeek = leagueWeek(now).start, first = new Date(Date.parse(thisWeek + 'T12:00:00Z') - (n - 1) * WEEK).toISOString().slice(0, 10);
    const sinceTs = new Date(Date.parse(first + 'T00:00:00Z') - 86400000).toISOString(); // a day early (time zone), filtered below
    const users = (await q.query('SELECT id, created_at FROM users WHERE created_at > $1::timestamptz', [sinceTs])).rows;
    const acts = (await q.query(`SELECT a.user_id, array_agg(DISTINCT floor(extract(epoch FROM (a.created_at - u.created_at)) / 604800)::int) AS wk
      FROM learning_activities a JOIN users u ON u.id = a.user_id
      WHERE u.created_at > $1::timestamptz AND a.kind NOT IN ('legacy', 'bonus') AND a.created_at >= u.created_at AND a.created_at < u.created_at + interval '28 days'
      GROUP BY a.user_id`, [sinceTs])).rows;
    const activeWeeks = new Map(acts.map(r => [r.user_id, new Set((r.wk || []).map(Number))]));
    const byWeek = new Map();
    for (const u of users) { const t = new Date(u.created_at).getTime(), w = leagueWeek(t).start; if (w < first) continue; if (!byWeek.has(w)) byWeek.set(w, []); byWeek.get(w).push({id: u.id, t}); }
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const start = new Date(Date.parse(thisWeek + 'T12:00:00Z') - i * WEEK).toISOString().slice(0, 10), members = byWeek.get(start) || [];
      const share = w => { const done = members.filter(m => now - m.t >= (w + 1) * WEEK); return done.length ? Math.round(100 * done.filter(m => activeWeeks.get(m.id)?.has(w)).length / done.length) : null; };
      out.push({weekStarting: start, signups: members.length, active: [0, 1, 2, 3].map(share)});
    }
    return out;
  }
  // ---------------- messages
  async function messages(q, userId) { return (await q.query('SELECT id, source, title, body, tone, created_at, read_at FROM learner_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [userId])).rows.map(r => ({id: r.id, source: r.source.startsWith('automation') ? 'automation' : r.source, title: r.title, body: r.body, tone: r.tone, createdAt: r.created_at, read: !!r.read_at})); }
  // Retention: read messages older than `days`, and any message older than twice that, are deleted, in chunks of
  // PRUNE_CHUNK (short locks), at most PRUNE_MAX_CHUNKS per run. Automation messages are also the record that a rule
  // already reached a learner in its period, so they are kept while the longest rule cooldown (keepKeyedDays) lasts.
  async function pruneMessages(q, {now = Date.now(), days = 90, keepKeyedDays = 0} = {}) {
    const d = Math.max(7, Number(days) || 90), cut = new Date(now - d * 86400000).toISOString(), hard = new Date(now - 2 * d * 86400000).toISOString();
    const keyed = new Date(now - Math.max(0, Number(keepKeyedDays) || 0) * 86400000).toISOString();
    let total = 0;
    for (let i = 0; i < PRUNE_MAX_CHUNKS; i++) {
      const r = await q.query(`DELETE FROM learner_messages WHERE id IN (SELECT id FROM learner_messages
        WHERE ((read_at IS NOT NULL AND created_at < $1::timestamptz) OR created_at < $2::timestamptz)
          AND NOT (source LIKE 'automation:%' AND created_at >= $3::timestamptz) LIMIT ${PRUNE_CHUNK})`, [cut, hard, keyed]);
      total += r.rowCount ?? 0;
      if ((r.rowCount ?? 0) < PRUNE_CHUNK) break;
    }
    return total;
  }
  async function markRead(q, userId, id) { await q.query('UPDATE learner_messages SET read_at = now() WHERE user_id = $1 AND id = $2 AND read_at IS NULL', [userId, id]); }
  // The broadcast audience as SQL (constant text) plus its parameters, numbered from $n. A fixed audience has one
  // parameter; a custom audience (server/stage3/audience.js, D3) has one per value.
  function audienceSql(audience, n = 5) {
    const a = cleanAudience(audience);
    if (typeof a !== 'string') return {...compileAudience(a, n), audience: a};
    const where = a === 'subscribers' ? `WHERE status = 'active' AND EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = users.id AND e.expires_at > ${'$' + n})`
      : a === 'active' ? `WHERE status = 'active' AND EXISTS (SELECT 1 FROM learning_activities a WHERE a.user_id = users.id AND a.created_at > ${'$' + n}::timestamptz)` : `WHERE status = 'active' AND ${'$' + n}::text IS NOT NULL`;
    const param = a === 'subscribers' ? Date.now() : a === 'active' ? new Date(Date.now() - 14 * 86400000).toISOString() : 'x';
    return {where, params: [param], audience: a};
  }
  // Upgrade 2: how many learners a broadcast would reach now, and (for admins who may see learners) a few first names.
  async function broadcastPreview(q, {audience = 'all', withSample = false} = {}) {
    const {where, params, audience: clean} = audienceSql(audience, 1);
    const n = Number((await q.query(`SELECT count(*) AS n FROM users ${where}`, params)).rows[0].n);
    const sample = withSample ? (await q.query(`SELECT name FROM users ${where} ORDER BY created_at DESC LIMIT 5`, params)).rows.map(r => (String(r.name || '').trim().split(/\s+/)[0] || 'Learner').slice(0, 16)) : [];
    return {audience: clean, count: n, sample};
  }
  async function broadcast(db, {title, body, tone = 'info', audience = 'all'}) {
    const t = String(title || '').trim().slice(0, 100), b = String(body || '').trim().slice(0, 600);
    if (t.length < 3 || b.length < 3) throw bad(400, 'A broadcast needs a title and a message.');
    if (!['info', 'success', 'warning'].includes(tone)) throw bad(400, 'tone: info, success or warning.');
    const {where, params, audience: clean} = audienceSql(audience), after$ = '$' + (5 + params.length);
    // Same text, tone and audience on the same UTC day = the same broadcast key. A retry, a double click or a failure
    // after some batches sends only to learners who do not have it yet (unique (user_id, period_key) and the id).
    const key = 'broadcast:' + createHash('sha256').update(JSON.stringify([t, b, tone, clean, new Date().toISOString().slice(0, 10)])).digest('hex').slice(0, 32);
    let sent = 0, reached = 0, after = '';
    for (;;) {
      // The page is chosen first, in database order, and the cursor is its max id in the same collation.
      const r = (await db.query(`WITH page AS (SELECT users.id FROM users ${where} AND users.id > ${after$} ORDER BY users.id LIMIT ${BROADCAST_BATCH}),
        ins AS (INSERT INTO learner_messages (id, user_id, source, period_key, title, body, tone)
          SELECT md5($1 || page.id), page.id, 'broadcast', $1, $2, $3, $4 FROM page ON CONFLICT DO NOTHING RETURNING 1)
        SELECT (SELECT count(*) FROM page) AS n, (SELECT max(id) FROM page) AS last, (SELECT count(*) FROM ins) AS sent`, [key, t, b, tone, ...params, after])).rows[0];
      const n = Number(r.n);
      sent += Number(r.sent); reached += n;
      if (n < BROADCAST_BATCH || !r.last) break;
      after = r.last;
    }
    return {sent, reached, id: key};
  }

  // ---------------- learner stats, achievements, leaderboard
  async function learnerStats(q, userId, ctl) {
    const r = (await q.query(`SELECT
        COALESCE(sum(xp), 0) AS xp,
        count(*) FILTER (WHERE kind NOT IN ('legacy', 'bonus')) AS sessions,
        count(*) FILTER (WHERE ref LIKE 'situation-%') AS situations,
        count(*) FILTER (WHERE ref LIKE 'situation-%' AND metrics->>'stars' = '3') AS stars3,
        count(*) FILTER (WHERE kind = 'pronunciation') AS pron,
        COALESCE(max(CASE WHEN kind = 'pronunciation' AND (metrics->>'score') ~ '^[0-9]{1,3}$' THEN (metrics->>'score')::int END), 0) AS pron_best,
        count(*) FILTER (WHERE ref LIKE 'challenge-%') AS challenges,
        COALESCE(sum(xp) FILTER (WHERE day = $2), 0) AS today_xp,
        COALESCE(sum(xp) FILTER (WHERE created_at > $3::timestamptz), 0) AS week_xp
      FROM learning_activities WHERE user_id = $1`, [userId, learnerDay(), new Date(Date.now() - 7 * 86400000).toISOString()])).rows[0];
    const reviews = num((await q.query('SELECT COALESCE(sum(reps), 0) AS n FROM review_cards WHERE user_id = $1', [userId])).rows[0]?.n);
    const days = (await q.query("SELECT DISTINCT day FROM learning_activities WHERE user_id = $1 AND kind NOT IN ('legacy', 'bonus') ORDER BY day DESC LIMIT 400", [userId])).rows.map(x => x.day);
    const si = streakInfo(streakFreezeEnabled() ? mergeDays(days, await readFrozen(q, userId)) : days);
    const stats = {xp: num(r.xp), streak: si.streak, freezesLeft: si.freezesLeft, frozenDays: si.frozen.length, sessions: num(r.sessions), situationsDone: num(r.situations), situationStars3: num(r.stars3), pronunciationAttempts: num(r.pron), pronunciationBest: num(r.pron_best), reviewsDone: reviews, challengesDone: num(r.challenges), todayXp: num(r.today_xp), weekXp: num(r.week_xp)};
    const g = ctl.engines.gamification;
    return {stats, level: levelFromXp(stats.xp, g), ring: dailyRing(stats.todayXp, g), achievements: achievements(stats, g), ...(seasonsOn() ? {badges: await seasonBadges(q, userId)} : {})};
  }
  let boardCache = new Map(), settledWeek = '';
  // Monday of the current Cairo week, and how many days are left until the next Monday (1-7).
  function leagueWeek(now = Date.now()) {
    const today = learnerDay(now), d = new Date(today + 'T12:00:00Z'), dow = (d.getUTCDay() + 6) % 7; // Monday = 0
    const start = new Date(d.getTime() - dow * 86400000).toISOString().slice(0, 10);
    return {start, resetsInDays: 7 - dow};
  }
  const dayShift = (start, days) => new Date(Date.parse(start + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  // shortcut: a league is read up to LEAGUE_CAP learners. The table and the Monday move read the same rows through the
  // same query, so they always agree; a league above the cap would need a count query and a per-learner rank.
  const LEAGUE_CAP = 20000;
  const leagueGroup = async (q, from, to, tier) => (await q.query(`SELECT u.id, u.name, sum(a.xp) AS week_xp FROM users u JOIN learning_activities a ON a.user_id = u.id LEFT JOIN league_tiers t ON t.user_id = u.id
    WHERE u.status = 'active' AND a.day >= $1 AND a.day < $2 AND COALESCE(t.tier, 0) = $3 GROUP BY u.id, u.name HAVING sum(a.xp) > 0 ORDER BY sum(a.xp) DESC, u.id LIMIT ${LEAGUE_CAP}`, [from, to, tier])).rows;
  // D15: on the first league read of a new week the week that just ended is settled once. In each league the top
  // places go up and the bottom places go down (server/stage3/gamify.js leagueZones). The primary key on
  // league_settlements lets only one request do it, so a second server or a second tab cannot move anyone twice.
  // Inside one server, requests that arrive together share one run (settling), so they do not each hold a connection.
  let settling = null, settleFailedAt = 0;
  function settleLeagueWeek(db, g, now = Date.now()) {
    const week = leagueWeek(now);
    if (settledWeek === week.start) return Promise.resolve(null);
    if (settling && settling.week === week.start) return settling.promise;
    const promise = (async () => {
      const last = dayShift(week.start, -7);
      if ((await db.query('SELECT 1 FROM league_settlements WHERE week_start = $1', [last])).rows.length) { settledWeek = week.start; return null; }
      const done = await db.tx(async q => {
        if (!(await q.query('INSERT INTO league_settlements (week_start) VALUES ($1) ON CONFLICT DO NOTHING RETURNING week_start', [last])).rows.length) return null;
        const rows = [];
        for (let tier = 0; tier < LEAGUES.length; tier++) for (const r of await leagueGroup(q, last, week.start, tier)) rows.push({id: r.id, tier, weekXp: num(r.week_xp)});
        const moves = settleLeague(rows, g);
        for (const m of moves) await q.query(`INSERT INTO league_tiers (user_id, tier, changed_week, moved) VALUES ($1, $2, $3, $4)
          ON CONFLICT (user_id) DO UPDATE SET tier = EXCLUDED.tier, changed_week = EXCLUDED.changed_week, moved = EXCLUDED.moved`, [m.id, m.to, week.start, m.to > m.from ? 1 : -1]);
        await q.query('UPDATE league_settlements SET moved = $2 WHERE week_start = $1', [last, moves.length]);
        return {week: last, moved: moves.length};
      });
      settledWeek = week.start; boardCache = new Map();
      return done;
    })().finally(() => { if (settling && settling.week === week.start) settling = null; });
    settling = {week: week.start, promise};
    return promise;
  }
  // One league's rows for this week, cached for 60 s per league (shared by the learner table and the admin view).
  async function groupRows(q, week, tier) {
    const key = tier + ':' + week.start, hit = boardCache.get(key);
    if (hit && Date.now() - hit.at < 60000) return hit.rows;
    const rows = await leagueGroup(q, week.start, dayShift(week.start, 7), tier);
    if (boardCache.size > 20) boardCache = new Map();
    boardCache.set(key, {at: Date.now(), rows});
    return rows;
  }
  async function leaderboard(q, ctl, meId = null) {
    const g = ctl.engines.gamification;
    if (!g.enabled || !g.leaderboard) return {enabled: false, rows: []};
    // Upgrade 15 and D15: the league is the calendar week (Monday to Sunday, Cairo days). Each learner is in one of five
    // leagues; the table shows that league only. The rows are cached for 60 s per league (one aggregate per minute, not
    // per request); "me" is marked per caller.
    const week = leagueWeek();
    // A failed settlement is logged and tried again after a minute; the table still shows.
    if (Date.now() - settleFailedAt > 60000) { try { await settleLeagueWeek(q, g); } catch (e) { settleFailedAt = Date.now(); console.error('league settlement failed:', e?.message || e); } }
    const mine = meId ? (await q.query('SELECT tier, changed_week::text AS changed, moved FROM league_tiers WHERE user_id = $1', [meId])).rows[0] : null;
    const tier = mine ? num(mine.tier) : 0;
    const rows = await groupRows(q, week, tier);
    // Names are free text: drop markup and control characters before showing them to other learners.
    const short = n => { const p = String(n || '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().split(/\s+/); return (p[0] || 'Learner').slice(0, 16) + (p[1] ? ' ' + p[1][0].toUpperCase() + '.' : ''); };
    // The id other learners see is a one-way hash of the learner and the week, not a piece of the real id.
    const alias = id => 'l' + createHash('sha256').update(week.start + ':' + id).digest('hex').slice(0, 10);
    const moved = mine && mine.changed === week.start ? (num(mine.moved) > 0 ? 'up' : 'down') : null;
    const moveAt = Math.max(0, Math.trunc(num(g.promote))) + Math.max(0, Math.trunc(num(g.demote))), big = rows.length > moveAt;
    return {enabled: true, weekStart: week.start, resetsInDays: week.resetsInDays, tier, tierName: LEAGUES[tier], topTier: tier === LEAGUES.length - 1, moved, moveAt, movesUp: big && tier < LEAGUES.length - 1, movesDown: big && tier > 0,
      rows: leagueTable(rows.map(r => ({id: r.id === meId ? 'me' : alias(r.id), name: short(r.name), weekXp: num(r.week_xp), me: r.id === meId})), g, tier)};
  }

  // D23: a read-only picture of what one learner sees: level, daily ring, achievements, league place, inbox and which
  // parts of the app are switched on for them (their A/B group included). Nothing here writes: it does not settle a
  // league week, record an A/B exposure or mark a message read, and it never returns the learner's email or phone.
  async function leagueStanding(q, userId, g, now = Date.now()) {
    const week = leagueWeek(now);
    const mine = (await q.query('SELECT tier, changed_week::text AS changed, moved FROM league_tiers WHERE user_id = $1', [userId])).rows[0];
    const tier = mine ? num(mine.tier) : 0;
    const rows = await groupRows(q, week, tier), at = rows.findIndex(r => r.id === userId);
    return {tier, tierName: LEAGUES[tier], weekStart: week.start, resetsInDays: week.resetsInDays, size: rows.length, rank: at < 0 ? null : at + 1, weekXp: at < 0 ? 0 : num(rows[at].week_xp),
      zone: at < 0 ? null : leagueZones(rows.length, tier, g)(at + 1), moved: mine && mine.changed === week.start ? (num(mine.moved) > 0 ? 'up' : 'down') : null};
  }
  async function asLearner(q, userId) {
    const u = (await q.query('SELECT id, name, status, created_at FROM users WHERE id = $1', [String(userId || '').slice(0, 64)])).rows[0];
    if (!u) throw bad(404, 'User not found.');
    const ctl = await experiments.controlFor(() => Promise.resolve(q), u.id), g = ctl.engines.gamification;
    const me = await learnerStats(q, u.id, ctl);
    return {
      learner: {id: u.id, name: String(u.name || '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Learner', status: u.status, joined: new Date(u.created_at).toISOString()},
      me, league: g.enabled && g.leaderboard ? await leagueStanding(q, u.id, g) : null,
      messages: await messages(q, u.id),
      enginesOn: Object.entries(ctl.engines).filter(([, v]) => v && v.enabled !== false).map(([id]) => id).sort(),
      enginesOff: Object.entries(ctl.engines).filter(([, v]) => v && v.enabled === false).map(([id]) => id).sort()
    };
  }

  // ---------------- admin insights
  async function insights(q) {
    const since = new Date(Date.now() - 14 * 86400000).toISOString();
    const byDay = (await q.query(`SELECT day, count(*) AS n, count(DISTINCT user_id) AS learners,
        count(*) FILTER (WHERE ref LIKE 'situation-%') AS situations, count(*) FILTER (WHERE kind = 'pronunciation') AS voice, count(*) FILTER (WHERE ref LIKE 'challenge-%') AS challenges
      FROM learning_activities WHERE created_at > $1::timestamptz AND kind <> 'legacy' GROUP BY day ORDER BY day`, [since])).rows.map(r => ({day: r.day, activities: num(r.n), learners: num(r.learners), situations: num(r.situations), voice: num(r.voice), challenges: num(r.challenges)}));
    const top = (await q.query(`SELECT ref, count(*) AS n, avg(CASE WHEN (metrics->>'score') ~ '^[0-9]{1,3}$' THEN (metrics->>'score')::int END) AS avg_score
      FROM learning_activities WHERE ref LIKE 'situation-%' GROUP BY ref ORDER BY n DESC LIMIT 12`)).rows.map(r => ({id: r.ref.slice(10), plays: num(r.n), avgScore: r.avg_score == null ? null : Math.round(Number(r.avg_score))}));
    const voice = (await q.query(`SELECT count(*) AS n, avg(CASE WHEN (metrics->>'score') ~ '^[0-9]{1,3}$' THEN (metrics->>'score')::int END) AS avg FROM learning_activities WHERE kind = 'pronunciation'`)).rows[0];
    const totals = (await q.query(`SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM users WHERE status = 'suspended') AS suspended,
      (SELECT count(DISTINCT user_id) FROM learning_activities WHERE created_at > $1::timestamptz) AS active7, (SELECT count(*) FROM learner_messages) AS messages`, [new Date(Date.now() - 7 * 86400000).toISOString()])).rows[0];
    return {byDay, topSituations: top, voice: {attempts: num(voice.n), avgScore: voice.avg == null ? null : Math.round(Number(voice.avg))}, totals: {users: num(totals.users), suspended: num(totals.suspended), active7: num(totals.active7), messages: num(totals.messages)}};
  }

  return {content, pruneMessages, learnerPages, control, controlCached, invalidate, saveControl, history, rollback, customSituations, allSituations, situationById, saveSituation, deleteSituation, platformConfig, experiments, controlFor: experiments.controlFor,
    rules, saveRules, learnerFacts, broadcastPreview, leagueWeek, settleLeagueWeek, leagueStanding, asLearner, cohorts, scheduled, scheduleChange, cancelScheduled, applyDue, setScheduleLog, weakSounds, recordSounds, countStep, funnel, funnelSummary, challengeCalendar, importSituations, runAutomation, runs, startScheduler, messages, markRead, broadcast, learnerStats, leaderboard, insights};
}
