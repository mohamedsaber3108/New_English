// Stage 3 database services: the Control Center config, automation rules and runs, custom situations, learner
// messages, stats and the leaderboard. q is a db or transaction handle (server/db). repo is server/db/repo.js.
import {randomUUID} from 'node:crypto';
import {CONTROL_KEY, CONTROL_HISTORY_KEY, HISTORY_LIMIT, mergeControl, validateControl, diffControl, publicControl} from './control.js';
import {PRESET_RULES, validateRule, matchRule, fillTemplate, periodKey} from './automation.js';
import {BUILTIN_SITUATIONS} from './situations.js';
import {validateSituation, situationCard} from './roleplay.js';
import {achievements, levelFromXp, leagueTable, dailyRing} from './gamify.js';
import {learnerDay, streakFrom} from '../learning.js';

export const RULES_KEY = 'automation_rules', SITUATIONS_KEY = 'custom_situations', LEASE_KEY = 'automation_lease';
const bad = (status, msg) => Object.assign(Error(msg), {status});
const num = v => Number(v) || 0;

export function createStage3(repo) {
  let cache = null, cacheAt = 0;
  const CACHE_MS = 5000;

  async function control(q) { return mergeControl(await repo.meta.get(q, CONTROL_KEY)); }
  async function controlCached(getDb) {
    if (cache && Date.now() - cacheAt < CACHE_MS) return cache;
    cache = await control(await getDb()); cacheAt = Date.now(); return cache;
  }
  const invalidate = () => { cache = null; };

  async function saveControl(db, patch, actor) {
    const out = await db.tx(async q => {
      await repo.lockMeta(q, CONTROL_KEY);
      const before = await control(q), engines = validateControl(before, patch), changes = diffControl(before.engines, engines);
      if (!changes.length) return {config: before, changes};
      const next = {version: before.version + 1, engines, updatedAt: new Date().toISOString(), updatedBy: actor?.email || actor?.id || null};
      await repo.meta.set(q, CONTROL_KEY, next);
      const hist = (await repo.meta.get(q, CONTROL_HISTORY_KEY))?.items || [];
      await repo.meta.set(q, CONTROL_HISTORY_KEY, {items: [{version: next.version, at: next.updatedAt, by: next.updatedBy, changes, engines}, ...hist].slice(0, HISTORY_LIMIT)});
      return {config: mergeControl(next), changes};
    });
    invalidate();
    return out;
  }
  async function history(q) { return ((await repo.meta.get(q, CONTROL_HISTORY_KEY))?.items || []).map(({engines, ...h}) => h); }
  async function rollback(db, version, actor) {
    const h = ((await repo.meta.get(await db, CONTROL_HISTORY_KEY))?.items || []).find(x => x.version === Number(version));
    if (!h) throw bad(404, 'That version is not in the history.');
    return saveControl(db, h.engines, actor);
  }

  // ---------------- situations
  async function customSituations(q) { return (await repo.meta.get(q, SITUATIONS_KEY))?.items || []; }
  async function allSituations(q, ctl) {
    const hidden = new Set(ctl.engines.situations.disabledBuiltins || []);
    const custom = (await customSituations(q)).filter(s => s.enabled !== false).map(s => ({...s, custom: true}));
    return [...BUILTIN_SITUATIONS.filter(s => !hidden.has(s.id)), ...custom];
  }
  async function situationById(q, ctl, id) { return (await allSituations(q, ctl)).find(s => s.id === id) || null; }
  async function saveSituation(db, input) {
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
      return saved;
    });
  }
  async function deleteSituation(db, id) {
    return db.tx(async q => {
      await repo.lockMeta(q, SITUATIONS_KEY);
      const items = await customSituations(q);
      if (!items.some(x => x.id === id)) throw bad(404, 'No custom situation with that id.');
      await repo.meta.set(q, SITUATIONS_KEY, {items: items.filter(x => x.id !== id)});
      return {ok: true};
    });
  }

  // ---------------- public config
  async function platformConfig(getDb) {
    const ctl = await controlCached(getDb), db = await getDb();
    const pub = publicControl(ctl);
    const situations = pub.engines.situations.enabled ? (await allSituations(db, ctl)).map(situationCard) : [];
    return {...pub, situations};
  }

  // ---------------- automation
  async function rules(q) { const v = await repo.meta.get(q, RULES_KEY); return v?.rules || PRESET_RULES.map(r => ({...r})); }
  async function saveRules(db, list) {
    if (!Array.isArray(list) || list.length > 50) throw bad(400, 'Send 0 to 50 rules.');
    const clean = list.map(validateRule);
    if (new Set(clean.map(r => r.id)).size !== clean.length) throw bad(400, 'Rule ids must be unique.');
    await db.tx(async q => { await repo.lockMeta(q, RULES_KEY); await repo.meta.set(q, RULES_KEY, {rules: clean, updatedAt: new Date().toISOString()}); });
    return clean;
  }

  async function learnerFacts(q, {limit = 20000, now = Date.now()} = {}) {
    const rows = (await q.query(`SELECT u.id, u.name, u.status, u.email_verified, u.created_at, COALESCE((u.preferences->>'learning') <> 'false', true) AS reminders,
        (SELECT max(a.created_at) FROM learning_activities a WHERE a.user_id = u.id AND a.kind <> 'legacy') AS last_at,
        (SELECT COALESCE(sum(a.xp), 0) FROM learning_activities a WHERE a.user_id = u.id) AS xp,
        (SELECT COALESCE(sum(a.xp), 0) FROM learning_activities a WHERE a.user_id = u.id AND a.created_at > $1::timestamptz) AS week_xp,
        (SELECT count(*) FROM learning_activities a WHERE a.user_id = u.id AND a.kind NOT IN ('legacy', 'bonus')) AS sessions,
        (SELECT count(*) FROM learning_activities a WHERE a.user_id = u.id AND a.ref LIKE 'situation-%') AS situations,
        EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = u.id AND e.expires_at > $2) AS sub
      FROM users u ORDER BY u.created_at DESC LIMIT $3`, [new Date(now - 7 * 86400000).toISOString(), now, limit])).rows;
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

  // Runs every enabled rule once. dryRun: counts only, writes nothing but the run row.
  async function runAutomation(db, {trigger = 'schedule', actor = null, dryRun = false, now = Date.now()} = {}) {
    const ctl = await control(db), cfg = ctl.engines.automation;
    if (!cfg.enabled && trigger === 'schedule') return {skipped: 'engine off'};
    const list = (await rules(db)).filter(r => r.enabled);
    const facts = await learnerFacts(db, {now});
    const runId = randomUUID(), detail = {rules: []};
    let matched = 0, acted = 0;
    for (const rule of list) {
      const hits = facts.filter(f => matchRule(rule, f));
      matched += hits.length;
      let done = 0;
      const key = periodKey(rule, now);
      const clientId = ('auto-' + key).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);
      // Learners this rule already reached in this period are skipped before the loop (no repeated no-op inserts).
      const already = dryRun ? new Set() : new Set((rule.action.type === 'message'
        ? await db.query('SELECT user_id FROM learner_messages WHERE period_key = $1', [key])
        : rule.action.type === 'bonus_xp' ? await db.query('SELECT user_id FROM learning_activities WHERE client_id = $1', [clientId]) : {rows: []}).rows.map(r => r.user_id));
      if (!dryRun) for (const f of hits) {
        if (acted >= cfg.maxActionsPerRun) break;
        if (already.has(f.id)) continue;
        if (rule.action.type === 'message') {
          if (!f.reminders) continue; // the learner turned learning reminders off (account preferences)
          const r = await db.query(`INSERT INTO learner_messages (id, user_id, source, period_key, title, body, tone) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
            [randomUUID(), f.id, `automation:${rule.id}`, key, fillTemplate(rule.action.title, f).slice(0, 120), fillTemplate(rule.action.body, f).slice(0, 700), rule.action.tone]);
          if (r.rows.length) { done++; acted++; }
        } else if (rule.action.type === 'bonus_xp') {
          const r = await db.query(`INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at)
            VALUES ($1,$2,$3,'bonus','bonus',$4,'Functional English','[]'::jsonb,$5,$6::jsonb,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id`,
            [randomUUID(), f.id, clientId, rule.action.title, `Automation: ${rule.name}`, JSON.stringify({automation: rule.id}), rule.action.amount, learnerDay(now), new Date(now).toISOString()]);
          if (r.rows.length) { done++; acted++; }
        }
      }
      detail.rules.push({id: rule.id, name: rule.name, action: rule.action.type, matched: hits.length, acted: done, sample: hits.slice(0, 8).map(f => ({id: f.id, name: f.firstName}))});
    }
    await db.query(`INSERT INTO automation_runs (id, started_at, finished_at, trigger, actor, rules, matched, acted, detail) VALUES ($1,$2,now(),$3,$4,$5,$6,$7,$8::jsonb)`,
      [runId, new Date(now).toISOString(), dryRun ? 'dry-run' : trigger, actor, list.length, matched, acted, JSON.stringify(detail)]);
    return {id: runId, trigger: dryRun ? 'dry-run' : trigger, rules: list.length, learners: facts.length, matched, acted, detail};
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

  // ---------------- messages
  async function messages(q, userId) { return (await q.query('SELECT id, source, title, body, tone, created_at, read_at FROM learner_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30', [userId])).rows.map(r => ({id: r.id, source: r.source.startsWith('automation') ? 'automation' : r.source, title: r.title, body: r.body, tone: r.tone, createdAt: r.created_at, read: !!r.read_at})); }
  async function markRead(q, userId, id) { await q.query('UPDATE learner_messages SET read_at = now() WHERE user_id = $1 AND id = $2 AND read_at IS NULL', [userId, id]); }
  async function broadcast(db, {title, body, tone = 'info', audience = 'all'}) {
    const t = String(title || '').trim().slice(0, 100), b = String(body || '').trim().slice(0, 600);
    if (t.length < 3 || b.length < 3) throw bad(400, 'A broadcast needs a title and a message.');
    if (!['info', 'success', 'warning'].includes(tone)) throw bad(400, 'tone: info, success or warning.');
    const where = audience === 'subscribers' ? `WHERE status = 'active' AND EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = users.id AND e.expires_at > $5)`
      : audience === 'active' ? `WHERE status = 'active' AND EXISTS (SELECT 1 FROM learning_activities a WHERE a.user_id = users.id AND a.created_at > $5::timestamptz)` : `WHERE status = 'active' AND $5::text IS NOT NULL`;
    if (!['all', 'active', 'subscribers'].includes(audience)) throw bad(400, 'audience: all, active or subscribers.');
    const param = audience === 'subscribers' ? Date.now() : audience === 'active' ? new Date(Date.now() - 14 * 86400000).toISOString() : 'x';
    const r = await db.query(`INSERT INTO learner_messages (id, user_id, source, title, body, tone) SELECT md5(random()::text || id || $1), id, 'broadcast', $2, $3, $4 FROM users ${where} ORDER BY created_at DESC LIMIT 50000 RETURNING 1`, [String(Date.now()), t, b, tone, param]);
    return {sent: r.rowCount ?? r.rows.length};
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
    const stats = {xp: num(r.xp), streak: streakFrom(days), sessions: num(r.sessions), situationsDone: num(r.situations), situationStars3: num(r.stars3), pronunciationAttempts: num(r.pron), pronunciationBest: num(r.pron_best), reviewsDone: reviews, challengesDone: num(r.challenges), todayXp: num(r.today_xp), weekXp: num(r.week_xp)};
    const g = ctl.engines.gamification;
    return {stats, level: levelFromXp(stats.xp, g), ring: dailyRing(stats.todayXp, g), achievements: achievements(stats, g)};
  }
  let boardCache = {at: 0, key: '', rows: null};
  async function leaderboard(q, ctl, meId = null) {
    const g = ctl.engines.gamification;
    if (!g.enabled || !g.leaderboard) return {enabled: false, rows: []};
    // The league rows are cached for 60 s (one aggregate per minute, not per request); "me" is marked per caller.
    const key = String(g.leagueSize);
    if (!boardCache.rows || boardCache.key !== key || Date.now() - boardCache.at > 60000) boardCache = {at: Date.now(), key, rows: (await q.query(`SELECT u.id, u.name, COALESCE(sum(a.xp), 0) AS week_xp FROM users u JOIN learning_activities a ON a.user_id = u.id
      WHERE u.status = 'active' AND a.created_at > $1::timestamptz GROUP BY u.id, u.name ORDER BY week_xp DESC LIMIT $2`, [new Date(Date.now() - 7 * 86400000).toISOString(), g.leagueSize])).rows};
    const rows = boardCache.rows;
    // Names are free text: drop markup and control characters before showing them to other learners.
    const short = n => { const p = String(n || '').replace(/[<>\u0000-\u001f\u007f]/g, '').trim().split(/\s+/); return (p[0] || 'Learner').slice(0, 16) + (p[1] ? ' ' + p[1][0].toUpperCase() + '.' : ''); };
    return {enabled: true, rows: leagueTable(rows.map(r => ({id: r.id === meId ? 'me' : 'l' + String(r.id).slice(0, 6), name: short(r.name), weekXp: num(r.week_xp), me: r.id === meId})), g)};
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

  return {control, controlCached, invalidate, saveControl, history, rollback, customSituations, allSituations, situationById, saveSituation, deleteSituation, platformConfig,
    rules, saveRules, learnerFacts, runAutomation, runs, startScheduler, messages, markRead, broadcast, learnerStats, leaderboard, insights};
}
