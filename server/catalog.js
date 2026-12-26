// Step 1.1: what a plan includes is data (table plan_catalog), and one function answers "may this learner do this?".
// PLAN_CATALOG=on uses it; off keeps the old rule (an active plan opens the course, only "plus" opens the coach).
// Prices are not here: they stay in the price book (server/prices.js).
import {log} from './observability.js';
import {planLines} from '../client/src/money.js';

export const catalogOn = (env = process.env) => env.PLAN_CATALOG === 'on';
const on = (env, name, v = 'on') => String(env[name] || '').toLowerCase() === v;
const now = () => true, later = () => false;
const F = (type, ar, en, enforcedBy, state, more = {}) => ({type, label: {ar, en}, enforcedBy, state, ...more});
// type: bool | number | list. {n} in a label is the value. enforcedBy: where the server checks it. state(env): can a
// learner use it now? A line whose state is false is sent with available: false and is not shown as a promise.
export const FEATURES = {
  'course.full': F('bool', 'الكورس كامل: كل الوحدات والدروس', 'The full course: every unit and lesson', 'server/index.js paid()', now, {partial: {ar: 'أول 3 دروس', en: 'The first 3 lessons'}}),
  'situations.library': F('bool', 'كل المواقف التفاعلية', 'Every interactive scene', 'server/stage3/router.js', now, {partial: {ar: '3 مواقف', en: '3 scenes'}}),
  'voice.studio': F('bool', 'استوديو النطق', 'Voice studio', 'server/stage3/router.js', now),
  'reader.full': F('bool', 'كل نصوص القراءة', 'Every graded text', 'client/src/freePlan.js', now, {partial: {ar: 'نصّان للقراءة', en: '2 graded texts'}}),
  'coach.monthly': F('number', 'مدرب المحادثة: {n} رسالة في الشهر', 'Conversation coach: {n} messages a month', 'server/index.js /api/coach', env => !!env.OPENAI_API_KEY, {min: 0, max: 100000}),
  'coach.daily': F('number', 'حتى {n} رسالة في اليوم', 'Up to {n} messages a day', 'server/index.js aiQuota()', env => !!env.OPENAI_API_KEY, {min: 0, max: 2000}),
  'coach.rollover_months': F('number', 'رسائلك الباقية تنتقل للشهر التالي', 'Unused messages move to the next month', 'server/credits.js', env => !!env.OPENAI_API_KEY && on(env, 'COACH_ALLOWANCE'), {min: 0, max: 1}),
  'coach.memory_facts': F('number', 'المدرب يتذكر {n} معلومة عنك', 'The coach remembers {n} facts about you', 'step 4.1', later, {min: 0, max: 500}),
  'coach.roles': F('list', 'أدوار المدرب', 'Coach roles', 'step 4.2', later),
  'situations.custom_monthly': F('number', '{n} مواقف من شغلك في الشهر', '{n} scenes from your own work a month', 'step 4.2', later, {min: 0, max: 100}),
  'packs.included': F('number', 'باقات المهن: {n}', 'Profession packs: {n}', 'step 3.7', later, {min: 0, max: 50, all: true}),
  'writing.checks_monthly': F('number', '{n} مراجعة كتابة في الشهر', '{n} writing checks a month', 'step 3.4', later, {min: 0, max: 5000}),
  'report.session': F('bool', 'تقرير بعد كل جلسة', 'A report after each session', 'server/customer.js sessions/:id/report', env => on(env, 'SESSION_REPORT', 'true')),
  'report.weekly_detailed': F('bool', 'تقرير أسبوعي مفصل', 'A detailed weekly report', 'step 5.4', later),
  'certificate.level': F('bool', 'شهادة مستوى', 'A level certificate', 'server/customer.js certificates', env => on(env, 'CERTIFICATES', 'true')),
  'subscription.pause_days': F('number', 'إيقاف مؤقت حتى {n} يوم في السنة', 'Pause for up to {n} days a year', 'step 5.4', later, {min: 0, max: 180}),
  'missions.daily': F('number', '{n} مهام يومية', '{n} daily missions', 'server/stage3/missions.js', env => on(env, 'MISSIONS'), {min: 3, max: 10}),
  'phone.practice': F('list', 'تدريب مكالمات اختبارات التوظيف', 'Phone practice for hiring tests', 'step 5.2', later),
  'early_access': F('bool', 'تجربة المميزات الجديدة قبل غيرك', 'New features before everyone else', 'server/catalog.js can()', later),
  'languages.included': F('number', 'لغة تانية ضمن باقتك أول ما تفتح', 'Second language included when it opens', 'server/languages.js', later, {min: 1, max: 10}),
};
const P = (id, ar, en, features, more = {}) => ({id, name: {ar, en}, badge: {ar: '', en: ''}, text: {ar: '', en: ''}, hidden: false, features, lines: [], ...more});
export const DEFAULT_CATALOG = {plans: [
  P('free', 'مجاني', 'Free', {'course.full': false, 'situations.library': false, 'voice.studio': true, 'reader.full': false, 'coach.monthly': 60, 'coach.daily': 5, 'coach.rollover_months': 0, 'coach.memory_facts': 0, 'coach.roles': ['free_talk'], 'situations.custom_monthly': 0, 'packs.included': 0, 'writing.checks_monthly': 5, 'report.session': false, 'report.weekly_detailed': false, 'certificate.level': false, 'subscription.pause_days': 0, 'missions.daily': 3, 'phone.practice': ['part1'], early_access: false, 'languages.included': 1},
    {text: {ar: 'ابدأ وجرّب من غير دفع.', en: 'Start and try, without paying.'}}),
  P('essential', 'برو', 'Pro', {'course.full': true, 'situations.library': true, 'voice.studio': true, 'reader.full': true, 'coach.monthly': 3000, 'coach.daily': 200, 'coach.rollover_months': 0, 'coach.memory_facts': 20, 'coach.roles': ['free_talk', 'all_but_my_work'], 'situations.custom_monthly': 0, 'packs.included': 1, 'writing.checks_monthly': 100, 'report.session': true, 'report.weekly_detailed': false, 'certificate.level': true, 'subscription.pause_days': 30, 'missions.daily': 3, 'phone.practice': ['part1', 'all'], early_access: false, 'languages.included': 1},
    {badge: {ar: 'الأنسب لمعظم المتعلمين', en: 'Right for most learners'}, text: {ar: 'كل اللي تحتاجه عشان تتكلم بثقة.', en: 'Everything you need to speak with confidence.'}}),
  P('plus', 'ماكس', 'Max', {'course.full': true, 'situations.library': true, 'voice.studio': true, 'reader.full': true, 'coach.monthly': 7500, 'coach.daily': 500, 'coach.rollover_months': 1, 'coach.memory_facts': 100, 'coach.roles': ['free_talk', 'all_but_my_work', 'my_work'], 'situations.custom_monthly': 10, 'packs.included': 'all', 'writing.checks_monthly': 300, 'report.session': true, 'report.weekly_detailed': true, 'certificate.level': true, 'subscription.pause_days': 60, 'missions.daily': 3, 'phone.practice': ['part1', 'all'], early_access: true, 'languages.included': 2},
    {text: {ar: 'لشغلك وهدفك: مساحة أكبر مع المدرب.', en: 'For your work and goals: more room with the coach.'}}),
]};
export const PLAN_ID = /^[a-z][a-z0-9-]{1,30}$/;
export const BUILTIN_PLANS = ['essential', 'plus'];

