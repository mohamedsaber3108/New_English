// Stage 3 Control Center admin routes, registered inside the admin router (server/admin.js) so they share its
// sessions, RBAC, step-up and the audit chain. Every change needs a written reason and is audited.
//   GET    /admin/control                      engine catalog, current values, version history, runner status
//   PUT    /admin/control/engines              {engines: {id: {param: value}}, reason}          engines.write
//   POST   /admin/control/rollback             {version, reason}                                engines.write
//   GET    /admin/control/automation           rules, field/action schema, recent runs
//   PUT    /admin/control/automation/rules     {rules: [...], reason}                           engines.write
//   POST   /admin/control/automation/run       {dryRun, reason}                                 engines.write
//   GET    /admin/control/situations           built-in and custom situations (full graphs)
//   PUT    /admin/control/situations/:id       {situation, reason}                              content.write
//   DELETE /admin/control/situations/:id       {reason}                                         content.write
//   POST   /admin/control/broadcast            {title, body, tone, audience, reason}            engines.write + step-up
//   GET    /admin/control/insights             engine usage over 14 days
import {catalogView} from './control.js';
import {listAll as listLessons, saveLesson, setStatus as setLessonStatus, removeLesson as deleteLesson, unitList as courseUnits} from '../coursecms.js';
import {lessonStats} from './dropoff.js';
import {FIELDS, OPS, ACTIONS, PRESET_RULES} from './automation.js';
import {BUILTIN_SITUATIONS} from './situations.js';
import {missionStats} from './missions.js';
import {chat as aiChat, aiConfigured} from '../ai.js';
import {cleanBrief, draftMessages, parseDraft, freeId} from './aidraft.js';
import {TESTABLE} from './experiments.js';
import {ACHIEVEMENT_CATALOG} from './gamify.js';
import {cleanAudience, describeAudience} from './audience.js';
import {createHash} from 'node:crypto';
import {createSpendStop} from '../aispend.js';
import {golive, goliveView, selfTest} from '../golive.js';

export const CONTROL_ROUTES = {
  'GET /admin/control': 'dashboard.read',
  'PUT /admin/control/engines': 'engines.write',
  'POST /admin/control/rollback': 'engines.write',
  'GET /admin/control/automation': 'dashboard.read',
  'PUT /admin/control/automation/rules': 'engines.write',
  'POST /admin/control/automation/run': 'engines.write',
  'GET /admin/control/content': 'dashboard.read',
  'GET /admin/control/content/:set': 'dashboard.read',
  'PUT /admin/control/content/:set/:id': 'content.write',
  'POST /admin/control/content/:set/:id/hidden': 'content.write',
  'DELETE /admin/control/content/:set/:id': 'content.write',
  'GET /admin/control/situations': 'dashboard.read',
  'PUT /admin/control/situations/:id': 'content.write',
  'DELETE /admin/control/situations/:id': 'content.write',
  'GET /admin/control/broadcast/preview': 'engines.write',
  'POST /admin/control/situations/draft': 'content.write',
  'GET /admin/control/cohorts': 'dashboard.read',
  'GET /admin/control/schedule': 'dashboard.read',
  'POST /admin/control/schedule': 'engines.write',
  'DELETE /admin/control/schedule/:id': 'engines.write',
  'GET /admin/control/funnel': 'dashboard.read',
  'GET /admin/control/funnel/:id': 'dashboard.read',
  'GET /admin/control/lessons': 'dashboard.read',
  'GET /admin/control/course-lessons': 'dashboard.read',
  'PUT /admin/control/course-lessons/:id': 'content.write',
  'POST /admin/control/course-lessons/:id/publish': 'content.write',
  'POST /admin/control/course-lessons/:id/unpublish': 'content.write',
  'DELETE /admin/control/course-lessons/:id': 'content.write',
  'GET /admin/control/challenges/calendar': 'dashboard.read',
  'POST /admin/control/situations/import': 'content.write',
  'POST /admin/control/broadcast': 'engines.write',
  'GET /admin/control/insights': 'dashboard.read',
  'GET /admin/control/golive': 'dashboard.read',
  'POST /admin/control/golive/:id/test': 'engines.write',
  'GET /admin/control/experiments': 'dashboard.read',
  'POST /admin/control/experiments': 'engines.write',
  'POST /admin/control/experiments/:id/start': 'engines.write',
  'POST /admin/control/experiments/:id/stop': 'engines.write',
  'DELETE /admin/control/experiments/:id': 'engines.write',
  'GET /admin/control/experiments/:id/results': 'dashboard.read',
  'GET /admin/users/:id/as-learner': 'users.read',
};

