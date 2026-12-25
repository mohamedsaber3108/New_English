// Learner accounts, sessions, learning-profile sync, orders/entitlements and the Paymob webhook.
// Data lives in relational tables (server/db): PostgreSQL when DATABASE_URL is set, embedded PGlite otherwise.
import express from 'express';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes, randomUUID, createHash, createHmac, timingSafeEqual} from 'node:crypto';
import {createRateLimiter, ipBucket} from './ratelimit.js';
import {wrapAsync} from './asyncRoutes.js';
import {passwordHash, checkPassword, dummyCheck} from './passwords.js';
import {createDb, pgliteDirFromEnv, isUniqueViolation} from './db/index.js';
import {autoImport} from './db/legacy-import.js';
import * as repo from './db/repo.js';
import {log} from './observability.js';
import {arCount} from './aiusage.js';
import {createLearning, learnerCard} from './learning.js';
import {fitStatus, MIN_FIT_REVIEWS} from './fsrs-fit.js';
import {createSocial, shortName} from './social.js';
import {createTeacher} from './teacher.js';
import {learnerModel} from './learnermodel.js';
import {registerConsentRoutes, askAgeOn, record as recordConsent, history as consentHistory, KINDS as CONSENT_KINDS} from './consents.js';
import {nextBestActivity, weeklyPlan, nextActivityPlanEnabled, because} from './nextactivity.js';
import {buildSessionReport, sessionReportEnabled, shortReport} from './sessionreport.js';
import {topMissed, comesBack} from './practicefacts.js';
import {errorBankOn, ALL_ITEMS} from './errorbank.js';
import {exportRows as pointsExport} from './points.js';
import {currentPrices, multiCurrencyOn, TERMS, PRODUCTS} from './prices.js';
import {catalogOn, freshCatalog, can, planIds, publicPlans, currentVersion} from './catalog.js';
import {loadQuoting, publicPrices, quote, cleanCountry, exponent} from './fx.js';
import {fulfil, takeBack} from './fulfil.js';
import {exportScenes} from './stage3/sceneplus.js';
import {exportSeasons} from './stage3/seasons.js';
import {exportMissions} from './stage3/missions.js';
import {allowance, allowanceOn, topupOn, exportCredits} from './credits.js';
import {mpgsConfig, mpgsEnabled, createMpgsClient, mpgsOrderState, validRef} from './mpgs.js';
import {rewardOnPayment as rewardReferrer} from './referrals.js';
import {certificatesEnabled, issue as issueCertificate, listFor as listCertificates, learnerView, ownCertificate, cleanNumber as cleanCertificateNumber, printPage as certificatePrintPage, PRINT_SCRIPT, verifyUrl as certificateVerifyUrl} from './certificates.js';

const learning = createLearning(repo);
const social = createSocial(repo);
const teacher = createTeacher(repo);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const legacyFile = process.env.CUSTOMER_DB_FILE || join(root, 'data', 'customers.json');
const maxAge = 30 * 24 * 60 * 60 * 1000;

// Database: opened once per process, migrations applied, legacy document imported on first start.
let dbPromise = null, backendName = process.env.DATABASE_URL ? 'postgres' : 'pglite';
function getDb() {
  dbPromise ??= (async () => {
    const db = await createDb({dataDir: pgliteDirFromEnv(root)});
    backendName = db.backend;
    // A restricted (insert-only audit) role cannot DELETE audit rows, so the in-app cap would fail on every append.
    if (process.env.DB_SKIP_MIGRATIONS === '1' && Number(process.env.AUDIT_MAX_ENTRIES || 0) > 0) log('warn', 'AUDIT_MAX_ENTRIES is set while DB_SKIP_MIGRATIONS=1 (restricted database role): the app cannot delete audit rows. Unset AUDIT_MAX_ENTRIES for the app and run `npm run audit:retention` with the retention role instead.');
    const r = await autoImport(db, {jsonFile: legacyFile});
    if (r.imported) log('info', 'legacy data imported', {source: r.source, counts: r.counts});
    return db;
  })().catch(e => { dbPromise = null; throw e; }); // a failed start (e.g. DB down) is retried on the next request
  return dbPromise;
}

const clean = (value, max = 120) => String(value ?? '').trim().slice(0, max);
const hash = value => createHash('sha256').update(value).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const publicUser = u => ({id: u.id, name: u.name, email: u.email, phone: u.phone, createdAt: u.createdAt, emailVerified: !!u.emailVerified, preferences: u.preferences || {product: true, learning: true, marketing: false}, entitlements: u.entitlements || {}});
const cookie = (token, secure) => `usam_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge / 1000}${secure ? '; Secure' : ''}`;
const clearCookie = 'usam_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
const sessionToken = req => { const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('usam_session='))?.slice(13); return raw && /^[a-f0-9]{64}$/.test(raw) ? raw : null; };

// Resolves the learner session from the request cookie: one indexed session lookup + one user lookup.
async function sessionFromRequest(req, q) {
  const raw = sessionToken(req);
  if (!raw) return null;
  q ??= await getDb();
  const session = await repo.sessions.findValid(q, hash(raw));
  if (!session) return null;
  const user = await repo.users.byId(q, session.userId);
  if (catalogOn()) await freshCatalog(async () => q);
  return user && user.status !== 'suspended' ? {user, session} : null;
}
async function requireUser(req, res, next) {
  try {
    const data = await sessionFromRequest(req);
    if (!data) return res.status(401).json({error: 'سجّل دخولك أولًا.'});
    req.customer = data.user; req.customerSession = data.session;
    next();
  } catch { res.status(503).json({error: 'الخدمة غير متاحة حاليًا.'}); }
}
// Is a paid (or trial, or granted) period running? What it opens is decided by can() in server/catalog.js.
function active(user, language = 'English', plan = 'essential') { const e = user?.entitlements?.[language]; return !!e && e.expiresAt > Date.now() && (plan !== 'plus' || e.plan === 'plus'); }

// Brute-force protection for auth endpoints (shared across instances when REDIS_URL is set):
//   10 attempts / 15 min per IP, and 20 attempts / 15 min per target email (blocks distributed guessing).
const authLimiter = createRateLimiter();
// FEA-10: session report rate limit, its own key prefix; SESSION_REPORT_RATE_LIMIT counts only as a positive whole number.
const REPORT_RATE = {prefix: 'session-report', limit: 60, windowMs: 10 * 60 * 1000};
const reportLimit = () => /^\s*[1-9]\d*\s*$/.test(String(process.env.SESSION_REPORT_RATE_LIMIT ?? '')) ? Number(process.env.SESSION_REPORT_RATE_LIMIT) : REPORT_RATE.limit;
const AUTH_WINDOW = 900000;
// Delete-account limit window: its own setting, so the sign-in window above is never changed by it.
const deleteWindowMs = () => Number(process.env.AUTH_DELETE_WINDOW_MS) > 0 ? Number(process.env.AUTH_DELETE_WINDOW_MS) : 900000;
const tooManyFor = windowMs => { const m = Math.max(1, Math.ceil(windowMs / 60000)); return {error: `محاولات كثيرة. جرّب بعد ${arCount(m, 'minute')}.`, errorEn: `Too many attempts. Try again in ${m} ${m === 1 ? 'minute' : 'minutes'}.`}; };
const TOO_MANY = {error: 'محاولات كثيرة. جرب بعد ١٥ دقيقة.', errorEn: 'Too many attempts. Try again in 15 minutes.'};
// Each class of sign-in route has its own budget (learner routes: 'auth'; administrator sign-in: 'admin-auth'), so a flood
// against learner sign-in cannot lock the administrators out. Addresses are counted by ipBucket (an IPv6 /64 is one client).
const makeThrottle = prefix => async function throttle(req, res, next) {
  const tooMany = () => res.status(429).json(TOO_MANY);
  const ipR = await authLimiter.consume(`${prefix}-ip:${ipBucket(req.ip)}`, Number(process.env.AUTH_IP_LIMIT || 10), AUTH_WINDOW);
  if (!ipR.allowed) return tooMany();
  const email = clean(req.body?.email, 120).toLowerCase();
  if (email) { const eR = await authLimiter.consume(`${prefix}-email:${hash(email)}`, Number(process.env.AUTH_EMAIL_LIMIT || 20), AUTH_WINDOW); if (!eR.allowed) return tooMany(); }
  next();
};
const throttle = makeThrottle('auth'), adminThrottle = makeThrottle('admin-auth');