// more: is a at least as much as b?
const atLeast = (a, b) => Array.isArray(a) || Array.isArray(b) ? (b || []).every(x => (a || []).includes(x)) : a === 'all' ? true : b === 'all' ? false : Number(a) >= Number(b);
export const better = (a, b) => a === undefined ? b : b === undefined ? a : Array.isArray(a) ? [...new Set([...a, ...(b || [])])] : atLeast(a, b) ? a : b;

// -> [] when the document is fine, else messages for the owner.
export function validateCatalog(doc) {
  const errors = [], text = (v, max) => typeof v === 'string' && v.length <= max, both = (v, max) => v && text(v.ar, max) && text(v.en, max);
  if (!doc || !Array.isArray(doc.plans) || !doc.plans.length || doc.plans.length > 8) return ['The catalog needs 1 to 8 plans.'];
  const ids = doc.plans.map(p => p?.id);
  if (new Set(ids).size !== ids.length) errors.push('Two plans have the same id.');
  for (const id of ['free', ...BUILTIN_PLANS]) if (!ids.includes(id)) errors.push(`The plan "${id}" cannot be removed; hide it instead.`);
  for (const p of doc.plans) {
    const n = p?.id;
    if (!PLAN_ID.test(n || '')) { errors.push('A plan id is 2 to 31 lower-case letters, digits or dashes.'); continue; }
    if (!both(p.name, 40) || !p.name.ar.trim() || !p.name.en.trim()) errors.push(`${n}: the name is needed in Arabic and English (up to 40 characters).`);
    if (!both(p.badge, 40) || !both(p.text, 160)) errors.push(`${n}: badge (40) and text (160) are short texts in both languages.`);
    if (typeof p.hidden !== 'boolean') errors.push(`${n}: hidden is yes or no.`);
    if (!Array.isArray(p.lines) || p.lines.length > 6 || !p.lines.every(l => both(l, 100) && l.ar.trim() && l.en.trim() && l.textOnly === true)) errors.push(`${n}: up to 6 text-only lines, in both languages, each confirmed.`);
    for (const k of Object.keys(p.features || {})) if (!Object.hasOwn(FEATURES, k)) errors.push(`${n}: unknown feature "${k}".`);
    for (const [k, f] of Object.entries(FEATURES)) {
      const v = p.features?.[k];
      if (f.type === 'bool' ? typeof v !== 'boolean' : f.type === 'list' ? !(Array.isArray(v) && v.length <= 20 && v.every(x => /^[a-z0-9_]{1,30}$/.test(x))) : !((f.all && v === 'all') || (Number.isInteger(v) && v >= f.min && v <= f.max))) errors.push(`${n}: ${f.label.en.replace('{n}', '…')} (${k}) has a value outside its limits.`);
    }
  }
  const pro = doc.plans.find(p => p?.id === 'essential'), max = doc.plans.find(p => p?.id === 'plus');
  if (pro && max && !errors.length) for (const k of Object.keys(FEATURES)) if (!atLeast(max.features[k], pro.features[k])) errors.push(`Max gives less than Pro for "${FEATURES[k].label.en.replace('{n}', '…')}" (${k}).`);
  return errors;
}