export function registerControlRoutes(router, {stage3, requireAdmin, stepUp, reasonOf, audit, actorOf, fail, db, can = () => false}) {
  const target = id => ({type: 'setting', id});
  // Step-up only when the request can reach many learners at once (a live run, or rules that message or give XP).
  const stepUpIf = pred => (req, res, next) => pred(req) ? stepUp(req, res, next) : next();
  const massRules = req => Array.isArray(req.body?.rules) && req.body.rules.some(r => r && r.enabled !== false && ['message', 'bonus_xp'].includes(r.action?.type));
  // Read-only admins see run counts only, never learner ids or names.
  const noSample = run => run && {...run, detail: {...run.detail, rules: (run.detail?.rules || []).map(({sample, ...r}) => r)}};
  router.get('/admin/control', requireAdmin('dashboard.read'), async (_req, res) => {
    try {
      const q = await db();
      res.json({catalog: catalogView(), achievements: ACHIEVEMENT_CATALOG, config: await stage3.control(q), history: await stage3.history(q), lastRun: noSample((await stage3.runs(q, 1))[0] || null)});
    } catch (e) { fail(res, e); }
  });
  // D23: what this learner sees, read only. Opening it is written to the audit log (who looked at whom).
  router.get('/admin/users/:id/as-learner', requireAdmin('users.read'), async (req, res) => {
    try {
      const d = await db(), view = await stage3.asLearner(d, req.params.id);
      await d.tx(q => audit(q, {event: 'admin_viewed_learner', actor: actorOf(req), target: {type: 'user', id: view.learner.id}, meta: {view: 'as_learner'}}));
      res.setHeader('Cache-Control', 'no-store');
      res.json(view);
    } catch (e) { fail(res, e); }
  });
  router.put('/admin/control/engines', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      // The audit row is written in the same transaction as the change: both commit or neither does.
      const r = await stage3.saveControl(d, req.body?.engines, req.admin, (q, x) => audit(q, {event: 'control_engines_changed', actor: actorOf(req), target: target('control_center'), meta: {reason, version: x.config.version, changes: x.changes.slice(0, 40)}}));
      res.json({config: r.config, changes: r.changes, history: await stage3.history(d)});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/rollback', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const r = await stage3.rollback(d, req.body?.version, req.admin, (q, x) => audit(q, {event: 'control_engines_rolled_back', actor: actorOf(req), target: target('control_center'), meta: {reason, to: Number(req.body?.version), version: x.config.version}}));
      res.json({config: r.config, changes: r.changes, history: await stage3.history(d)});
    } catch (e) { fail(res, e); }
  });

  router.get('/admin/control/automation', requireAdmin('dashboard.read'), async (_req, res) => {
    try { const q = await db(); res.json({rules: await stage3.rules(q), presets: PRESET_RULES, fields: FIELDS, ops: OPS, actions: ACTIONS, runs: (await stage3.runs(q, 15)).map(noSample)}); } catch (e) { fail(res, e); }
  });
  router.put('/admin/control/automation/rules', requireAdmin('engines.write'), stepUpIf(massRules), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const rules = await stage3.saveRules(d, req.body?.rules, (q, list) => audit(q, {event: 'automation_rules_saved', actor: actorOf(req), target: target('automation_rules'), meta: {reason, rules: list.map(r => ({id: r.id, enabled: r.enabled, action: r.action.type}))}}));
      res.json({rules});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/automation/run', requireAdmin('engines.write'), stepUpIf(req => req.body?.dryRun === false), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db(), dryRun = req.body?.dryRun !== false;
      // A live run is audited before it acts, so a failed audit write stops it.
      if (!dryRun) await d.tx(q => audit(q, {event: 'automation_run_started', actor: actorOf(req), target: target('automation_rules'), meta: {reason}}));
      const r = await stage3.runAutomation(d, {trigger: 'manual', actor: req.admin?.email || req.admin?.id || null, dryRun});
      await d.tx(q => audit(q, {event: dryRun ? 'automation_dry_run' : 'automation_run', actor: actorOf(req), target: target('automation_rules'), meta: {reason, matched: r.matched, acted: r.acted}}));
      res.json(r);
    } catch (e) { fail(res, e); }
  });

  router.get('/admin/control/situations', requireAdmin('dashboard.read'), async (_req, res) => {
    try { const q = await db(), ctl = await stage3.control(q); res.json({builtin: BUILTIN_SITUATIONS, hidden: ctl.engines.situations.disabledBuiltins, custom: await stage3.customSituations(q)}); } catch (e) { fail(res, e); }
  });
  router.put('/admin/control/situations/:id', requireAdmin('content.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db(), s = req.body?.situation;
      if (!s || s.id !== req.params.id) return res.status(400).json({error: 'The situation id must match the address.'});
      const saved = await stage3.saveSituation(d, s, (q, x) => audit(q, {event: 'situation_saved', actor: actorOf(req), target: {type: 'situation', id: x.id}, meta: {reason, nodes: Object.keys(x.nodes).length, enabled: x.enabled}}));
      stage3.invalidate();
      res.json({situation: saved});
    } catch (e) { fail(res, Object.assign(e, e.errors ? {message: e.message} : {})); }
  });
  router.delete('/admin/control/situations/:id', requireAdmin('content.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      await stage3.deleteSituation(d, String(req.params.id), q => audit(q, {event: 'situation_deleted', actor: actorOf(req), target: {type: 'situation', id: String(req.params.id).slice(0, 40)}, meta: {reason}}));
      stage3.invalidate();
      res.json({ok: true});
    } catch (e) { fail(res, e); }
  });

  // Practice content (contentset.js): missions, weekly goals, seasons, the error bank. An edit is checked, audited, live in seconds.
  const itemChange = (event, fn) => async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db(), set = String(req.params.set), id = String(req.params.id);
      await fn(d, set, id, req.body || {}, q => audit(q, {event, actor: actorOf(req), target: {type: 'content', id: `${set}/${id}`.slice(0, 80)}, meta: {reason}}));
      res.json(await stage3.content.forAdmin(d, set));
    } catch (e) { fail(res, e); }
  };
  router.get('/admin/control/content', requireAdmin('dashboard.read'), (_req, res) => res.json({sets: stage3.content.list()}));
  router.get('/admin/control/content/:set', requireAdmin('dashboard.read'), async (req, res) => {
    try { const q = await db(), set = String(req.params.set); res.json({...await stage3.content.forAdmin(q, set), ...(set === 'missions' ? {stats: await missionStats(q)} : {})}); } catch (e) { fail(res, e); }
  });
  router.put('/admin/control/content/:set/:id', requireAdmin('content.write'), itemChange('content_saved', (d, set, id, b, log) => {
    if (b.item?.id !== id) throw Object.assign(Error('The item id must match the address.'), {status: 400});
    return stage3.content.save(d, set, b.item, {hidden: b.hidden === true}, log);
  }));
  router.post('/admin/control/content/:set/:id/hidden', requireAdmin('content.write'), itemChange('content_hidden', (d, set, id, b, log) => stage3.content.hide(d, set, id, b.hidden === true, log)));
  router.delete('/admin/control/content/:set/:id', requireAdmin('content.write'), itemChange('content_reset', (d, set, id, _b, log) => stage3.content.reset(d, set, id, log)));

  // Before sending: how many learners the audience reaches now. First names only for admins who may see learners.
  router.get('/admin/control/broadcast/preview', requireAdmin('engines.write'), async (req, res) => {
    try {
      // A custom audience (D3) arrives as JSON in ?custom=; the fixed ones as ?audience=all|active|subscribers.
      let audience = String(req.query.audience || 'all');
      if (req.query.custom !== undefined) { try { audience = JSON.parse(String(req.query.custom).slice(0, 2000)); } catch { throw Object.assign(Error('custom: not valid JSON.'), {status: 400}); } }
      res.setHeader('Cache-Control', 'no-store');
      res.json(await stage3.broadcastPreview(await db(), {audience, withSample: !req.admin?.legacy && can(req.admin?.role, 'users.read')}));
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/broadcast', requireAdmin('engines.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db(), b = req.body || {}, aud = cleanAudience(b.audience); // checked first: a bad audience is a 400 before anything is written
      await d.tx(q => audit(q, {event: 'learner_broadcast_started', actor: actorOf(req), target: target('learner_messages'), meta: {reason, audience: aud, audienceText: describeAudience(aud), title: String(b.title || '').slice(0, 100)}}));
      const r = await stage3.broadcast(d, {title: b.title, body: b.body, tone: b.tone || 'info', audience: aud});
      await d.tx(q => audit(q, {event: 'learner_broadcast_sent', actor: actorOf(req), target: target('learner_messages'), meta: {reason, audience: aud, sent: r.sent, title: String(b.title || '').slice(0, 100)}}));
      res.json(r);
    } catch (e) { fail(res, e); }
  });
  // Upgrade 10: anonymous scene funnel (no learner ids): starts, finishes, and how far learners get.
  router.get('/admin/control/funnel', requireAdmin('dashboard.read'), async (req, res) => {
    try { res.json({scenes: await stage3.funnelSummary(await db(), {days: req.query.days})}); } catch (e) { fail(res, e); }
  });
  router.get('/admin/control/funnel/:id', requireAdmin('dashboard.read'), async (req, res) => {
    try { res.json(await stage3.funnel(await db(), String(req.params.id).slice(0, 40), {days: req.query.days})); } catch (e) { fail(res, e); }
  });
  // STATUS 4.9: lessons added or edited here are stored in the database (server/coursecms.js). New ones are drafts.
  router.get('/admin/control/course-lessons', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json({units: courseUnits(), lessons: await listLessons(await db())}); } catch (e) { fail(res, e); }
  });
  router.put('/admin/control/course-lessons/:id', requireAdmin('content.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), l = req.body?.lesson;
      if (!l || l.id !== req.params.id) return res.status(400).json({error: 'The lesson id must match the address.'});
      const saved = await saveLesson(await db(), l, {by: actorOf(req)?.id || null}, (q, x, action) => audit(q, {event: 'course_lesson_saved', actor: actorOf(req), target: {type: 'lesson', id: x.id}, meta: {reason, action, words: x.words.length, status: x.status}}));
      res.json({lesson: saved});
    } catch (e) { fail(res, e); }
  });
  for (const [path, status, event] of [['publish', 'published', 'course_lesson_published'], ['unpublish', 'draft', 'course_lesson_unpublished']]) {
    router.post(`/admin/control/course-lessons/:id/${path}`, requireAdmin('content.write'), async (req, res) => {
      try {
        const reason = reasonOf(req), id = String(req.params.id).slice(0, 40);
        res.json({lesson: await setLessonStatus(await db(), id, status, {by: actorOf(req)?.id || null}, (q, x) => audit(q, {event, actor: actorOf(req), target: {type: 'lesson', id: x.id}, meta: {reason}}))});
      } catch (e) { fail(res, e); }
    });
  }
  router.delete('/admin/control/course-lessons/:id', requireAdmin('content.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), id = String(req.params.id).slice(0, 40);
      await deleteLesson(await db(), id, (q, x) => audit(q, {event: 'course_lesson_deleted', actor: actorOf(req), target: {type: 'lesson', id: x.id}, meta: {reason}}));
      res.json({ok: true});
    } catch (e) { fail(res, e); }
  });
  // K5: per-lesson finished / reached / drop-off counts (no learner is named).
  router.get('/admin/control/lessons', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.setHeader('Cache-Control', 'no-store'); res.json(await lessonStats(await db())); } catch (e) { fail(res, e); }
  });
  // Upgrade 17: the challenge each learner gets on each of the next days (same rule as the learner side).
  router.get('/admin/control/challenges/calendar', requireAdmin('dashboard.read'), async (req, res) => {
    try { res.json({days: await stage3.challengeCalendar(await db(), {days: req.query.days})}); } catch (e) { fail(res, e); }
  });
  // Upgrade 9: import scenes from a file (all checked first; one audit row lists them).
  router.post('/admin/control/situations/import', requireAdmin('content.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const saved = await stage3.importSituations(d, req.body?.situations, (q, list) => audit(q, {event: 'situations_imported', actor: actorOf(req), target: {type: 'situation', id: 'import'}, meta: {reason, ids: list.map(s => s.id).slice(0, 20)}}));
      stage3.invalidate();
      res.json({imported: saved.map(s => s.id)});
    } catch (e) { fail(res, e); }
  });
  // Upgrade 1: schedule a settings change for a future time (for example a weekend XP boost and its end).
  router.get('/admin/control/schedule', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.json({items: await stage3.scheduled(await db())}); } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/schedule', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const item = await stage3.scheduleChange(d, {engines: req.body?.engines, at: req.body?.at, by: req.admin?.email || req.admin?.id || null, reason, actor: actorOf(req)});
      res.json({item, items: await stage3.scheduled(d)});
    } catch (e) { fail(res, e); }
  });
  router.delete('/admin/control/schedule/:id', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      await stage3.cancelScheduled(d, String(req.params.id).slice(0, 64), {reason, actor: actorOf(req)});
      res.json({items: await stage3.scheduled(d)});
    } catch (e) { fail(res, e); }
  });
  // Upgrade 30: weekly signup cohorts and how many practised in each of their first four weeks.
  router.get('/admin/control/cohorts', requireAdmin('dashboard.read'), async (req, res) => {
    try { res.json({cohorts: await stage3.cohorts(await db(), {weeks: req.query.weeks})}); } catch (e) { fail(res, e); }
  });
  // Feature 5: the AI drafts a scene from a one-line brief. It is returned as a hidden draft for the editor; nothing
  // is saved or shown to learners until an admin reviews it and saves it. Needs OPENAI_API_KEY.
  router.post('/admin/control/situations/draft', requireAdmin('content.write'), async (req, res) => {
    try {
      const brief = cleanBrief(req.body || {});
      if (!aiConfigured()) return res.status(503).json({error: 'AI drafting needs an AI key on the server (OPENAI_API_KEY). Write the scene by hand, or ask the owner to add the key.', needs: 'OPENAI_API_KEY'});
      const reason = reasonOf(req), d = await db();
      // The audit target is the brief itself (hashed), never an id chosen by the model. The attempt is written BEFORE
      // the AI call, so a call that spends tokens and then fails still leaves a trace.
      const target = {type: 'situation_brief', id: createHash('sha256').update(`${brief.level}|${brief.topic}`).digest('hex').slice(0, 16)};
      await d.tx(q => audit(q, {event: 'situation_ai_draft_requested', actor: actorOf(req), target, meta: {reason, topic: brief.topic, level: brief.level}}));
      let out;
      try { out = await aiChat({messages: draftMessages(brief), temperature: 0.4, feature: 'scene_draft', userId: null, maxTokens: 1500}); }
      catch { return res.status(503).json({error: 'The AI could not draft a scene right now. Try again later.'}); }
      const parsed = parseDraft(out?.text, brief), situation = parsed.situation, errors = [...parsed.errors];
      if (situation) {
        const taken = [...BUILTIN_SITUATIONS.map(s => s.id), ...(await stage3.customSituations(d)).map(s => s.id)];
        const id = freeId(situation.id, taken);
        if (id !== situation.id) { situation.id = id; errors.push(`A scene with that id already exists, so this draft was named "${id}". Rename it before saving if you like.`); }
      }
      await d.tx(q => audit(q, {event: 'situation_ai_drafted', actor: actorOf(req), target, meta: {reason, topic: brief.topic, level: brief.level, draftId: situation?.id || null, valid: !parsed.errors.length}}));
      res.json({situation, errors});
    } catch (e) { fail(res, e); }
  });
  // Feature C19: A/B tests on engine settings. Starting one changes one setting for a share of learners; it is audited
  // like any other settings change and never changes the Control Center value itself.
  router.get('/admin/control/experiments', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.json({items: await stage3.experiments.list(await db()), testable: TESTABLE}); } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/experiments', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const item = await stage3.experiments.create(d, {input: req.body, by: req.admin?.email || req.admin?.id || null, reason, actor: actorOf(req)});
      res.json({item, items: await stage3.experiments.list(d)});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/experiments/:id/start', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const item = await stage3.experiments.start(d, String(req.params.id).slice(0, 64), {reason, actor: actorOf(req)});
      res.json({item, items: await stage3.experiments.list(d)});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/experiments/:id/stop', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      const item = await stage3.experiments.stop(d, String(req.params.id).slice(0, 64), {reason, actor: actorOf(req)});
      res.json({item, items: await stage3.experiments.list(d)});
    } catch (e) { fail(res, e); }
  });
  router.delete('/admin/control/experiments/:id', requireAdmin('engines.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db();
      await stage3.experiments.remove(d, String(req.params.id).slice(0, 64), {reason, actor: actorOf(req)});
      res.json({items: await stage3.experiments.list(d)});
    } catch (e) { fail(res, e); }
  });
  router.get('/admin/control/experiments/:id/results', requireAdmin('dashboard.read'), async (req, res) => {
    try { res.json(await stage3.experiments.results(await db(), String(req.params.id).slice(0, 64))); } catch (e) { fail(res, e); }
  });
  // K6: the Go-live panel. Yes/no answers only; the switches themselves are changed on the server (scripts/enable.sh).
  router.get('/admin/control/golive', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.set('Cache-Control', 'no-store').json({items: goliveView(), ai: {...await createSpendStop({db}).state(), model: process.env.OPENAI_MODEL || 'gpt-4o-mini'}}); } catch (e) { fail(res, e); }
  });
  router.post('/admin/control/golive/:id/test', requireAdmin('engines.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), d = await db(), item = golive(req.params.id);
      if (!item?.test) throw Object.assign(new Error('This item has no self-test.'), {status: 404});
      const result = await selfTest(item, {db: d, to: req.admin?.email});
      await d.tx(q => audit(q, {event: 'golive_self_test', actor: actorOf(req), target: target('golive:' + item.id), meta: {reason, ok: result.ok}}));
      res.json(result);
    } catch (e) { fail(res, e); }
  });
  router.get('/admin/control/insights', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.json(await stage3.insights(await db())); } catch (e) { fail(res, e); }
  });
}