async function createSession(req, res, q, userId) {
  const token = randomBytes(32).toString('hex'), now = Date.now();
  await repo.sessions.create(q, {id: randomUUID(), hash: hash(token), userId, createdAt: now, lastSeen: now, device: clean(req.get('user-agent') || 'Browser', 120), expires: now + maxAge});
  res.setHeader('Set-Cookie', cookie(token, req.secure || process.env.NODE_ENV === 'production'));
}
function validInput(b) {
  const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(), phone = clean(b.phone, 25), password = String(b.password || '');
  return {name, email, phone, password, valid: name.length >= 2 && /^\S+@\S+\.\S+$/.test(email) && (phone === '' || phone.replace(/\D/g, '').length >= 8) && password.length >= 12 && password.length <= 128};
}
function hmacTransaction(obj) {
  const vals = [obj.amount_cents, obj.created_at, obj.currency, obj.error_occured, obj.has_parent_transaction, obj.id, obj.integration_id, obj.is_3d_secure, obj.is_auth, obj.is_capture, obj.is_refunded, obj.is_standalone_payment, obj.is_voided, obj.order?.id, obj.owner, obj.pending, obj.source_data?.pan, obj.source_data?.sub_type, obj.source_data?.type, obj.success];
  return createHmac('sha512', process.env.PAYMOB_HMAC_SECRET).update(vals.map(x => String(x ?? '')).join('')).digest('hex');
}
const paymobEnabled = () => !!(process.env.PAYMOB_SECRET_KEY && process.env.PAYMOB_PUBLIC_KEY && process.env.PAYMOB_INTEGRATION_IDS && process.env.PAYMOB_HMAC_SECRET && process.env.SITE_ORIGIN?.startsWith('https://'));
// Online checkout: Mastercard Gateway (MPGS, server/mpgs.js) when PAYMENT_PROVIDER=mpgs is fully set, else Paymob.
// PAYMENT_PROVIDER=mpgs selects the bank gateway only: Paymob keys left in the file never open checkout then.
const paymentEnabled = () => process.env.PAYMENT_PROVIDER === 'mpgs' ? mpgsEnabled() : paymobEnabled();
// One verified gateway state applied to one order, inside the caller's transaction (order and user rows locked).
// Shared by every provider, so paid, failed and refunded behave the same: never pay twice, never pay a refunded order,
// a late failure never downgrades a paid order, a refund removes the entitlement this order gave.
async function applyVerified(q, reference, state, transactionId) {
  const o = await repo.orders.byRef(q, reference, {lock: true});
  const u = o?.userId && await repo.users.lockById(q, o.userId);
  if (!o || !u) return 'unmatched';
  if (state === 'refunded' || state === 'voided') {
    await repo.orders.update(q, o.reference, {status: 'refunded'});
    await takeBack(q, repo, o);
    return 'applied';
  }
  if (state === 'success') {
    if (o.status === 'paid' || o.status === 'refunded') return 'ignored';
    const now = Date.now();
    await repo.orders.update(q, o.reference, {status: 'paid', paidAt: new Date(now).toISOString(), transactionId}); // first: one order per transaction id
    await repo.orders.update(q, o.reference, {expiresAt: await fulfil(q, repo, o, u, 'payment', now)});
    await rewardReferrer(q, u.id, o); // STATUS 4.8 (REFERRALS=on): a free week for the friend who referred this buyer; never blocks the payment
    return 'applied';
  }
  if (state === 'failed') {
    if (o.status === 'paid' || o.status === 'refunded') return 'ignored';
    await repo.orders.update(q, o.reference, {status: 'failed', transactionId});
    return 'applied';
  }
  return 'ignored'; // pending: nothing to do yet
}
// Access enforcement is decoupled from payment configuration (security: fail closed).
// ACCESS_ENFORCEMENT=open -> learning content open to everyone (explicit free/preview deployments only).
// ACCESS_ENFORCEMENT=enforced|auto (default) -> a valid entitlement is required; absence of Paymob keys never opens content.
const accessMode = () => { const v = String(process.env.ACCESS_ENFORCEMENT || 'auto').toLowerCase(); return ['open', 'enforced', 'auto'].includes(v) ? v : 'auto'; };
const enforcementEnabled = () => accessMode() !== 'open';
// FREE_TIER=on: a signed-in learner without a subscription gets the free plan (client/src/freePlan.js): the first lessons,
// a few situations, reader texts and one guided scene, and their progress is saved. Everything else still needs a plan.
const freeTierOn = () => process.env.FREE_TIER === 'on';
// TRIAL=on: a signed-in learner who has never had an English plan can open the whole course once, for TRIAL_DAYS
// (default 7) days. The trial is an ordinary 'essential' entitlement with source 'trial', so every access rule,
// expiry and later payment works unchanged. One trial per account: any earlier entitlement (paid, granted or
// trial, even expired) means no new trial.
export const trialOn = () => process.env.TRIAL === 'on';
export const trialDays = () => { const d = Number(process.env.TRIAL_DAYS || 7); return Number.isInteger(d) && d >= 1 && d <= 30 ? d : 7; };
export function trialActive(user, now = Date.now()) { const e = user?.entitlements?.English; return !!e && e.source === 'trial' && e.expiresAt > now; }
export function trialState(user, now = Date.now()) {
  const e = user?.entitlements?.English;
  if (!trialOn() && !(e && e.source === 'trial')) return {available: false, active: false, used: !!e, days: trialDays(), endsAt: null};
  return {available: trialOn() && !e, active: trialActive(user, now), used: !!e && e.source === 'trial', days: trialDays(), endsAt: e && e.source === 'trial' ? new Date(e.expiresAt).toISOString() : null};
}
export const analyticsRetentionDays = () => { const d = Number(process.env.ANALYTICS_RETENTION_DAYS || 180); return Number.isFinite(d) && d >= 1 ? Math.floor(d) : 180; };
export async function purgeOldAnalytics(now = Date.now()) {
  return repo.analytics.purgeBefore(await getDb(), new Date(now - analyticsRetentionDays() * 86400000).toISOString());
}