// ---- the catalog in force, kept in memory (the versions are few and never change) ----
let versions = [], loadedAt = 0, loading = null;
export const RELOAD_MS = 10000; // other instances follow a change within this time
const rowOf = r => ({version: Number(r.version), doc: typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc, effectiveFrom: new Date(r.effective_from).toISOString(), createdBy: r.created_by, reason: r.reason, createdAt: new Date(r.created_at).toISOString()});
export async function loadCatalog(q) { versions = (await q.query('SELECT * FROM plan_catalog ORDER BY version')).rows.map(rowOf); loadedAt = Date.now(); return versions; }
export function resetCatalog(list = []) { versions = list; loadedAt = Date.now(); } // tests
export async function freshCatalog(getDb) {
  if (Date.now() - loadedAt < RELOAD_MS) return;
  loading ||= getDb().then(loadCatalog).catch(e => log('warn', 'plan catalog not read; the last one stays in use', {error: e.message})).finally(() => { loading = null; });
  await loading;
}
export const catalogVersions = () => versions;
export function currentVersion(at = Date.now()) {
  return versions.filter(v => Date.parse(v.effectiveFrom) <= at).sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom) || b.version - a.version)[0] || {version: 0, doc: DEFAULT_CATALOG};
}
const docOf = v => v === 0 ? DEFAULT_CATALOG : versions.find(x => x.version === v)?.doc;
export const planIds = () => catalogOn() ? currentVersion().doc.plans.map(p => p.id).filter(id => id !== 'free') : BUILTIN_PLANS;
export async function saveCatalog(q, {doc, effectiveFrom, by, reason}) {
  const errors = validateCatalog(doc);
  if (errors.length) throw Object.assign(Error(errors.join(' ')), {status: 400});
  return rowOf((await q.query('INSERT INTO plan_catalog (doc, effective_from, created_by, reason) VALUES ($1::jsonb, $2, $3, $4) RETURNING *', [JSON.stringify(doc), effectiveFrom, by, reason])).rows[0]);
}

// ---- the one access check ----
export function planOf(user, language = 'English', at = Date.now()) {
  const e = user?.entitlements?.[language];
  return e && e.expiresAt > at ? e.plan : process.env.FREE_TIER === 'on' && user ? 'free' : null;
}
// The value of a feature for this learner: today's catalog, or a version they paid under when that one gives more (the
// fairness rule: a paid period never shrinks, and an improvement reaches everyone at once). null = no plan at all.
export function limitOf(user, key, at = Date.now()) {
  const plan = planOf(user, 'English', at), valueIn = doc => doc?.plans.find(p => p.id === plan)?.features[key];
  if (!plan || !Object.hasOwn(FEATURES, key)) return null;
  let v = valueIn(currentVersion(at).doc);
  for (const b of plan === 'free' ? [] : user.entitlements.English.catalogVersions || []) if (b.until > at) v = better(v, valueIn(docOf(b.v)));
  return v ?? null;
}
export function can(user, key, at = Date.now()) {
  if (!catalogOn()) { const e = user?.entitlements?.English; return !!e && e.expiresAt > at && (!key.startsWith('coach.') || e.plan === 'plus'); }
  const v = limitOf(user, key, at);
  return v === true || v === 'all' || Number(v) > 0 || (Array.isArray(v) && v.length > 0);
}
// For the versions a new period is bought under: earlier paid periods that still run stay in the list.
export const boughtUnder = (prior, version, until, at = Date.now()) => [...(prior?.expiresAt > at ? prior.catalogVersions || [] : []).filter(b => b.until > at), ...(version == null ? [] : [{v: version, until}])];

export const featureList = (env = process.env) => Object.entries(FEATURES).map(([key, f]) => ({key, type: f.type, label: f.label, partial: f.partial || null, min: f.min ?? null, max: f.max ?? null, all: !!f.all, available: f.state(env) === true}));
export const publicPlans = (doc = currentVersion().doc, env = process.env) => doc.plans.filter(p => !p.hidden).map(p => ({id: p.id, name: p.name, badge: p.badge, text: p.text, features: planLines(p, featureList(env))}));
