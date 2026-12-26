// Step 0.6: separate consent before a learner's text goes to the AI provider abroad, and before the browser's own speech
// service hears the microphone. Without it the guided practice stays fully open. A new version of the text asks again.
//   AGE_ASK=on   sign-up asks the age range; until a lawyer answers, "under 18" means no live AI and no marketing.
//   AI_CONSENT=off skips the check in tests only; production ignores it.
export const CONSENT_VERSION = '2026-12-24';
export const KINDS = {ai: ['yes', 'no'], speech: ['yes', 'no'], age: ['adult', 'under18']};
export const askAgeOn = (env = process.env) => env.AGE_ASK === 'on';
const skipped = (env = process.env) => env.AI_CONSENT === 'off' && env.NODE_ENV !== 'production';

export async function record(q, userId, kind, choice) {
  await q.query('INSERT INTO consents (user_id, kind, version, choice) VALUES ($1,$2,$3,$4)', [userId, kind, CONSENT_VERSION, choice]);
}
export async function history(q, userId) {
  return (await q.query('SELECT kind, version, choice, created_at FROM consents WHERE user_id = $1 ORDER BY id DESC LIMIT 200', [userId])).rows.map(r => ({kind: r.kind, version: r.version, choice: r.choice, at: new Date(r.created_at).toISOString()}));
}
// {ai, speech: true/false/null (not asked, or an older text), age: 'adult'/'under18'/null}
export async function current(q, userId) {
  const rows = (await q.query('SELECT DISTINCT ON (kind) kind, version, choice FROM consents WHERE user_id = $1 ORDER BY kind, id DESC', [userId])).rows;
  const of = k => rows.find(r => r.kind === k), yes = k => { const r = of(k); return r && r.version === CONSENT_VERSION ? r.choice === 'yes' : null; };
  return {version: CONSENT_VERSION, ai: yes('ai'), speech: yes('speech'), age: of('age')?.choice || null};
}
export const isUnder18 = async (q, userId) => (await current(q, userId)).age === 'under18';

// May this learner's text go to the provider? null = yes, else 'consent' or 'age'. A visitor without an account (an open
// deployment) sends the version they agreed to with the request.
export async function aiBlocked(q, user, body, env = process.env) {
  if (skipped(env)) return null;
  if (!user?.id) return body?.consent === CONSENT_VERSION ? null : 'consent';
  const c = await current(q, user.id);
  return c.age === 'under18' ? 'age' : c.ai === true ? null : 'consent';
}
export const BLOCKED = {
  consent: {error: 'The live coach needs your consent first.', errorAr: 'المدرب المباشر يحتاج إلى موافقتك أولًا. التدريب الموجّه متاح بالكامل.'},
  age: {error: 'The live coach is not open for learners under 18 yet. Guided practice is fully open.', errorAr: 'المدرب المباشر غير متاح لمن هم أقل من ١٨ سنة حاليًا. التدريب الموجّه متاح بالكامل.'},
};

export function registerConsentRoutes(router, {requireUser, getDb, repo, limiter}) {
  router.get('/customer/consents', requireUser, async (req, res, next) => {
    try { res.set('Cache-Control', 'no-store').json(await current(await getDb(), req.customer.id)); } catch (e) { next(e); }
  });
  router.put('/customer/consents', requireUser, async (req, res, next) => {
    try {
      const {kind, choice} = req.body || {};
      if (!['ai', 'speech'].includes(kind) || !KINDS[kind].includes(choice)) return res.status(400).json({error: 'Choose yes or no.', errorAr: 'اختر موافق أو غير موافق.'});
      const rl = await limiter.consume(`consent:${req.customer.id}`, 60, 3600000);
      if (!rl.allowed) return res.status(429).json({error: 'Too many requests. Try again later.'});
      const db = await getDb();
      await record(db, req.customer.id, kind, choice);
      res.set('Cache-Control', 'no-store').json(await current(db, req.customer.id));
    } catch (e) { next(e); }
  });
}