export function customerRouter() {
  const router = wrapAsync(express.Router()); // an async handler that fails answers 500 at once instead of hanging
  // Housekeeping: drop expired learner sessions periodically instead of on every login.
  // SEC-7 retention: usage events older than ANALYTICS_RETENTION_DAYS (default 180; default taken, owner may change) are deleted.
  setInterval(async () => { try { await repo.sessions.purgeExpired(await getDb()); await purgeOldAnalytics(); } catch {} }, 15 * 60 * 1000).unref();

  // Prices come from the price book (migration 008, server/prices.js). If the book cannot be read, the catalog still
  // answers 200 with prices: null and pricesAvailable: false, so access rules and sign-in keep working; no made-up
  // price is shown. Only order creation answers 503 then.
  router.get('/customer/catalog', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let book = null;
    if (catalogOn()) await freshCatalog(getDb);
    try { book = await currentPrices(await getDb(), repo); } catch (e) { log('warn', 'price book unreadable', {error: e.message}); }
    res.json({language: 'English', currency: 'EGP', prices: book ? book.prices : null, pricesAvailable: !!book,
      priceBook: book ? book.rows.map(({plan, term, currency, amountMinor, effectiveFrom}) => ({plan, term, currency, amountMinor, effectiveFrom})) : [],
      checkoutAvailable: paymentEnabled(), paymentProvider: paymentEnabled() ? (process.env.PAYMENT_PROVIDER === 'mpgs' ? 'mpgs' : 'paymob') : null, accessEnforced: enforcementEnabled(), freeTier: freeTierOn(), trial: trialOn() ? {days: trialDays()} : null, tour: process.env.TOUR === 'on', askAge: askAgeOn(), tapTranslate: process.env.TAP_TRANSLATE === 'on', billing: 'one-time paid periods; no automatic renewal',
      ...(catalogOn() ? {plans: publicPlans(), catalogVersion: currentVersion().version} : {}), multiCurrency: multiCurrencyOn(), coachAllowance: allowanceOn(), topup: topupOn()});
  });

  // Step 1.3: the prices for one country, already worked out. The exchange rates themselves are never sent.
  router.get('/customer/prices', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try { if (catalogOn()) await freshCatalog(getDb); const d = await getDb(), out = await publicPrices(d, repo, planIds(), cleanCountry(req.query.country)); res.json({...out, items: out.items.filter(i => i.term !== 'once' || topupOn())}); }
    catch (e) { log('warn', 'prices unreadable', {error: e.message}); res.status(503).json({error: 'تعذر تحميل الأسعار الآن. لم يُنشأ أي طلب؛ جرّب لاحقًا.'}); }
  });
  // Step 1.6: how many coach messages are left, in messages.
  router.get('/customer/coach/allowance', requireUser, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!allowanceOn()) return res.status(404).json({error: 'Not found.'});
    res.json(await allowance(await getDb(), req.customer));
  });

  router.post('/customer/register', throttle, async (req, res) => {
    const v = validInput(req.body || {});
    if (!v.valid) return res.status(400).json({error: 'اكتب اسمًا وبريدًا وهاتفًا صحيحين وكلمة مرور ١٢ حرفًا على الأقل.'});
    const age = askAgeOn() ? String(req.body?.ageRange || '') : null;
    if (age !== null && !CONSENT_KINDS.age.includes(age)) return res.status(400).json({error: 'اختر فئتك العمرية.'});
    try {
      const db = await getDb();
      if (await repo.users.byEmail(db, v.email)) return res.status(409).json({error: 'البريد مسجل بالفعل. جرّب تسجيل الدخول.'});
      const user = {id: randomUUID(), name: v.name, email: v.email, phone: v.phone, password: await passwordHash(v.password), createdAt: new Date().toISOString(), emailVerified: false, preferences: {product: true, learning: true, marketing: false}, entitlements: {}, profile: null};
      await db.tx(async q => { await repo.users.create(q, user); if (age) await recordConsent(q, user.id, 'age', age); await createSession(req, res, q, user.id); });
      res.status(201).json({user: publicUser(user)});
    } catch (e) {
      if (isUniqueViolation(e)) { res.removeHeader('Set-Cookie'); return res.status(409).json({error: 'البريد مسجل بالفعل.'}); } // concurrent sign-up race
      if (e?.busy) res.setHeader('Retry-After', '2');
      res.status(503).json({error: 'تعذر إنشاء الحساب الآن.'});
    }
  });

  router.post('/customer/login', throttle, async (req, res) => {
    const email = clean(req.body?.email, 120).toLowerCase(), password = String(req.body?.password || '');
    try {
      const db = await getDb();
      const user = await repo.users.byEmail(db, email);
      if (!user) { await dummyCheck(password); return res.status(401).json({error: 'البريد أو كلمة المرور غير صحيحة.'}); }
      if (!await checkPassword(password, user.password)) return res.status(401).json({error: 'البريد أو كلمة المرور غير صحيحة.'});
      if (user.status === 'suspended') return res.status(403).json({error: 'هذا الحساب موقوف. تواصل مع الدعم.'});
      await createSession(req, res, db, user.id);
      res.json({user: publicUser(user)});
    } catch (e) { if (e?.busy) res.setHeader('Retry-After', '2'); res.status(503).json({error: 'تعذر تسجيل الدخول الآن.'}); }
  });

  router.post('/customer/logout', async (req, res) => {
    try { const raw = sessionToken(req); if (raw) await repo.sessions.removeByHash(await getDb(), hash(raw)); } catch {}
    res.setHeader('Set-Cookie', clearCookie);
    res.json({ok: true});
  });

  // The profile returned here merges the learner's own settings (name, goal, minutes, self-reported level) with
  // progress COMPUTED on the server from stored activities, review cards and assessments.
  router.get('/customer/me', requireUser, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const progress = await learning.progress(await getDb(), req.customer);
      res.json({user: publicUser(req.customer), profile: {...(req.customer.profile || {}), ...progress}});
    } catch { res.status(503).json({error: 'الخدمة غير متاحة حاليًا.'}); }
  });

  // ---------------- 7-day trial (TRIAL=on) ----------------
  router.get('/customer/trial', requireUser, (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.json(trialState(req.customer)); });
  router.post('/customer/trial/start', requireUser, (req, res) => send(res, async () => {
    if (!trialOn()) return res.status(404).json({error: 'Not found.'});
    const q = await getDb();
    const fresh = await repo.users.byId(q, req.customer.id);
    if (fresh?.entitlements?.English) return res.status(409).json({error: 'The free trial is only for accounts that never had a plan.', ...trialState(fresh)});
    const now = Date.now(), expiresAt = now + trialDays() * 86400000;
    await repo.entitlements.set(q, req.customer.id, 'English', {plan: 'essential', expiresAt, source: 'trial', grantedAt: new Date(now).toISOString()});
    log('info', 'trial started', {user: req.customer.id, days: trialDays()});
    const after = await repo.users.byId(q, req.customer.id);
    res.status(201).json({...trialState(after), user: publicUser(after)});
  }));

  // ---------------- Learning records ----------------
  // Writing learning records is part of the paid learning experience: same entitlement rule as the practice APIs.
  const requireLearningAccess = (req, res, next) => requireUser(req, res, () => (!enforcementEnabled() || can(req.customer, 'course.full')) ? next() : res.status(402).json({error: 'اشتراك الإنجليزية غير نشط. افتح صفحة حسابك لاختيار باقة.'}));
  // Saving progress, grading reviews and the review-timing fit are open to the free plan too, so free work is never lost.
  const requireLearningOrFree = (req, res, next) => requireUser(req, res, () => (freeTierOn() ? next() : requireLearningAccess(req, res, next)));
  const send = (res, fn) => fn().catch(e => res.status(e.status || 503).json({error: e.status ? e.message : 'تعذر حفظ نشاط التعلم الآن.'}));
  router.get('/customer/learning/progress', requireUser, (req, res) => send(res, async () => { res.setHeader('Cache-Control', 'no-store'); res.json({progress: await learning.progress(await getDb(), req.customer)}); }));
  router.post('/customer/learning/activities', requireLearningOrFree, (req, res) => send(res, async () => {
    const r = await learning.recordActivity(await getDb(), req.customer, req.body || {});
    res.status(r.duplicate ? 200 : 201).json(r);
  }));
  router.get('/customer/learning/history', requireUser, (req, res) => send(res, async () => {
    const db = await getDb(); await learning.ensureImported(db, req.customer);
    res.json(await repo.learning.history(db, req.customer.id, {page: req.query.page, pageSize: req.query.pageSize}));
  }));
  router.get('/customer/learning/reviews', requireUser, (req, res) => send(res, async () => {
    const db = await getDb(); await learning.ensureImported(db, req.customer);
    res.json({cards: (req.query.due === 'true' ? await repo.learning.dueCards(db, req.customer.id) : await repo.learning.cards(db, req.customer.id)).map(c => learnerCard(c))});
  }));
  router.post('/customer/learning/reviews', requireLearningOrFree, (req, res) => send(res, async () => res.json(await learning.gradeReview(await getDb(), req.customer, req.body))));
  // C9: the learner's own FSRS fit. GET says whether review timing is personalised; POST asks for a fit now (at most
  // once an hour). The fit uses only this learner's own review history.
  router.get('/customer/learning/fsrs', requireUser, (req, res) => send(res, async () => {
    const db = await getDb(), row = await repo.learning.fsrsParams(db, req.customer.id);
    const count = await repo.learning.reviewEventCount(db, req.customer.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({...fitStatus(row), reviewCount: count, minReviews: MIN_FIT_REVIEWS, fresh: false});
  }));
  router.post('/customer/learning/fsrs/fit', requireLearningOrFree, (req, res) => send(res, async () => {
    res.setHeader('Cache-Control', 'no-store');
    const rl = await authLimiter.consume(`fsrs-fit:${req.customer.id}`, 4, 3600000);
    if (!rl.allowed) { res.setHeader('Retry-After', String(Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000)))); return res.status(429).json({error: 'A fit was run recently. Try again later.'}); }
    res.json(await learning.fitReviewTiming(await getDb(), req.customer.id));
  }));
  // C14: friends by code and seven-day duels. Names are shortened; no email or phone is exposed.
  router.get('/customer/social', requireUser, (req, res) => send(res, async () => {
    res.setHeader('Cache-Control', 'no-store');
    const rl = await authLimiter.consume(`social-read:${req.customer.id}`, 60, 60000);
    if (!rl.allowed) return res.status(429).json({error: 'Too many requests. Try again in a minute.'});
    res.json(await social.status(await getDb(), req.customer.id));
  }));
  router.post('/customer/social/code', requireLearningAccess, (req, res) => send(res, async () => {
    res.setHeader('Cache-Control', 'no-store');
    const rl = await authLimiter.consume(`social-code:${req.customer.id}`, 5, 3600000);
    if (!rl.allowed) return res.status(429).json({error: 'The code was changed recently. Try again later.'});
    res.json({code: await social.rotateCode(await getDb(), req.customer.id)});
  }));
  router.post('/customer/social/friends/request', requireLearningAccess, (req, res) => send(res, async () => {
    const rl = await authLimiter.consume(`friend-request:${req.customer.id}`, 10, 3600000);
    if (!rl.allowed) return res.status(429).json({error: 'Too many requests. Try again later.'});
    res.json(await social.requestFriend(await getDb(), req.customer.id, req.body?.code));
  }));
  const socialWrite = async (req, res, fn) => {
    const rl = await authLimiter.consume(`social-write:${req.customer.id}`, 60, 3600000);
    if (!rl.allowed) return res.status(429).json({error: 'Too many changes. Try again later.'});
    const db = await getDb(); res.json(await fn(db));
  };
  router.post('/customer/social/friends/:id/accept', requireLearningAccess, (req, res) => send(res, async () => socialWrite(req, res, db => social.respond(db, req.customer.id, req.params.id, true))));
  router.post('/customer/social/friends/:id/decline', requireLearningAccess, (req, res) => send(res, async () => socialWrite(req, res, db => social.respond(db, req.customer.id, req.params.id, false))));
  router.delete('/customer/social/friends/:id', requireLearningAccess, (req, res) => send(res, async () => socialWrite(req, res, db => social.removeFriend(db, req.customer.id, req.params.id))));
  router.delete('/customer/social/requests/:id', requireLearningAccess, (req, res) => send(res, async () => socialWrite(req, res, db => social.cancelRequest(db, req.customer.id, req.params.id))));
  router.post('/customer/social/duels', requireLearningAccess, (req, res) => send(res, async () => {
    const rl = await authLimiter.consume(`duel:${req.customer.id}`, 10, 3600000);
    if (!rl.allowed) return res.status(429).json({error: 'Too many duels started. Try again later.'});
    res.json(await social.challenge(await getDb(), req.customer.id, req.body?.friendId));
  }));
  // C15: teacher mode (TEACHER_MODE=on). Teachers are the verified emails in TEACHER_EMAILS. A class is visible only
  // to its teacher and its members; the teacher sees shortened names, completions and recent XP.
  const teacherRoute = (limitName, limit, fn) => (req, res) => send(res, async () => {
    res.setHeader('Cache-Control', 'no-store');
    const rl = await authLimiter.consume(`${limitName}:${req.customer.id}`, limit, 3600000);
    if (!rl.allowed) return res.status(429).json({error: 'Too many requests. Try again later.'});
    res.json(await fn(await getDb(), req.customer, req));
  });
  registerConsentRoutes(router, {requireUser, getDb, repo, limiter: authLimiter});
  router.get('/customer/classes', requireUser, (req, res) => send(res, async () => {
    res.setHeader('Cache-Control', 'no-store');
    const rl = await authLimiter.consume(`classes-read:${req.customer.id}`, 60, 60000);
    if (!rl.allowed) return res.status(429).json({error: 'Too many requests. Try again in a minute.'});
    res.json(await teacher.status(await getDb(), req.customer));
  }));
  router.post('/customer/classes', requireLearningAccess, teacherRoute('class-create', 20, (db, u, req) => teacher.createClass(db, u, req.body)));
  router.post('/customer/classes/join', requireLearningAccess, teacherRoute('class-join', 20, (db, u, req) => teacher.join(db, u, req.body?.code)));
  router.get('/customer/classes/:id', requireUser, (req, res) => send(res, async () => { res.setHeader('Cache-Control', 'no-store'); res.json(await teacher.classView(await getDb(), req.customer, req.params.id)); }));
  router.post('/customer/classes/:id/code', requireLearningAccess, teacherRoute('class-code', 10, (db, u, req) => teacher.rotateCode(db, u, req.params.id)));
  router.delete('/customer/classes/:id', requireLearningAccess, teacherRoute('class-delete', 20, (db, u, req) => teacher.deleteClass(db, u, req.params.id)));
  router.post('/customer/classes/:id/leave', requireLearningAccess, teacherRoute('class-leave', 30, (db, u, req) => teacher.leave(db, u, req.params.id)));
  router.post('/customer/classes/:id/assignments', requireLearningAccess, teacherRoute('assignment-create', 60, (db, u, req) => teacher.addAssignment(db, u, req.params.id, req.body)));
  router.delete('/customer/classes/assignments/:id', requireLearningAccess, teacherRoute('assignment-delete', 60, (db, u, req) => teacher.removeAssignment(db, u, req.params.id)));
  router.post('/customer/classes/:id/assignments/:aid/complete', requireLearningAccess, teacherRoute('assignment-complete', 200, (db, u, req) => teacher.complete(db, u, req.params.id, req.params.aid)));
  router.delete('/customer/classes/:id/members/:learnerId', requireLearningAccess, teacherRoute('class-member', 60, (db, u, req) => teacher.removeMember(db, u, req.params.id, req.params.learnerId)));
  router.get('/customer/social/duels/:id', requireUser, (req, res) => send(res, async () => {
    res.setHeader('Cache-Control', 'no-store');
    const db = await getDb(), d = await repo.social.duelById(db, String(req.params.id));
    if (!d) return res.status(404).json({error: 'Duel not found.'});
    res.json(await social.duelView(db, req.customer.id, d));
  }));
  // FEA-9: next best activity and a weekly plan, only with NEXT_ACTIVITY_PLAN=true. Read-only: it reads the learner
  // model and the review cards and writes nothing (no legacy import here either); nothing is stored.
  // The flag is checked first, so with it off the route is 404 for everyone, signed in or not.
  router.get('/customer/learning/plan', (req, res, next) => nextActivityPlanEnabled() ? next() : res.status(404).json({error: 'Not found.'}), requireUser, (req, res) => send(res, async () => {
    const db = await getDb(), id = req.customer.id, now = Date.now(), p = req.customer.profile || {};
    const model = await learnerModel(db, repo, id, {now});
    const {total, due} = await repo.learning.cardCounts(db, id, now); // counts only, the cards are not read
    const settings = {goal: p.goal, minutes: p.minutes, level: model.globalLevel || p.level};
    res.setHeader('Cache-Control', 'no-store');
    const next = nextBestActivity(model, {due, settings}), missed = errorBankOn() ? await topMissed(db, id, ALL_ITEMS) : null;
    res.json({next, because: because(next, missed), ...(missed ? {missed} : {}), week: weeklyPlan(model, {due, cards: total, settings, now})});
  }));
  // FEA-10: the report of one of the learner's own sessions, only with SESSION_REPORT=true (checked before sign-in, so
  // with the flag off it is 404 for everyone). Read-only; another learner's session id is 404 like an unknown one.
  // Every answer of this route is no-store, the 404s too. Rate limited per learner with its own key prefix.
  router.get('/customer/learning/sessions/:id/report', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); return sessionReportEnabled() ? next() : res.status(404).json({error: 'Not found.'}); }, requireUser, (req, res) => send(res, async () => {
    const rl = await authLimiter.consume(`${REPORT_RATE.prefix}:${req.customer.id}`, reportLimit(), REPORT_RATE.windowMs);
    if (!rl.allowed) { res.setHeader('Retry-After', String(Math.max(1, Math.ceil((rl.retryAfterMs || 1000) / 1000)))); return res.status(429).json({error: 'Too many requests. Please wait a few minutes and try again.', errorAr: 'طلبات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.'}); }
    const sid = String(req.params.id || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid)) throw Object.assign(Error('Not found.'), {status: 404});
    const db = await getDb(), id = req.customer.id, now = Date.now(), p = req.customer.profile || {};
    const activity = await repo.learning.activityById(db, id, sid);
    if (!activity) throw Object.assign(Error('Not found.'), {status: 404});
    const earlier = await repo.learning.activitiesBefore(db, id, activity.createdAt, activity.id, 500);
    const model = await learnerModel(db, repo, id, {now});
    const {due} = await repo.learning.cardCounts(db, id, now); // a count, the cards are not read
    const next = nextBestActivity(model, {due, settings: {goal: p.goal, minutes: p.minutes, level: model.globalLevel || p.level}});
    res.setHeader('Cache-Control', 'no-store');
    const report = buildSessionReport({activity, earlier, model, next}), missed = errorBankOn() ? await topMissed(db, id, ALL_ITEMS) : null;
    res.json({report, short: shortReport({report, missed, back: await comesBack(db, id, now)})});
  }));
  router.get('/customer/learning/assessments', requireUser, (req, res) => send(res, async () => res.json({assessments: await repo.learning.assessments(await getDb(), req.customer.id)})));

  // FEA-15: the learner's own certificates, only with CERTIFICATES=true (checked before sign-in: 404 for everyone
  // when off). Issue from the latest placement result; list; the print page ("Save as PDF"). docs/CERTIFICATES.md.
  const certGate = (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); return certificatesEnabled() ? next() : res.status(404).json({error: 'Not found.'}); };
  const originOf = req => process.env.SITE_ORIGIN || `${req.protocol}://${req.get('host')}`;
  router.post('/customer/certificates', certGate, requireUser, (req, res) => send(res, async () => {
    const r = await issueCertificate(await getDb(), repo, req.customer, {shareName: req.body?.shareName === true});
    if (r.error) return res.status(r.status).json({error: r.error.en, errorAr: r.error.ar});
    const c = learnerView(r.certificate);
    res.status(r.existing ? 200 : 201).json({certificate: c, printUrl: `/api/customer/certificates/${encodeURIComponent(c.number)}/print`, verifyUrl: certificateVerifyUrl(originOf(req), c.number)});
  }));
  // The one line of script the certificate print page needs (the page policy blocks inline script).
  router.get('/certificate-print.js', (_req, res) => { res.setHeader('Content-Type', 'application/javascript; charset=utf-8'); res.setHeader('Cache-Control', 'public, max-age=3600'); res.send(PRINT_SCRIPT); });
  router.get('/customer/certificates', certGate, requireUser, (req, res) => send(res, async () => res.json({certificates: (await listCertificates(await getDb(), req.customer.id)).map(learnerView)})));
  router.get('/customer/certificates/:number/print', certGate, requireUser, (req, res) => send(res, async () => {
    const n = cleanCertificateNumber(req.params.number), c = n ? await ownCertificate(await getDb(), req.customer.id, n) : null;
    if (!c || c.status !== 'valid') return res.status(404).type('text').send('Not found.');
    res.type('html').send(certificatePrintPage(c, originOf(req)));
  }));

  // Full personal-data export (data portability). Everything stored about the learner, minus secrets
  // (password hash, session/token hashes).
  router.get('/customer/export', requireUser, (req, res) => send(res, async () => {
    const db = await getDb(), u = req.customer;
    await learning.ensureImported(db, u);
    const all = [];
    for (let p = 1; ; p++) { const h = await repo.learning.history(db, u.id, {page: p, pageSize: 100}); all.push(...h.items); if (p >= h.pages) break; }
    const body = {
      exportedAt: new Date().toISOString(), format: 'usam-language-export/1',
      account: {...publicUser(u), status: u.status},
      learningSettings: u.profile ? Object.fromEntries(Object.entries(u.profile).filter(([k]) => ['name', 'goal', 'minutes', 'assessmentDone', 'level', 'skills'].includes(k))) : null,
      progress: await learning.progress(db, u),
      activities: all,
      reviewCards: await repo.learning.cards(db, u.id),
      reviewEvents: await repo.learning.reviewEvents(db, u.id, 2000),
      reviewTiming: await repo.learning.fsrsParams(db, u.id),
      friendCode: await repo.social.code(db, u.id),
      friends: (await repo.social.friends(db, u.id)).map(f => f.id),
      friendRequests: {incoming: (await repo.social.incoming(db, u.id)).map(r => ({...r, name: shortName(r.name)})), outgoing: (await repo.social.outgoing(db, u.id)).map(r => ({...r, name: shortName(r.name)}))},
      duels: await repo.social.duelsFor(db, u.id, 50),
      classesJoined: (await repo.teacher.classesFor(db, u.id)).map(c => ({...c, teacherName: shortName(c.teacherName)})),
      assignmentCompletions: await repo.teacher.completionsOf(db, u.id),
      classesTaught: (await repo.teacher.classesOf(db, u.id)).map(c => ({id: c.id, name: c.name, members: c.members})),
      points: await pointsExport(db, u.id), // FEA-11: every points row and the total (kept even with POINTS_LEDGER off)
      certificates: await listCertificates(db, u.id).then(l => l.map(learnerView)).catch(e => { if (e?.code === '42P01' || /certificates.*does not exist/i.test(e?.message || '')) return []; throw e; }), // FEA-15
      assessments: await repo.learning.assessments(db, u.id),
      consents: await consentHistory(db, u.id),
      coachMessages: await exportCredits(db, u.id),
      scenes: await exportScenes(db, u.id),
      seasons: await exportSeasons(db, u.id),
      missions: await exportMissions(db, u.id),
      // the same fields the learner sees on the Orders screen (no admin ids, no gateway session or order ids)
      orders: (await repo.orders.listForUser(db, u.id)).map(({reference, plan, term, language, amount, status, createdAt, paidAt, expiresAt, paymentProvider}) => ({reference, plan, term, language, amount, status, createdAt, paidAt, expiresAt, ...(paymentProvider ? {provider: paymentProvider} : {})})),
      supportTickets: await repo.tickets.listForUser(db, u.id),
      sessions: (await repo.sessions.listForUser(db, u.id)).map(({id, createdAt, lastSeen, device, expires}) => ({id, createdAt, lastSeen, device, expires})),
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', `attachment; filename="usam-language-export-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json(body);
  }));

  // Edit account identity fields (name, phone). Email changes need re-verification and are not editable here yet.
  router.patch('/customer/account', requireUser, async (req, res) => {
    const name = clean(req.body?.name, 80), phone = clean(req.body?.phone, 25);
    if (name.length < 2 || (phone !== '' && phone.replace(/\D/g, '').length < 8)) return res.status(400).json({error: 'اكتب اسمًا صحيحًا ورقم هاتف صحيحًا.'});
    const db = await getDb();
    await repo.users.update(db, req.customer.id, {name, phone});
    const updated = await repo.users.byId(db, req.customer.id);
    if (!updated) return res.status(404).json({error: 'الحساب غير موجود.'});
    res.json({user: publicUser(updated)});
  });

  // Change password: verify the current one, same policy as registration, end all OTHER sessions.
  router.post('/customer/password/change', requireUser, async (req, res) => {
    const current = String(req.body?.currentPassword || ''), next = String(req.body?.newPassword || '');
    if (!await checkPassword(current, req.customer.password)) return res.status(403).json({error: 'كلمة المرور الحالية غير صحيحة.'});
    if (next.length < 12 || next.length > 128) return res.status(400).json({error: 'كلمة المرور الجديدة يجب أن تكون ١٢ حرفًا على الأقل.'});
    if (safeEq(current, next)) return res.status(400).json({error: 'اختر كلمة مرور مختلفة عن الحالية.'});
    const digest = await passwordHash(next);
    await (await getDb()).tx(async q => { await repo.users.update(q, req.customer.id, {password: digest}); await repo.sessions.removeForUser(q, req.customer.id, req.customerSession.hash); });
    res.json({ok: true, message: 'تم تغيير كلمة المرور. تم إنهاء الجلسات الأخرى.'});
  });

  // Learning-progress sync: a single-row update (no longer rewrites the whole data set).
  router.put('/customer/profile', requireUser, async (req, res) => {
    const p = req.body?.profile;
    if (!p || typeof p !== 'object' || Array.isArray(p) || JSON.stringify(p).length > 80000) return res.status(400).json({error: 'بيانات التقدم غير صالحة.'});
    // Only the learner's own settings are accepted. XP, streak, sessions, evidence, completed and review cards are
    // computed on the server from learning records and are ignored here (they can no longer be set by the browser).
    const allowed = ['name', 'goal', 'minutes', 'assessmentDone', 'level', 'skills'];
    const profile = Object.fromEntries(allowed.filter(k => Object.hasOwn(p, k)).map(k => [k, p[k]]));
    try {
      const db = await getDb();
      await learning.ensureImported(db, req.customer); // convert any legacy blob before it is replaced
      await repo.users.update(db, req.customer.id, {profile});
      res.json({ok: true});
    }
    catch { res.status(503).json({error: 'تعذر حفظ التقدم الآن.'}); }
  });

  router.get('/customer/orders', requireUser, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const list = await repo.orders.listForUser(await getDb(), req.customer.id);
    res.json({orders: list.map(({reference, plan, term, language, amount, currency, amountMinor, productKind, status, createdAt, paidAt, expiresAt, paymentProvider}) => ({reference, plan, term, language, amount, currency, amountMinor, productKind, status, createdAt, paidAt, expiresAt, ...(paymentProvider ? {provider: paymentProvider} : {})}))});
  });

  const mpgs = createMpgsClient();
  router.post('/customer/orders', requireUser, async (req, res) => {
    if (!req.customer.emailVerified && process.env.REQUIRE_VERIFIED_EMAIL === 'true') return res.status(403).json({error: 'أكد بريدك الإلكتروني قبل بدء الدفع.'});
    const plan = clean(req.body?.plan, 20), term = clean(req.body?.term, 20), language = clean(req.body?.language, 20);
    if (catalogOn()) await freshCatalog(getDb);
    const product = topupOn() && Object.hasOwn(PRODUCTS, plan) && term === 'once' ? PRODUCTS[plan] : null;
    // plan and term come from the request: they are checked against the lists before any lookup, and the price is read
    // as an own key, so 'constructor', 'length' or '__proto__' can never select a value from the object prototype.
    if (language !== 'English' || (!product && (!planIds().includes(plan) || !TERMS.includes(term)))) return res.status(400).json({error: 'الإنجليزية فقط متاحة الآن؛ اختر باقة ومدة صحيحتين.'});
    // At most 10 orders an hour per learner (each one may open a checkout session at the bank).
    if (!(await authLimiter.consume('order-create:' + req.customer.id, Number(process.env.ORDER_CREATE_LIMIT || 10), 3600000)).allowed) return res.status(429).json({error: 'طلبات كثيرة. جرّب بعد ساعة.', errorEn: 'Too many orders. Try again in an hour.'});
    const db = await getDb();
    // The amount is the price in force now, copied onto the order: a later price change never alters this order.
    // The country is the learner's own choice; without MULTI_CURRENCY every order is in EGP, as before.
    const country = multiCurrencyOn() ? cleanCountry(req.body?.country) : 'EG';
    let price; try { price = quote({...await loadQuoting(db, repo), country, id: plan, term}); } catch { return res.status(503).json({error: 'تعذر تحميل الأسعار الآن. لم يُنشأ أي طلب؛ جرّب لاحقًا.'}); }
    if (!price) return res.status(503).json({error: 'سعر هذه الباقة غير متاح الآن. لم يُنشأ أي طلب؛ تواصل معنا أو جرّب لاحقًا.'});
    // The learner confirms the price shown; if it changed in between, nothing is created and the current price is sent.
    const currency = price.chargedIn, amountMinor = price.chargedMinor, amount = Math.round(amountMinor / 10 ** exponent(currency)), exact = (amountMinor / 10 ** exponent(currency)).toFixed(currency === 'EGP' ? 0 : exponent(currency));
    const changed = (req.body?.expectedAmount !== undefined && Number(req.body.expectedAmount) !== amount) || (req.body?.expectedAmountMinor !== undefined && Number(req.body.expectedAmountMinor) !== amountMinor) || (req.body?.currency !== undefined && req.body.currency !== currency);
    if (changed) return res.status(409).json({error: `تغيّر السعر إلى ${exact} ${currency === 'EGP' ? 'جنيه' : currency}. راجع السعر الجديد ثم أكّد الطلب.`, amount, amountMinor, plan, term, currency});
    if (paymentEnabled() && process.env.PAYMENT_PROVIDER !== 'mpgs' && currency !== 'EGP') return res.status(409).json({error: 'الدفع بالجنيه المصري فقط متاح الآن. تواصل معنا لإتمام الاشتراك.'});
    const order = {reference: 'USL-' + randomUUID().slice(0, 12).toUpperCase(), userId: req.customer.id, language, plan, term: product ? null : term, amount, currency, amountMinor, usdMinor: price.usdMinor, fxRate: price.rate, fxAt: price.rateAt, taxMinor: price.taxMinor, taxPercent: price.taxPercent, billingCountry: multiCurrencyOn() ? country : null,
      productKind: product ? product.kind : 'plan', productId: product ? plan : null, catalogVersion: catalogOn() ? currentVersion().version : null, status: paymentEnabled() ? 'pending_payment' : 'pending_contact', createdAt: new Date().toISOString()};
    await repo.orders.create(db, order);
    if (!paymentEnabled()) return res.status(201).json({reference: order.reference, status: order.status, message: 'طلب الاشتراك اتسجل. لا يوجد تحصيل إلكتروني مفعل؛ تواصل معنا لتأكيد الدفع والتفعيل.'});
    if (process.env.PAYMENT_PROVIDER === 'mpgs') {
      const cfg = mpgsConfig();
      try {
        const s = await mpgs.initiateCheckout(cfg, {reference: order.reference, amountMinor, currency, description: `USAM Language English ${plan} ${term}`});
        await repo.orders.update(db, order.reference, {paymentProvider: 'mpgs', gatewaySessionId: s.sessionId});
        return res.status(201).json({reference: order.reference, status: 'pending_payment', provider: 'mpgs', mpgs: {sessionId: s.sessionId, scriptUrl: `${cfg.base}/static/checkout/checkout.min.js`}});
      } catch (e) {
        log('warn', 'mpgs checkout could not start', {order: order.reference, error: String(e?.message || e).slice(0, 120)});
        await repo.orders.update(db, order.reference, {status: 'checkout_error', paymentProvider: 'mpgs'}).catch(() => {});
        return res.status(502).json({error: 'تعذر بدء الدفع الآن. لم يتم خصم أي مبلغ؛ حاول لاحقًا.'});
      }
    }
    try {
      const origin = process.env.SITE_ORIGIN.replace(/\/$/, '');
      const names = req.customer.name.split(/\s+/), total = amountMinor;
      const body = {amount: total, currency: 'EGP', payment_methods: process.env.PAYMOB_INTEGRATION_IDS.split(',').map(x => Number(x.trim())).filter(Number.isFinite), items: [{name: `USAM Language English ${plan} ${term}`, amount: total, description: 'One language, one paid period', quantity: 1}], billing_data: {first_name: names[0], last_name: names.slice(1).join(' ') || names[0], email: req.customer.email, phone_number: req.customer.phone}, special_reference: order.reference, notification_url: origin + '/api/paymob/webhook', redirection_url: origin + '/#payment-result'};
      if (!body.payment_methods.length) throw Error('Invalid integration');
      const response = await fetch('https://accept.paymob.com/v1/intention/', {method: 'POST', headers: {Authorization: 'Token ' + process.env.PAYMOB_SECRET_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body), signal: AbortSignal.timeout(15000)});
      const data = await response.json();
      if (!response.ok || !data.client_secret || !data.intention_order_id) throw Error('Gateway unavailable');
      await repo.orders.update(db, order.reference, {paymobOrderId: String(data.intention_order_id), intentionId: String(data.id || '')});
      return res.status(201).json({reference: order.reference, status: 'pending_payment', checkoutUrl: `https://accept.paymob.com/unifiedcheckout/?publicKey=${encodeURIComponent(process.env.PAYMOB_PUBLIC_KEY)}&clientSecret=${encodeURIComponent(data.client_secret)}`});
    } catch {
      await repo.orders.update(db, order.reference, {status: 'checkout_error'}).catch(() => {});
      res.status(502).json({error: 'تعذر بدء الدفع الآن. لم يتم خصم أي مبلغ؛ حاول لاحقًا.'});
    }
  });

  // Paymob server-to-server callback. HMAC-verified; amount/currency/integration checked against our order.
  // Order and user rows are locked in one transaction so duplicate/concurrent callbacks cannot double-grant.
  router.post('/paymob/webhook', async (req, res) => {
    if (!process.env.PAYMOB_HMAC_SECRET) return res.sendStatus(503);
    const obj = req.body?.obj, received = String(req.query.hmac || '');
    if (req.body?.type !== 'TRANSACTION' || !obj || !/^[a-f0-9]{128}$/i.test(received) || !safeEq(hmacTransaction(obj), received.toLowerCase())) return res.sendStatus(403);
    const db = await getDb();
    // Everything below runs in ONE transaction: the verified event is stored together with its effect and its outcome.
    // Replay protection is the provider event id ("<transaction id>:<state>") plus the order status checks below; a
    // refund/void reuses the original transaction id and a failed attempt may be followed by a success with the same id,
    // so the transaction id alone is never a reason to skip an event. Only events already APPLIED are replays; events that
    // were rejected, unmatched or ignored are processed again when the provider retries (e.g. the order now has its id).
    // A concurrent twin waits on the locked event row. The DB also enforces one order per provider transaction id
    // (orders_transaction_key); if that is ever violated the event is recorded as 'rejected' and nothing is paid.
    const state = obj.is_refunded ? 'refunded' : obj.is_voided ? 'voided' : obj.success === true && obj.pending === false ? 'success' : obj.pending === false ? 'failed' : 'pending';
    const eventId = `${obj.id}:${state}`, rawBody = req.rawBody ?? JSON.stringify(req.body);
    let outcome;
    try {
      outcome = await db.tx(async q => {
        const order = await repo.orders.byPaymob(q, String(obj.order?.id || ''));
        const matched = order && order.reference === String(obj.order?.merchant_order_id || order.reference) ? order : null;
        const ev = await repo.paymentEvents.claim(q, {provider: 'paymob', eventId, orderRef: matched?.reference || null, rawBody, signatureVerified: true});
        if (ev.replay) {
          if (ev.previousOrderRef && matched && ev.previousOrderRef !== matched.reference) log('warn', 'payment event already applied to another order', {eventId, order: matched.reference, appliedTo: ev.previousOrderRef});
          return {status: 200};
        }
        const done = async (code, result) => { await repo.paymentEvents.setOutcome(q, ev.id, result, matched?.reference || null); return {status: code}; };
        if (!matched) return done(200, 'unmatched');
        const valid = Number(obj.amount_cents) === (matched.amountMinor ?? matched.amount * 100) && (matched.currency || 'EGP') === 'EGP' && obj.currency === (matched.currency || 'EGP') && String(obj.integration_id) && process.env.PAYMOB_INTEGRATION_IDS.split(',').map(x => x.trim()).includes(String(obj.integration_id));
        if (!valid) return done(400, 'rejected');
        return done(200, await applyVerified(q, matched.reference, state, String(obj.id)));
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      // The failed transaction rolled back, including its own event row: record the anomaly separately and pay nothing.
      log('warn', 'payment webhook rejected: provider transaction id already belongs to another order', {eventId, constraint: e.constraint || null});
      await repo.paymentEvents.markRejected(db, {provider: 'paymob', eventId, orderRef: String(obj.order?.merchant_order_id || '') || null, rawBody});
      outcome = {status: 200};
    }
    if (outcome.status !== 200) return res.sendStatus(outcome.status);
    res.json({ok: true});
  });

  // ---------------- Mastercard Gateway (MPGS): the order is always read back from the gateway, never from the browser.
  // Returns 'paid' | 'pending' | 'failed' | 'refunded' | 'review' | 'unknown'. Safe to call many times (events are
  // idempotent). Works while new checkouts are switched off, so refunds and late captures are still seen.
  // One gateway read per order per 5 s (per instance): extra calls in that window get the last answer.
  const mpgsRecent = new Map();
  // force: skip the cooldown (a notification means something changed) but still share a read already in flight.
  function syncMpgs(reference, {force = false} = {}) {
    const hit = mpgsRecent.get(reference);
    const cooldown = Number.isFinite(Number(process.env.MPGS_SYNC_COOLDOWN_MS)) ? Number(process.env.MPGS_SYNC_COOLDOWN_MS) : 5000;
    if (hit && (hit.pending || (!force && Date.now() - hit.at < cooldown))) return hit.promise;
    const promise = syncMpgsNow(reference).finally(() => { const h = mpgsRecent.get(reference); if (h) h.pending = false; });
    mpgsRecent.set(reference, {at: Date.now(), pending: true, promise});
    if (mpgsRecent.size > 5000) for (const [k, v] of mpgsRecent) { if (!v.pending && Date.now() - v.at > 5000) mpgsRecent.delete(k); }
    return promise;
  }
  async function syncMpgsNow(reference) {
    const cfg = mpgsConfig();
    if (!validRef(reference) || !cfg.readable) return 'unknown';
    const db = await getDb(), order = await repo.orders.byRef(db, reference);
    if (!order || order.paymentProvider !== 'mpgs') return 'unknown';
    if (order.status === 'refunded') return 'refunded'; // paid orders are still read back, so a later refund is seen
    let gw; try { gw = await mpgs.retrieveOrder(cfg, reference); } catch (e) {
      // The gateway answered "no such order" (400/404): the learner never paid on this session, so nothing was charged.
      if (e?.gateway && e.notFound) return order.status === 'paid' ? 'paid' : 'open';
      log('warn', 'mpgs retrieve order failed', {order: reference, error: String(e?.message || e).slice(0, 120)});
      return order.status === 'paid' ? 'paid' : 'unreadable';
    }
    const st = mpgsOrderState(gw, order);
    // A cancel or void on an order that was never paid is a failed attempt, not a refund.
    const state = st.state === 'refunded' && order.status !== 'paid' ? 'failed' : st.state;
    const eventId = `${reference}:${state}:${st.transactionId}`;
    const rawBody = JSON.stringify({id: gw?.id, status: gw?.status, result: gw?.result, amount: gw?.amount, currency: gw?.currency, totalCapturedAmount: gw?.totalCapturedAmount, totalRefundedAmount: gw?.totalRefundedAmount});
    let review = false;
    try {
      await db.tx(async q => {
        const ev = await repo.paymentEvents.claim(q, {provider: 'mpgs', eventId, orderRef: reference, rawBody, signatureVerified: true});
        if (ev.replay) return;
        if (!st.valid || state === 'review') {
          review = true;
          log('warn', 'mpgs payment needs review', {order: reference}); // gateway status is in payment_events.raw_body
          return repo.paymentEvents.setOutcome(q, ev.id, 'rejected', reference);
        }
        await repo.paymentEvents.setOutcome(q, ev.id, await applyVerified(q, reference, state, st.transactionId), reference);
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      review = true;
      log('warn', 'mpgs: provider transaction id already belongs to another order', {order: reference});
      await repo.paymentEvents.markRejected(db, {provider: 'mpgs', eventId, orderRef: reference, rawBody});
    }
    if (review || (!st.valid || state === 'review')) return 'review';
    const now = await repo.orders.byRef(db, reference);
    // Nothing captured and not even authorized: the only case a cancel can honestly say "nothing was charged".
    if (now?.status !== 'paid' && st.state === 'pending' && !Number(gw?.totalCapturedAmount || 0) && String(gw?.status || '').toUpperCase() !== 'AUTHORIZED') return 'open';
    return now?.status === 'paid' ? 'paid' : now?.status === 'refunded' ? 'refunded' : now?.status === 'failed' ? 'failed' : 'pending';
  }
  // Safety net for learners who paid and closed the tab, and for refunds when notifications are not set up: every
  // 10 minutes, re-read MPGS orders still waiting (5 minutes to 48 hours old) and paid orders from the last 30 days.
  // At most 40 orders a run, oldest check first. Idempotent, so several instances running it is harmless.
  let sweeping = false;
  async function runMpgsSweep() {
    if (sweeping || !mpgsConfig().readable) return 0;
    sweeping = true;
    try {
      const db = await getDb();
      // Waiting orders first, newest first; then paid orders, the ones read least recently first (no starvation).
      const waiting = (await db.query(`SELECT reference FROM orders WHERE payment_provider = 'mpgs' AND status IN ('pending_payment', 'checkout_error')
          AND created_at < now() - interval '5 minutes' AND created_at > now() - interval '48 hours' ORDER BY created_at DESC LIMIT 40`)).rows;
      const paid = (await db.query(`SELECT o.reference FROM orders o WHERE o.payment_provider = 'mpgs' AND o.status = 'paid' AND o.paid_at > now() - interval '30 days'
          ORDER BY random() LIMIT 20`)).rows; // a random 20 each run: over a day every recent paid order is read many times
      let n = 0;
      for (const r of [...waiting, ...paid]) { await syncMpgs(r.reference).catch(() => {}); n++; }
      return n;
    } catch (e) { log('warn', 'mpgs sweep failed', {error: String(e?.message || e).slice(0, 120)}); return 0; }
    finally { sweeping = false; }
  }
  // Safety net for learners who paid and closed the tab, and for refunds when notifications are not set up: every
  // 10 minutes, re-read waiting MPGS orders (5 minutes to 48 hours old) and paid orders from the last 30 days.
  function startMpgsSweep({everyMs = 10 * 60 * 1000} = {}) {
    if (!mpgsConfig().readable) return () => {};
    const run = () => runMpgsSweep();
    const t = setInterval(run, everyMs); t.unref?.();
    return () => clearInterval(t);
  }
  // The learner comes back from the gateway's page here. The result in the address is never trusted.
  router.get('/mpgs/return', async (req, res) => {
    const ref = String(req.query.ref || '');
    let result = 'unknown'; if (validRef(ref)) try { result = await syncMpgs(ref); } catch (e) { log('error', 'mpgs return failed', {error: String(e?.message || e).slice(0, 120)}); }
    if (result === 'open') result = req.query.cancel === '1' ? 'cancelled' : 'pending';
    if (result === 'unreadable') result = 'pending';
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(303, `/#account?payment=${encodeURIComponent(result)}${validRef(ref) ? '&ref=' + encodeURIComponent(ref) : ''}`);
  });
  // Gateway notification (webhook). Checked by the notification secret header; the body only names the order.
  router.post('/mpgs/webhook', async (req, res) => {
    const cfg = mpgsConfig(), secret = cfg.webhookSecret;
    if (!secret || !cfg.readable) return res.sendStatus(503);
    if (!safeEq(String(req.get('x-notification-secret') || ''), secret)) return res.sendStatus(403);
    const ref = String(req.body?.order?.id || '');
    if (!validRef(ref)) return res.sendStatus(200);
    try { await syncMpgs(ref, {force: true}); res.json({ok: true}); } catch { res.sendStatus(500); }
  });
  // The learner's own order: re-check with the gateway (used after the return page, or by a "check again" button).
  router.post('/customer/orders/:ref/check', requireUser, async (req, res) => {
    const ref = String(req.params.ref || ''), order = validRef(ref) && await repo.orders.byRef(await getDb(), ref);
    if (!order || order.userId !== req.customer.id) return res.status(404).json({error: 'الطلب غير موجود.'});
    try { const r = await syncMpgs(ref); res.json({reference: ref, result: r === 'open' || r === 'unreadable' ? 'pending' : r}); } catch { res.status(503).json({error: 'تعذر التحقق من الدفع الآن. حاول بعد قليل.'}); }
  });

  router.get('/customer/access', requireUser, (req, res) => res.json({english: active(req.customer), plus: active(req.customer, 'English', 'plus'), coach: can(req.customer, 'coach.monthly')}));

  // Self-service deletion. Cascades remove sessions, orders, tickets, tokens and entitlements. Chained audit entries
  // hold only the pseudonymous id and are never rewritten (that would break tamper evidence); pre-chain entries
  // have their user id cleared.
  // The password check is rate-limited like sign-in: per IP (throttle) and per learner (AUTH_DELETE_LIMIT attempts per
  // AUTH_DELETE_WINDOW_MS, defaults 5 per 15 min; the learner key holds across IPs). Every attempt counts, so after the
  // limit even the right password is refused until the window passes, and nothing is checked or deleted.
  router.delete('/customer/account', requireUser, throttle, async (req, res) => {
    const windowMs = deleteWindowMs();
    const r = await authLimiter.consume(`auth-delete:${req.customer.id}`, Number(process.env.AUTH_DELETE_LIMIT || 5), windowMs);
    if (!r.allowed) { res.setHeader('Retry-After', String(Math.max(1, Math.ceil(r.retryAfterMs / 1000)))); return res.status(429).json(tooManyFor(windowMs)); }
    if (!await checkPassword(String(req.body?.password || ''), req.customer.password)) return res.status(403).json({error: 'كلمة المرور غير صحيحة.'});
    await (await getDb()).tx(async q => {
      await repo.paymentEvents.removeForUser(q, req.customer.id); // provider payloads hold billing data; must go before the orders do
      await repo.analytics.removeForUser(q, req.customer.id); // no foreign key on analytics_events.user_id
      await repo.users.remove(q, req.customer.id);
      await repo.audit.forgetUser(q, req.customer.id);
    });
    res.setHeader('Set-Cookie', clearCookie);
    res.json({ok: true});
  });

  return {
    router, throttle, adminThrottle, rateLimitStatus: () => authLimiter.status(), requireUser, active, sessionFromRequest, db: getDb, repo, learning,
    publicUser, clean, hash, passwordHash, checkPassword, paymentEnabled, startMpgsSweep, runMpgsSweep, accessMode, enforcementEnabled, freeTierOn,
    storageBackend: () => backendName, storageHealth: async () => (await getDb()).health(), storageClose: async () => { if (dbPromise) await (await dbPromise).close(); },
    hasAccess: async req => { if (!enforcementEnabled()) return true; const found = await sessionFromRequest(req); return active(found?.user); },
  };
}
