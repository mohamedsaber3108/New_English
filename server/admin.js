// Administration: individual admin accounts, role-based access control, admin sessions and operations APIs.
//
// Security model
//  - Admins are separate from learners (own table, own cookie, own sessions). A learner session can never
//    reach /api/admin, and an admin session is never sent to learner endpoints (cookie Path=/api/admin).
//  - Cookie: HttpOnly; SameSite=Strict; Secure in production. Absolute lifetime ADMIN_SESSION_MS (8h),
//    idle timeout ADMIN_IDLE_MS (30 min). Session tokens are stored only as SHA-256 hashes.
//  - Every route declares the permission it needs; roles map to permission sets (see ROLES).
//  - Every state-changing action is recorded in the tamper-evident audit chain inside the same database
//    transaction as the change itself. Sensitive actions require a written reason.
//  - CSRF: SameSite=Strict cookie + the app-wide Origin check on non-GET requests.
//  - Legacy shared token (ADMIN_ACCESS_TOKEN) is DISABLED by default. ADMIN_LEGACY_TOKEN=true re-enables it
//    temporarily during migration, read-only (viewer role), and every use is audited.
import express from 'express';
import {readFile} from 'node:fs/promises';
import {randomBytes, randomUUID, createHash, timingSafeEqual} from 'node:crypto';
import {passwordHash, checkPassword, dummyCheck, validPassword} from './passwords.js';
// Administrator sign-in and step-up are never refused for a busy hash queue and go first (a flood of learner requests must not shut them out).
const ADMIN_HASH = {priority: true};
import {learnerDay} from './learning.js';
import {adjust as adjustPoints, manualFrom as manualPointsFrom, pointsLedgerEnabled} from './points.js';
import {certificatesEnabled, cleanNumber as cleanCertificateNumber, reasonFrom as certificateReasonFrom, revoke as revokeCertificate, reissue as reissueCertificate} from './certificates.js';
import {LEVELS as PLACEMENT_LEVELS, SKILLS as PLACEMENT_SKILLS, scoreFor, overrideReasonFrom} from './placement.js';
import {dailyCap, nearLimitAt} from './aiusage.js';
import {newSecret, verifyTotp, otpauthUri, sealSecret, openSecret, base32Encode} from './totp.js';
import {isUniqueViolation} from './db/index.js';
import {createEngineRegistry, enginesHandler} from './engines/index.js';
import {routerRoutes, workingModules} from './modules.js';
import {environmentName} from '../client/src/environment.js';
import {kpiReport} from './kpis.js';
import {qualityReport} from './quality.js';
import {settingsView} from './settings.js';
import {DATASETS, isDataset, buildExport} from './exports.js';
import {winbackReport, parseDraft, draftHash, DRAFT_KEY as WINBACK_DRAFT_KEY} from './winback.js';
import {LANDING_KEY, parseContent, saveDraft, publishDraft, restorePrevious, clearPublished, contentHash, adminView as landingAdminView} from './landing.js';
import {ALERT_RULES, SNOOZE_HOURS, canSeeRule, canActOnRule, evaluateRules} from './alerts.js';
import {currentPrices, parsePriceChange, startDate, multiCurrencyOn, PRODUCTS, PRICES_2026} from './prices.js';
import {featureList, DEFAULT_CATALOG, catalogOn, currentVersion, loadCatalog, saveCatalog, planIds, boughtUnder} from './catalog.js';
import {fxState, parseCurrency, ROUNDINGS, ATTRIBUTION, FX_ALERT} from './fx.js';
import {fulfil, takeBack} from './fulfil.js';
import {allowanceOn, grantGift} from './credits.js';
import {createStage3} from './stage3/service.js';
import {registerControlRoutes} from './stage3/admin-routes.js';
import {rewardOnPayment as rewardReferrer} from './referrals.js';
const INBOX_LOCK = 4821338; // advisory lock key for inbox rule evaluation (MIGRATION_LOCK is 4821337)

export const PERMISSIONS = {
  'dashboard.read': 'View the operations overview and integration status',
  'users.read': 'View learner accounts, subscriptions and activity summaries',
  'users.write': 'Suspend/reactivate learners, revoke their sessions, mark email verified, override a placement level or change learning points (reason, step-up and audit)',
  'orders.read': 'View orders and payment status',
  'orders.write': 'Activate manual payments, record refunds, grant/revoke entitlements',
  'support.read': 'View support tickets',
  'support.write': 'Update support ticket status and resolution',
  'leads.read': 'View leads and contact requests',
  'leads.write': 'Update lead status and add notes',
  'audit.read': 'View and verify the audit log',
  'admins.read': 'View administrator accounts and the role matrix',
  'admins.write': 'Create administrators, change roles, disable administrators',
  'ai.write': 'Turn live AI off or back on for everyone (kill switch)',
  'content.write': 'Edit landing page text as a draft and publish it (reason and audit; publishing needs a step-up)',
  'data.export': 'Download CSV exports (learners or orders, with the matching read permission); step-up, reason, audited',
  'prices.write': 'Change the price book (new prices with an effective date); owner only by default',
  'engines.write': 'Stage 3 Control Center: tune and switch learning engines, edit automation rules, run automations and send learner broadcasts (reason and audit; broadcasts need a step-up)',
};
const ALL = Object.keys(PERMISSIONS);
export const ROLES = {
  owner: {label: 'Owner', description: 'Full control, including administrator accounts and prices', permissions: ALL},
  admin: {label: 'Administrator', description: 'All operations except managing administrator accounts and changing prices', permissions: ALL.filter(p => p !== 'admins.write' && p !== 'prices.write')},
  finance: {label: 'Finance', description: 'Orders, payments, refunds and entitlements', permissions: ['dashboard.read', 'users.read', 'orders.read', 'orders.write', 'audit.read']},
  support: {label: 'Support', description: 'Support tickets and leads; read-only accounts and orders', permissions: ['dashboard.read', 'users.read', 'orders.read', 'support.read', 'support.write', 'leads.read', 'leads.write']},
  viewer: {label: 'Viewer', description: 'Read-only access to operations data', permissions: ['dashboard.read', 'users.read', 'orders.read', 'support.read', 'leads.read']},
  // ADM-9 starter roles: narrower jobs mapped onto the same permissions (no new permission, no new ladder).
  // Default taken, owner may change: content_editor waits for the content module (A-4); it would have nothing to open.
  support_agent: {label: 'Support Agent', description: "Support tickets and learner lookup (plan and expiry, not orders); no leads or payments", permissions: ['dashboard.read', 'users.read', 'support.read', 'support.write']},
  finance_viewer: {label: 'Finance Viewer', description: 'Orders, payments and the audit log, read-only; cannot activate, refund or grant', permissions: ['dashboard.read', 'orders.read', 'audit.read']},
  security_auditor: {label: 'Security Auditor', description: 'Audit log, administrators, roles and settings, read-only', permissions: ['dashboard.read', 'audit.read', 'admins.read']},
  ai_workflow_manager: {label: 'AI Workflow Manager', description: 'AI usage and the live-AI switch; opaque learner ids only, no learner or payment data', permissions: ['dashboard.read', 'ai.write']},
};
export const DENIED_MESSAGE = 'Your role does not allow this action.';
export const NO_ROLE_MESSAGE = 'This administrator account has no valid role. Ask an owner to set one.';
// A role is a known role only as an own key of ROLES ('constructor' or 'toString' is not a role).
export const isRole = role => typeof role === 'string' && Object.hasOwn(ROLES, role);
export const can = (role, perm) => isRole(role) && ROLES[role].permissions.includes(perm);

// ADM-9: the permission each overview figure and each KPI needs on top of dashboard.read.
export const OVERVIEW_NEEDS = {users: 'users.read', suspended: 'users.read', verified: 'users.read', activeEntitlements: 'users.read',
  paidOrders: 'orders.read', pendingOrders: 'orders.read', refundedOrders: 'orders.read', revenuePaidEGP: 'orders.read', openTickets: 'support.read', newLeads: 'leads.read'};
export const KPI_NEEDS = {signups: 'users.read', activeLearners: 'users.read', paidOrders: 'orders.read', revenueEGP: 'orders.read', revenueUSD: 'orders.read'};
// Keeps only the fields the role may read. A field with no entry in needs is dropped too (closed by default).
const allowedFields = (role, obj, needs) => Object.fromEntries(Object.entries(obj).filter(([k]) => needs[k] && can(role, needs[k])));

const COOKIE = 'usam_admin';
const sessionMs = () => Number(process.env.ADMIN_SESSION_MS || 8 * 3600 * 1000);
const idleMs = () => Number(process.env.ADMIN_IDLE_MS || 30 * 60 * 1000);
const sha = v => createHash('sha256').update(v).digest('hex');
const same = (a, b) => { const x = Buffer.from(sha(String(a))), y = Buffer.from(sha(String(b))); return timingSafeEqual(x, y); };
const clean = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const nowIso = () => new Date().toISOString();
const EMAIL_RE = /^\S+@\S+\.\S+$/;

// Backup status written by scripts/backup.sh and scripts/restore.sh --record-test (see scripts/backup-status.mjs).
// Only known fields with the expected types are passed on; anything else in the file is ignored.
const isoOrNull = v => typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null;
const resultOf = v => v === 'ok' || v === 'failed' ? v : null;
export async function readBackupStatus(file = process.env.BACKUP_STATUS_FILE || '/var/lib/usam-language/backup-status.json') {
  let raw;
  try { raw = await readFile(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return {configured: false}; return {configured: false, problem: 'unreadable'}; }
  let j;
  try { j = JSON.parse(raw); } catch { return {configured: false, problem: 'malformed'}; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return {configured: false, problem: 'malformed'};
  const b = j.lastBackup, t = j.lastRestoreTest, a = j.lastAttempt;
  return {
    configured: true,
    lastBackup: b && isoOrNull(b.at) ? {at: isoOrNull(b.at), file: String(b.file || '').slice(0, 120), sizeBytes: Number.isFinite(b.sizeBytes) ? b.sizeBytes : null, sha256: /^[a-f0-9]{64}$/.test(b.sha256 || '') ? b.sha256 : null, result: resultOf(b.result)} : null,
    lastAttempt: a && isoOrNull(a.at) ? {at: isoOrNull(a.at), result: resultOf(a.result)} : null,
    lastRestoreTest: t && isoOrNull(t.at) ? {at: isoOrNull(t.at), result: resultOf(t.result)} : null,
  };
}

export const publicAdmin = a => ({id: a.id, email: a.email, name: a.name, role: a.role, status: a.status, createdAt: a.createdAt, lastLoginAt: a.lastLoginAt || null, mfaEnabled: !!a.mfa?.enabled});

// ---- MFA (TOTP) settings ----
//   ADMIN_MFA_KEY      encrypts TOTP secrets at rest (AES-256-GCM). Required to enroll or verify MFA.
//   ADMIN_REQUIRE_MFA  when "true", an admin without MFA can sign in but can do nothing except enroll.
const mfaKey = () => process.env.ADMIN_MFA_KEY || '';
const mfaRequired = () => process.env.ADMIN_REQUIRE_MFA === 'true';
const CHALLENGE_MS = 5 * 60 * 1000, CHALLENGE_ATTEMPTS = 5, RECOVERY_CODES = 8;
const newRecoveryCode = () => { const s = base32Encode(randomBytes(7)).slice(0, 10).toLowerCase(); return s.slice(0, 5) + '-' + s.slice(5); };
const recoveryHash = c => sha('usam-recovery:' + String(c).toLowerCase().replace(/[^a-z0-9]/g, ''));
const mfaUnavailable = () => Object.assign(Error('MFA is not configured on this server (set ADMIN_MFA_KEY).'), {status: 503});

// Pure helper used by the API and by the CLI bootstrap script.
export async function buildAdmin({email, name, role, password, createdBy = null}) {
  email = clean(email, 120).toLowerCase(); name = clean(name, 80);
  if (!EMAIL_RE.test(email)) throw Object.assign(Error('A valid email is required.'), {status: 400});
  if (name.length < 2) throw Object.assign(Error('Name must be at least 2 characters.'), {status: 400});
  if (!isRole(role)) throw Object.assign(Error('Unknown role.'), {status: 400});
  if (!validPassword(password)) throw Object.assign(Error('Password must be 12-128 characters.'), {status: 400});
  return {id: randomUUID(), email, name, role, status: 'active', password: await passwordHash(password), createdAt: nowIso(), createdBy};
}

const needle = req => clean(req.query.q, 100);
const paging = req => ({page: req.query.page, pageSize: req.query.pageSize});
const reasonOf = req => { const r = clean(req.body?.reason, 500); if (r.length < 5) throw Object.assign(Error('A reason of at least 5 characters is required for this action.'), {status: 400, needReason: true}); return r; };
const httpError = (status, error) => Object.assign(Error(error), {status});

// ---- Step-up and second approver (A-1) ----
// A sensitive route needs a password re-entered within STEP_UP_MS (stored as step_up_at on the admin session).
// Refunds and administrator role/status changes also need a second administrator to approve the stored request.
const stepUpMs = () => Number(process.env.ADMIN_STEP_UP_MS || 5 * 60 * 1000); // env only so tests can make it expire fast
const STEP_UP_ATTEMPTS = 5, APPROVAL_TTL_MS = 24 * 3600 * 1000;
const exportLimit = () => Number(process.env.EXPORT_LIMIT_PER_HOUR) > 0 ? Number(process.env.EXPORT_LIMIT_PER_HOUR) : 10; // env only so tests can use a small number
export const STEP_UP_MESSAGE = 'Please re-enter your password to continue with this sensitive action.';
// The permission that decides each approval kind; the approvals screen and the inbox approvals count both use it.
export const APPROVAL_PERM = {refund: 'orders.write', admin_update: 'admins.write'};
const stepUp = (req, res, next) => {
  if (req.adminSession?.stepUpAt > Date.now() - stepUpMs()) return next();
  res.status(403).json({error: STEP_UP_MESSAGE, stepUp: true});
};

export function adminRouter(customer, {leadsFile, integrations = () => ({}), configFindings = () => [], engines = createEngineRegistry(), aiSwitch = null, spendStop = null, aiConfigured = () => false, stage3 = null} = {}) {
  const router = express.Router();
  const {repo} = customer;
  const control = stage3 || createStage3(repo);
  const db = () => customer.db();
  const audit = (q, input) => repo.audit.append(q, input);
  const actorOf = req => req.admin.legacy ? {type: 'legacy-token'} : {type: 'admin', id: req.admin.id, role: req.admin.role};
  const fail = (res, e) => res.status(e.status || 500).json({error: e.status ? e.message : 'Unexpected server error.', ...(e.needReason && {needReason: true}), ...(e.stepUp && {stepUp: true})});

  function readCookie(req) {
    const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
    return raw && /^[a-f0-9]{64}$/.test(raw) ? raw : null;
  }
  // Only fully authenticated sessions grant access. An MFA challenge session (stage 'mfa') never does.
  async function currentAdmin(req, q) {
    const raw = readCookie(req);
    if (!raw) return null;
    const now = Date.now(), s = await repo.adminSessions.byHash(q, sha(raw));
    if (!s || s.stage !== 'full' || s.expires <= now || s.lastSeen <= now - idleMs()) return null;
    const admin = await repo.admins.byId(q, s.adminId);
    return admin?.status === 'active' ? {admin, session: s} : null;
  }
  // Creates a full session under a fresh token. Runs inside the caller's transaction.
  async function issueFullSession(q, req, admin, now) {
    // fail closed: a stored role that is not a role (an old or a bad value) never gets a session (login and MFA)
    if (!isRole(admin.role)) throw httpError(403, NO_ROLE_MESSAGE);
    const token = randomBytes(32).toString('hex');
    await repo.adminSessions.purge(q, now, idleMs());
    await repo.adminSessions.create(q, {id: randomUUID(), hash: sha(token), adminId: admin.id, stage: 'full', createdAt: now, lastSeen: now, expires: now + sessionMs(), device: clean(req.get('user-agent') || 'Browser', 120)});
    await repo.admins.update(q, admin.id, {lastLoginAt: nowIso()});
    return token;
  }
  // deployment: for the console's environment bar (ADM-5). APP_ENV names the copy (e.g. staging); else NODE_ENV.
  // modules (ADM-8): the console sections that work in this router (all their routes registered) and that the role may open.
  const sessionPayload = admin => ({admin: publicAdmin(admin), permissions: isRole(admin.role) ? ROLES[admin.role].permissions : [], mfaEnrollmentRequired: mfaRequired() && !admin.mfa?.enabled,
    modules: workingModules(routerRoutes(router), p => can(admin.role, p)),
    deployment: {environment: environmentName(process.env).slice(0, 20), origin: siteOrigin()}});
  // Only scheme, host and port of SITE_ORIGIN (never a path, query or credentials); null when it is not a valid URL.
  const siteOrigin = () => { try { return process.env.SITE_ORIGIN ? new URL(process.env.SITE_ORIGIN).origin : null; } catch { return null; } };
  function setCookie(req, res, token, maxAgeMs) {
    const secure = req.secure || process.env.NODE_ENV === 'production';
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAgeMs / 1000)}${secure ? '; Secure' : ''}`);
  }

  // Authorization middleware. Every admin route goes through this with the permission it requires.
  // allowUnenrolled: routes an admin may use before enrolling MFA when ADMIN_REQUIRE_MFA=true
  // (session info, password change, MFA enrollment). Everything else is blocked until MFA is on.
  const requireAdmin = (perm, {allowUnenrolled = false} = {}) => async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const bearer = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const legacyToken = String(process.env.ADMIN_ACCESS_TOKEN || '');
      if (bearer && process.env.ADMIN_LEGACY_TOKEN === 'true' && legacyToken.length >= 32 && same(bearer, legacyToken)) {
        if (req.method !== 'GET' || !can('viewer', perm)) return res.status(403).json({error: 'The legacy token is read-only. Sign in with an administrator account.'});
        req.admin = {id: 'legacy-token', name: 'Legacy token', role: 'viewer', legacy: true};
        await (await db()).tx(q => audit(q, {event: 'admin_legacy_token_used', actor: {type: 'legacy-token'}, meta: {path: req.path}}));
        return next();
      }
      const d = await db();
      const found = await currentAdmin(req, d);
      if (!found) return res.status(401).json({error: 'Administrator sign-in required.'});
      // fail closed: a session whose administrator has a stored role that is not a role can do nothing
      if (!isRole(found.admin.role)) return res.status(403).json({error: NO_ROLE_MESSAGE, noRole: true});
      if (mfaRequired() && !found.admin.mfa?.enabled && !allowUnenrolled) return res.status(403).json({error: 'Two-factor authentication must be enabled before using the console.', mfaEnrollmentRequired: true});
      if (perm && !can(found.admin.role, perm)) {
        await d.tx(q => audit(q, {event: 'admin_permission_denied', actor: {type: 'admin', id: found.admin.id, role: found.admin.role}, meta: {permission: perm, method: req.method, path: req.path}}));
        return res.status(403).json({error: DENIED_MESSAGE});
      }
      req.admin = found.admin; req.adminSession = found.session;
      if (Date.now() - found.session.lastSeen > 60000) await repo.adminSessions.touch(d, found.session.id, Date.now());
      next();
    } catch (e) { fail(res, e); }
  };

  // ---------------- Authentication ----------------
  router.post('/admin/auth/login', customer.adminThrottle, async (req, res) => {
    const email = clean(req.body?.email, 120).toLowerCase(), password = String(req.body?.password || '');
    try {
      const d = await db();
      const admin = await repo.admins.byEmail(d, email);
      const valid = admin ? await checkPassword(password, admin.password, ADMIN_HASH) : await dummyCheck(password, ADMIN_HASH);
      if (!admin || !valid || admin.status !== 'active') {
        await d.tx(q => audit(q, {event: 'admin_login_failed', actor: admin ? {type: 'admin', id: admin.id} : null, meta: {emailHash: sha(email).slice(0, 16), reason: !admin ? 'unknown' : !valid ? 'password' : 'disabled'}}));
        return res.status(401).json({error: 'Incorrect email or password.'});
      }
      // the password was right, but the stored role is not a role: no MFA challenge and no session (fail closed)
      if (!isRole(admin.role)) {
        await d.tx(q => audit(q, {event: 'admin_login_failed', actor: {type: 'admin', id: admin.id}, meta: {emailHash: sha(email).slice(0, 16), reason: 'unknown_role'}}));
        return res.status(403).json({error: NO_ROLE_MESSAGE, noRole: true});
      }
      const now = Date.now();
      if (admin.mfa?.enabled) {
        // Password is correct but MFA is on: issue a short-lived challenge session that grants nothing.
        const challenge = randomBytes(32).toString('hex');
        await d.tx(async q => {
          await repo.adminSessions.create(q, {id: randomUUID(), hash: sha(challenge), adminId: admin.id, stage: 'mfa', attempts: 0, createdAt: now, lastSeen: now, expires: now + CHALLENGE_MS});
          await audit(q, {event: 'admin_login_mfa_challenge', actor: {type: 'admin', id: admin.id}});
        });
        setCookie(req, res, challenge, CHALLENGE_MS);
        return res.json({mfaRequired: true});
      }
      const token = await d.tx(async q => {
        const t = await issueFullSession(q, req, admin, now);
        await audit(q, {event: 'admin_login', actor: {type: 'admin', id: admin.id, role: admin.role}, meta: {mfa: 'none'}});
        return t;
      });
      setCookie(req, res, token, sessionMs());
      res.json(sessionPayload(admin));
    } catch (e) { fail(res, e); }
  });

  // Second sign-in step: an authenticator code (or a one-time recovery code) upgrades the challenge to a full
  // session under a NEW token. Max CHALLENGE_ATTEMPTS tries per challenge; codes cannot be replayed.
  router.post('/admin/auth/mfa', customer.adminThrottle, async (req, res) => {
    try {
      const code = String(req.body?.code || ''), recovery = String(req.body?.recoveryCode || '');
      if (!mfaKey()) throw mfaUnavailable();
      const raw = readCookie(req);
      const outcome = await (await db()).tx(async q => {
        const s = raw && await repo.adminSessions.byHash(q, sha(raw), {lock: true});
        const a = s && s.stage === 'mfa' && s.expires > Date.now() && await repo.admins.byId(q, s.adminId, {lock: true});
        if (!a || a.status !== 'active' || !a.mfa?.enabled) return {status: 401, error: 'Sign-in expired. Enter your email and password again.'};
        const attempts = (s.attempts || 0) + 1;
        let method = null, mfa = a.mfa;
        const second = secondFactor(mfa, {code, recovery});
        if (second) { method = second.method; mfa = second.mfa; }
        if (!method) {
          const exhausted = attempts >= CHALLENGE_ATTEMPTS;
          if (exhausted) await repo.adminSessions.remove(q, s.id); else await repo.adminSessions.setAttempts(q, s.id, attempts);
          await audit(q, {event: 'admin_mfa_failed', actor: {type: 'admin', id: a.id}, meta: {attempt: attempts, exhausted, kind: recovery ? 'recovery' : 'totp'}});
          return {status: 401, error: exhausted ? 'Too many incorrect codes. Sign in again.' : 'Incorrect code.', restart: exhausted};
        }
        await repo.admins.update(q, a.id, {mfa});
        await repo.adminSessions.remove(q, s.id);
        const token = await issueFullSession(q, req, a, Date.now());
        const left = (mfa.recovery || []).filter(r => !r.usedAt).length;
        await audit(q, {event: 'admin_login', actor: {type: 'admin', id: a.id, role: a.role}, meta: {mfa: method, ...(method === 'recovery' ? {recoveryCodesLeft: left} : {})}});
        return {status: 200, token, admin: {...a, mfa}, left, method};
      });
      if (outcome.status !== 200) return res.status(outcome.status).json({error: outcome.error, restart: !!outcome.restart});
      setCookie(req, res, outcome.token, sessionMs());
      res.json({...sessionPayload(outcome.admin), ...(outcome.method === 'recovery' ? {recoveryCodesLeft: outcome.left} : {})});
    } catch (e) { fail(res, e); }
  });

  // ---------------- MFA enrollment ----------------
  router.post('/admin/mfa/setup', requireAdmin(null, {allowUnenrolled: true}), async (req, res) => {
    try {
      if (req.admin.legacy) return res.status(403).json({error: 'Not available for the legacy token.'});
      if (!mfaKey()) throw mfaUnavailable();
      if (req.admin.mfa?.enabled) return res.status(409).json({error: 'Two-factor authentication is already enabled.'});
      const secret = newSecret();
      await repo.admins.update(await db(), req.admin.id, {mfa: {enabled: false, pending: sealSecret(secret, mfaKey()), pendingAt: Date.now()}});
      // The secret is shown once so the admin can add it to an authenticator app; only the sealed form is stored.
      res.json({secret, otpauthUri: otpauthUri({secret, account: req.admin.email})});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/mfa/enable', requireAdmin(null, {allowUnenrolled: true}), async (req, res) => {
    try {
      if (!mfaKey()) throw mfaUnavailable();
      const codes = Array.from({length: RECOVERY_CODES}, newRecoveryCode);
      const outcome = await (await db()).tx(async q => {
        const a = await repo.admins.byId(q, req.admin.id, {lock: true});
        if (a.mfa?.enabled) return {status: 409, error: 'Two-factor authentication is already enabled.'};
        if (!a.mfa?.pending || Date.now() - a.mfa.pendingAt > 15 * 60 * 1000) return {status: 409, error: 'Start setup again (the setup key expired after 15 minutes).'};
        const v = verifyTotp(openSecret(a.mfa.pending, mfaKey()), req.body?.code);
        if (!v.ok) return {status: 400, error: 'Incorrect code. Check the time on your phone and try again.'};
        await repo.admins.update(q, a.id, {mfa: {enabled: true, secret: a.mfa.pending, enabledAt: nowIso(), lastStep: v.step, recovery: codes.map(c => ({hash: recoveryHash(c)}))}});
        // Other sessions were authenticated without MFA: end them, keep the current one.
        await repo.adminSessions.removeForAdmin(q, a.id, req.adminSession.id);
        await audit(q, {event: 'admin_mfa_enabled', actor: {type: 'admin', id: a.id, role: a.role}});
        return {status: 200};
      });
      if (outcome.status !== 200) return res.status(outcome.status).json({error: outcome.error});
      res.json({ok: true, recoveryCodes: codes, message: 'Two-factor authentication is on. Store these recovery codes somewhere safe; each works once and they are not shown again.'});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/mfa/disable', requireAdmin(null, {allowUnenrolled: true}), async (req, res) => {
    try {
      if (!mfaKey()) throw mfaUnavailable();
      if (!req.admin.mfa?.enabled) return res.status(409).json({error: 'Two-factor authentication is not enabled.'});
      if (!await checkPassword(String(req.body?.password || ''), req.admin.password, ADMIN_HASH)) return res.status(403).json({error: 'Password is incorrect.'});
      const ok = await (await db()).tx(async q => {
        const a = await repo.admins.byId(q, req.admin.id, {lock: true});
        const v = verifyTotp(openSecret(a.mfa.secret, mfaKey()), req.body?.code, {lastStep: a.mfa.lastStep ?? -1});
        if (!v.ok) return false;
        await repo.admins.update(q, a.id, {mfa: null});
        await audit(q, {event: 'admin_mfa_disabled', actor: {type: 'admin', id: a.id, role: a.role}});
        return true;
      });
      if (!ok) return res.status(400).json({error: 'Incorrect code.'});
      res.json({ok: true, mfaEnrollmentRequired: mfaRequired()});
    } catch (e) { fail(res, e); }
  });

  router.post('/admin/auth/logout', async (req, res) => {
    try {
      const raw = readCookie(req);
      if (raw) await (await db()).tx(async q => { const s = await repo.adminSessions.removeByHash(q, sha(raw)); if (s) await audit(q, {event: 'admin_logout', actor: {type: 'admin', id: s.adminId}}); });
    } catch {}
    setCookie(req, res, '', 0);
    res.json({ok: true});
  });

  router.get('/admin/auth/me', requireAdmin(null, {allowUnenrolled: true}), (req, res) => {
    if (req.admin.legacy) return res.json({admin: {id: 'legacy-token', name: 'Legacy token', role: 'viewer'}, permissions: ROLES.viewer.permissions, legacy: true});
    res.json({...sessionPayload(req.admin), idleTimeoutMs: idleMs(), sessionExpiresAt: req.adminSession.expires, mfaAvailable: !!mfaKey(), recoveryCodesLeft: req.admin.mfa?.enabled ? (req.admin.mfa.recovery || []).filter(r => !r.usedAt).length : null});
  });

  router.post('/admin/auth/password', requireAdmin(null, {allowUnenrolled: true}), async (req, res) => {
    try {
      if (req.admin.legacy) return res.status(403).json({error: 'Not available for the legacy token.'});
      const current = String(req.body?.currentPassword || ''), next = String(req.body?.newPassword || '');
      if (!await checkPassword(current, req.admin.password, ADMIN_HASH)) return res.status(403).json({error: 'Current password is incorrect.'});
      if (!validPassword(next) || next === current) return res.status(400).json({error: 'New password must be 12-128 characters and different from the current one.'});
      const digest = await passwordHash(next);
      await (await db()).tx(async q => {
        await repo.admins.update(q, req.admin.id, {password: digest});
        await repo.adminSessions.removeForAdmin(q, req.admin.id, req.adminSession.id);
        await audit(q, {event: 'admin_password_changed', actor: actorOf(req)});
      });
      res.json({ok: true, message: 'Password changed. Other administrator sessions were signed out.'});
    } catch (e) { fail(res, e); }
  });

  // One second-factor entry: an authenticator code, or an unused recovery code. Returns {method, mfa} with the used code
  // marked (the TOTP step is remembered so the same code cannot be used twice), or null when it is wrong.
  function secondFactor(mfa, {code, recovery}) {
    if (recovery) {
      const h = recoveryHash(recovery), rc = (mfa.recovery || []).find(r => r.hash === h && !r.usedAt);
      return rc ? {method: 'recovery', mfa: {...mfa, recovery: mfa.recovery.map(r => r === rc ? {...r, usedAt: nowIso()} : r)}} : null;
    }
    const v = verifyTotp(openSecret(mfa.secret, mfaKey()), code, {lastStep: mfa.lastStep ?? -1});
    return v.ok ? {method: 'totp', mfa: {...mfa, lastStep: v.step}} : null;
  }
  // Does a step-up need the authenticator code as well? Yes when this administrator has MFA on and the server can open
  // the secret (D29, security review L2: a stolen session plus a phished password must not be enough). ADMIN_STEP_UP_CODE=off
  // turns the extra code off.
  const stepUpNeedsCode = admin => !!admin?.mfa?.enabled && !!mfaKey() && process.env.ADMIN_STEP_UP_CODE !== 'off';
  // Re-enter the password to unlock sensitive actions for STEP_UP_MS. Wrong passwords count on the session;
  // after STEP_UP_ATTEMPTS the session is ended and the administrator must sign in again.
  router.post('/admin/auth/step-up', customer.adminThrottle, requireAdmin(null), async (req, res) => {
    try {
      const password = String(req.body?.password || ''), code = String(req.body?.code || ''), recovery = String(req.body?.recoveryCode || '');
      if (!password) return res.status(400).json({error: 'Enter your password.'});
      const needsCode = stepUpNeedsCode(req.admin);
      if (needsCode && !code && !recovery) return res.status(400).json({error: 'Enter your password and the code from your authenticator app.', needCode: true});
      const out = await (await db()).tx(async q => {
        // The administrator row is locked: two step-ups with the same authenticator code take turns (the second is a replay).
        const a = needsCode ? await repo.admins.byId(q, req.admin.id, {lock: true}) : req.admin;
        // the account was removed, or its MFA reset, since the request began: nothing is unlocked
        if (!a || a.status !== 'active' || (needsCode && !a.mfa?.enabled)) return {status: 401, error: 'Sign in again.'};
        const ok = await checkPassword(password, a.password, ADMIN_HASH);
        const second = ok && needsCode ? secondFactor(a.mfa, {code, recovery}) : null;
        if (ok && (!needsCode || second)) {
          if (second) await repo.admins.update(q, a.id, {mfa: second.mfa});
          await repo.adminSessions.setStepUp(q, req.adminSession.id, Date.now());
          await audit(q, {event: 'admin_step_up', actor: actorOf(req), meta: needsCode ? {mfa: second.method} : {}});
          return {status: 200};
        }
        const attempts = await repo.adminSessions.bumpAttempts(q, req.adminSession.id), exhausted = attempts >= STEP_UP_ATTEMPTS;
        if (exhausted) await repo.adminSessions.remove(q, req.adminSession.id);
        await audit(q, {event: 'admin_step_up_failed', actor: actorOf(req), meta: {attempt: attempts, exhausted, ...(needsCode && ok ? {factor: 'second'} : {})}});
        // The answer does not say which of the two was wrong.
        const wrong = needsCode ? 'Password or code is incorrect.' : 'Password is incorrect.';
        return {status: exhausted ? 401 : 403, error: exhausted ? 'Too many incorrect attempts. Sign in again.' : wrong};
      });
      if (out.status !== 200) return res.status(out.status).json({error: out.error});
      res.json({ok: true, validForMs: stepUpMs(), expiresAt: Date.now() + stepUpMs()});
    } catch (e) { fail(res, e); }
  });

  // ---------------- Overview ----------------
  // ADM-9: dashboard.read opens the overview, but each figure also needs the permission of its own data. A figure the
  // role may not read is left out (not sent as 0), and the screen hides that card.
  router.get('/admin/overview', requireAdmin('dashboard.read'), async (req, res) => {
    try { res.json({...allowedFields(req.admin.role, await repo.overview(await db()), OVERVIEW_NEEDS), integrations: integrations(), configWarnings: configFindings()}); } catch (e) { fail(res, e); }
  });

  // ADM-10: daily KPIs with definition, period, source and last update (server/kpis.js). ADM-9: only the KPIs the
  // role may read are returned (KPI_NEEDS).
  router.get('/admin/kpis', requireAdmin('dashboard.read'), async (req, res) => {
    try {
      const r = await kpiReport({db, repo, days: req.query.days});
      res.json({...r, kpis: r.kpis.filter(k => can(req.admin.role, KPI_NEEDS[k.id]))});
    } catch (e) { fail(res, e); }
  });

  // ADM-14 price book (server/prices.js): the prices in force and the history. A change is a new row with an
  // effective date; it needs prices.write (owner only by default), a recent step-up, a reason, and is audited.
  router.get('/admin/prices', requireAdmin('orders.read'), async (_req, res) => {
    try {
      const d = await db(), {rows, all} = await currentPrices(d, repo);
      res.json({currency: 'EGP', unit: 'minor (piastres): 30000 = EGP 300', current: rows, all, history: await repo.priceBook.history(d), ...await plansView(d)});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/prices', requireAdmin('prices.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), p = parsePriceChange(req.body);
      const out = await (await db()).tx(async q => {
        const before = (await currentPrices(q, repo)).all.find(r => r.plan === p.plan && r.term === p.term && r.currency === p.currency) || null;
        const row = {id: randomUUID(), ...p, createdBy: req.admin.id, reason};
        await repo.priceBook.add(q, row);
        await audit(q, {event: 'price_changed', actor: actorOf(req), target: {type: 'price', id: `${p.plan}/${p.term}/${p.currency}`},
          meta: {reason, before: before && {amountMinor: before.amountMinor, effectiveFrom: before.effectiveFrom}, after: {amountMinor: p.amountMinor, effectiveFrom: p.effectiveFrom}}});
        return row;
      });
      res.status(201).json({price: out});
    } catch (e) { if (isUniqueViolation(e)) return res.status(409).json({error: 'A price for this plan and term already starts at that time.'}); fail(res, e); }
  });

  // Steps 1.2 and 1.3: plans, currencies and taxes in the same screen. A catalog save is a new version; old ones stay.
  const plansView = async d => {
    const versions = await loadCatalog(d), now = Date.now();
    const learners = Object.fromEntries((await d.query('SELECT plan, count(*)::int AS n FROM entitlements WHERE language = $1 AND expires_at > $2 GROUP BY plan', ['English', now])).rows.map(r => [r.plan, Number(r.n)]));
    const {currencies} = await fxState(d), alert = await repo.meta.get(d, FX_ALERT);
    return {catalog: {on: catalogOn(), current: currentVersion(now), versions, learners, features: featureList()},
      products: Object.entries(PRODUCTS).map(([id, p]) => ({id, name: p.name})), multiCurrency: multiCurrencyOn(), prices2026: PRICES_2026, roundings: ROUNDINGS,
      currencies: currencies.map(c => ({...c, moved: !!alert?.refused?.includes(c.code)})), attribution: ATTRIBUTION,
      taxes: (await d.query('SELECT country, percent, included, enabled FROM tax_rates ORDER BY country')).rows.map(r => ({...r, percent: Number(r.percent)}))};
  };
  const sameDoc = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
  async function newVersion(req, doc, effectiveFrom, extra = {}) {
    const reason = reasonOf(req);
    const v = await (await db()).tx(async q => {
      await loadCatalog(q);
      const before = currentVersion(), row = await saveCatalog(q, {doc, effectiveFrom, by: req.admin.id, reason});
      await audit(q, {event: 'plan_catalog_saved', actor: actorOf(req), target: {type: 'plan_catalog', id: String(row.version)}, meta: {reason, before: before.version, after: row.version, doc: sameDoc(doc), effectiveFrom, ...extra}});
      return row;
    });
    await loadCatalog(await db()); // this instance follows at once; the others within RELOAD_MS
    return v;
  }
  router.post('/admin/plans', requireAdmin('prices.write'), stepUp, async (req, res) => {
    try { res.status(201).json({version: await newVersion(req, req.body?.doc, startDate(req.body?.effectiveFrom))}); } catch (e) { fail(res, e); }
  });
  router.post('/admin/plans/:version/restore', requireAdmin('prices.write'), stepUp, async (req, res) => {
    try {
      const n = Number(req.params.version), old = n === 0 ? {doc: DEFAULT_CATALOG} : (await loadCatalog(await db())).find(v => v.version === n);
      if (!old) throw httpError(404, 'That version does not exist.');
      res.status(201).json({version: await newVersion(req, old.doc, startDate(), {restored: n})});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/prices/2026', requireAdmin('prices.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), effectiveFrom = startDate(req.body?.effectiveFrom);
      const added = await (await db()).tx(async q => {
        const now = (await currentPrices(q, repo, effectiveFrom)).all, list = PRICES_2026.filter(p => !now.some(r => r.plan === p.plan && r.term === p.term && r.currency === p.currency && r.amountMinor === p.amountMinor));
        for (const p of list) await repo.priceBook.add(q, {id: randomUUID(), ...p, effectiveFrom, createdBy: req.admin.id, reason});
        if (list.length) await audit(q, {event: 'price_changed', actor: actorOf(req), target: {type: 'price', id: '2026'}, meta: {reason, effectiveFrom, prices: list}});
        return list.length;
      });
      res.status(201).json({ok: true, added});
    } catch (e) { if (isUniqueViolation(e)) return res.status(409).json({error: 'A price for one of these plans already starts at that time.'}); fail(res, e); }
  });
  router.post('/admin/currencies/:code', requireAdmin('prices.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), code = clean(req.params.code, 3);
      await (await db()).tx(async q => {
        const before = (await fxState(q)).currencies.find(c => c.code === code), after = parseCurrency(code, req.body || {}, before), pickOf = c => ({enabled: c.enabled, charge: c.charge, rounding: c.rounding, manualRate: c.manualRate});
        await q.query('UPDATE currencies SET enabled = $2, charge = $3, rounding = $4, manual_rate = $5, updated_by = $6, updated_at = now() WHERE code = $1', [code, after.enabled, after.charge, after.rounding, after.manualRate, req.admin.id]);
        await audit(q, {event: 'currency_changed', actor: actorOf(req), target: {type: 'currency', id: code}, meta: {reason, before: pickOf(before), after: pickOf(after)}});
      });
      res.json({ok: true});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/taxes/:country', requireAdmin('prices.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), country = clean(req.params.country, 2).toUpperCase(), percent = Number(req.body?.percent), {included, enabled} = req.body || {};
      if (!/^[A-Z]{2}$/.test(country) || !(percent >= 0 && percent <= 50) || typeof included !== 'boolean' || typeof enabled !== 'boolean') throw httpError(400, 'Send a country code, a percent from 0 to 50, and included and enabled as true or false.');
      await (await db()).tx(async q => {
        await q.query('INSERT INTO tax_rates (country, percent, included, enabled) VALUES ($1,$2,$3,$4) ON CONFLICT (country) DO UPDATE SET percent = EXCLUDED.percent, included = EXCLUDED.included, enabled = EXCLUDED.enabled', [country, percent, included, enabled]);
        await audit(q, {event: 'tax_changed', actor: actorOf(req), target: {type: 'tax', id: country}, meta: {reason, percent, included, enabled}});
      });
      res.json({ok: true});
    } catch (e) { fail(res, e); }
  });

  // ADM-12: learning-quality report, aggregates only, small counts hidden (server/quality.js).
  router.get('/admin/learning-quality', requireAdmin('users.read'), async (req, res) => {
    try { res.json(await qualityReport({db, repo, days: req.query.days})); } catch (e) { fail(res, e); }
  });

  // ADM-20 CSV export (server/exports.js): data.export plus the dataset's own read permission, a recent step-up and
  // a reason. The audit row is written in the same transaction as the read, so no file leaves without its record.
  // The CSV comes back inside JSON so the console's password and reason dialog works as for every other action.
  router.post('/admin/export/:dataset', requireAdmin('data.export'), stepUp, async (req, res) => {
    try {
      const id = String(req.params.dataset || '');
      if (!isDataset(id)) throw httpError(404, 'Unknown export.');
      if (!can(req.admin.role, DATASETS[id].perm)) throw httpError(403, DENIED_MESSAGE);
      const reason = reasonOf(req);
      // A real administrator session is needed to use up a step-up. The legacy read-only token has none (and requireAdmin
      // already answered 403 for it before this point); this keeps that true if the order of checks ever changes.
      if (!req.adminSession?.id || req.admin.legacy) throw httpError(403, DENIED_MESSAGE);
      const out = await (await db()).tx(async q => {
        // FIRST statement: one lock per administrator (as INBOX_LOCK for the inbox), so the count, the export and the audit
        // row of one administrator are serialised even when they use two sessions, each with its own step-up. The lock
        // is released when the transaction ends.
        await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['export:' + req.admin.id]);
        // One download per password re-entry: the step-up is used up here, in the same transaction as the read and the
        // audit row (an error below rolls it back, so a refused try does not cost the step-up). Two requests sharing one
        // step-up take turns on the session row; the second finds it cleared and gets the step-up error.
        if (!await repo.adminSessions.consumeStepUp(q, req.adminSession.id, Date.now() - stepUpMs())) throw Object.assign(httpError(403, STEP_UP_MESSAGE), {stepUp: true});
        // at most EXPORT_LIMIT downloads per administrator per hour (counted from the audit log), then 429
        if (await repo.exportsSince(q, req.admin.id, new Date(Date.now() - 3600000).toISOString()) >= exportLimit()) throw httpError(429, `Export limit reached: at most ${exportLimit()} downloads per hour. Try again later.`);
        const file = await buildExport(q, id);
        await audit(q, {event: 'data_exported', actor: actorOf(req), target: {type: 'export', id}, meta: {reason, rows: file.rows, truncated: file.truncated, sha256: file.sha256, filename: file.filename}});
        return file;
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(out);
    } catch (e) { fail(res, e); }
  });

  // ADM-19 win-back list and draft (server/winback.js). Sending is OFF and there is no send route. Viewing needs
  // users.read; saving the draft needs users.write and a reason; approving needs users.write, a step-up, a reason,
  // the version that was read, and must be a different administrator from the one who last edited it.
  // Every read of the list writes one audit row (who, role, how many were eligible, how many rows were shown, whether
  // the list was cut): no learner id or other personal data. The eligible count is the one the viewer saw, so a hidden
  // small count ("<5") stays hidden in the audit log too (eligible null, eligibleHidden true). The audit row is
  // written before the answer is sent, so a failed audit means no list.
  router.get('/admin/winback', requireAdmin('users.read'), async (req, res) => {
    try {
      const report = await winbackReport({db, repo}), eligible = report.counts.eligible;
      await (await db()).tx(q => audit(q, {event: 'winback_list_viewed', actor: actorOf(req), target: {type: 'setting', id: 'winback'},
        meta: {eligible: eligible.suppressed ? null : eligible.value, eligibleHidden: !!eligible.suppressed, listLength: report.items.length, truncated: !!report.listTruncated}}));
      res.setHeader('Cache-Control', 'no-store');
      res.json(report);
    } catch (e) { fail(res, e); }
  });
  router.put('/admin/winback/draft', requireAdmin('users.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), text = parseDraft(req.body);
      const draft = await (await db()).tx(async q => {
        const before = await repo.lockMeta(q, WINBACK_DRAFT_KEY); // row lock: concurrent saves get versions 1 and 2, never two 1s
        const next = {text, version: (before?.version || 0) + 1, editedBy: req.admin.id, editedByName: req.admin.name, editedAt: nowIso(), approvedBy: null, approvedByName: null, approvedAt: null};
        await repo.meta.set(q, WINBACK_DRAFT_KEY, next);
        await audit(q, {event: 'winback_draft_saved', actor: actorOf(req), target: {type: 'setting', id: WINBACK_DRAFT_KEY}, meta: {reason, version: next.version, length: text.length, hash: draftHash(text), approvalCleared: !!before?.approvedAt}});
        return next;
      });
      res.json({draft: {...draft, approved: false}});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/winback/draft/approve', requireAdmin('users.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const draft = await (await db()).tx(async q => {
        const cur = await repo.lockMeta(q, WINBACK_DRAFT_KEY); // row lock: no save can slip in between this check and the approval
        if (!cur) throw httpError(404, 'There is no draft to approve.');
        // the approver confirms exactly the text they read: version AND the hash of the text, compared under the lock
        if (Number(req.body?.version) !== cur.version || String(req.body?.hash || '') !== draftHash(cur.text)) throw httpError(409, 'The draft changed since you read it. Read it again before approving.');
        if (cur.editedBy === req.admin.id) throw httpError(403, 'A second administrator must approve the draft (not the one who last edited it).');
        const next = {...cur, approvedBy: req.admin.id, approvedByName: req.admin.name, approvedAt: nowIso()};
        await repo.meta.set(q, WINBACK_DRAFT_KEY, next);
        await audit(q, {event: 'winback_draft_approved', actor: actorOf(req), target: {type: 'setting', id: WINBACK_DRAFT_KEY}, meta: {reason, version: cur.version, hash: draftHash(cur.text), editedBy: cur.editedBy}});
        return next;
      });
      res.json({draft: {...draft, approved: true}, sendingEnabled: false});
    } catch (e) { fail(res, e); }
  });

  // ADM-23 landing page text (server/landing.js): content.write, a reason, an audit row in the same transaction.
  // Publishing also needs a recent step-up and the version that was read. Visitors read GET /api/landing-content.
  router.get('/admin/landing', requireAdmin('content.write'), async (_req, res) => {
    try { res.json(landingAdminView(await repo.meta.get(await db(), LANDING_KEY))); } catch (e) { fail(res, e); }
  });
  router.put('/admin/landing/draft', requireAdmin('content.write'), async (req, res) => {
    try {
      const reason = reasonOf(req), content = parseContent(req.body?.content);
      const view = await (await db()).tx(async q => {
        const next = saveDraft(await repo.lockMeta(q, LANDING_KEY), content, req.admin, nowIso()); // row lock: two saves get two version numbers
        await repo.meta.set(q, LANDING_KEY, next);
        await audit(q, {event: 'landing_draft_saved', actor: actorOf(req), target: {type: 'setting', id: LANDING_KEY}, meta: {reason, version: next.draft.version, hash: contentHash(content), blocks: Object.keys(content)}});
        return landingAdminView(next);
      });
      res.json(view);
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/landing/publish', requireAdmin('content.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const view = await (await db()).tx(async q => {
        const before = await repo.lockMeta(q, LANDING_KEY); // row lock: no save can slip in between the version check and the publish
        const next = publishDraft(before, req.body?.version, req.admin, nowIso());
        await repo.meta.set(q, LANDING_KEY, next);
        await audit(q, {event: 'landing_published', actor: actorOf(req), target: {type: 'setting', id: LANDING_KEY}, meta: {reason, version: next.published.version, hash: contentHash(next.published.content), blocks: Object.keys(next.published.content), replaced: landingAdminView(before).published?.version ?? null}});
        return landingAdminView(next);
      });
      res.json(view);
    } catch (e) { fail(res, e); }
  });

  // Way back (server/landing.js): bring the previous published text back, or go back to the built-in text. Both need a step-up,
  // a reason and the version the administrator saw, and both write an audit row in the same transaction.
  router.post('/admin/landing/restore', requireAdmin('content.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const view = await (await db()).tx(async q => {
        const before = await repo.lockMeta(q, LANDING_KEY);
        const next = restorePrevious(before, req.body?.version, req.admin, nowIso());
        await repo.meta.set(q, LANDING_KEY, next);
        await audit(q, {event: 'landing_restored', actor: actorOf(req), target: {type: 'setting', id: LANDING_KEY}, meta: {reason, version: next.published.version, restoredFrom: next.published.restoredFrom, hash: contentHash(next.published.content), replaced: landingAdminView(before).published?.version ?? null}});
        return landingAdminView(next);
      });
      res.json(view);
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/landing/builtin', requireAdmin('content.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const view = await (await db()).tx(async q => {
        const before = await repo.lockMeta(q, LANDING_KEY);
        const next = clearPublished(before, req.body?.version, req.admin, nowIso());
        await repo.meta.set(q, LANDING_KEY, next);
        await audit(q, {event: 'landing_reverted_to_builtin', actor: actorOf(req), target: {type: 'setting', id: LANDING_KEY}, meta: {reason, replaced: next.previous.version, hash: contentHash(next.previous.content)}});
        return landingAdminView(next);
      });
      res.json(view);
    } catch (e) { fail(res, e); }
  });

  // ADM-7: settings and feature flags, read-only (server/settings.js). Values only, never a secret.
  router.get('/admin/settings', requireAdmin('admins.read'), async (_req, res) => {
    try { res.json(await settingsView({db, repo})); } catch (e) { fail(res, e); }
  });

  // Engine registry status (docs/ADMIN_AI_CONTRACT.json $defs.enginesResponse). Health checks are local, parallel, 500 ms each.
  router.get('/admin/engines', requireAdmin('dashboard.read'), enginesHandler(engines));
  // Stage 3 Control Center (server/stage3/admin-routes.js): engines, automation, situations, broadcasts, insights.
  registerControlRoutes(router, {stage3: control, requireAdmin, stepUp, reasonOf, audit, actorOf, fail, db, can});

  router.get('/admin/backup-status', requireAdmin('dashboard.read'), async (_req, res) => {
    try { res.json(await readBackupStatus()); } catch (e) { fail(res, e); }
  });

  // AI usage (E-8): per Cairo day totals and the top learners by estimated cost. Numbers and learner ids only; no message text is stored.
  router.get('/admin/ai-usage', requireAdmin('dashboard.read'), async (req, res) => {
    try {
      const days = Math.min(90, Math.max(1, parseInt(req.query.days, 10) || 30));
      const data = await repo.aiUsage.summary(await db(), {sinceDay: learnerDay(Date.now() - (days - 1) * 86400000), limit: 10});
      const total = data.days.reduce((a, d) => ({calls: a.calls + d.calls, tokensIn: a.tokensIn + d.tokensIn, tokensOut: a.tokensOut + d.tokensOut, costMicroUsd: a.costMicroUsd + d.costMicroUsd}), {calls: 0, tokensIn: 0, tokensOut: 0, costMicroUsd: 0});
      // ADM-13: cost per learner per day, the cap per plan, and who is near today's cap. Ids and numbers only.
      // Near-limit counts successful live calls (ai_usage); the cap itself counts every attempt, so it can bite a little earlier.
      const d = await db(), today = learnerDay(Date.now());
      const perLearnerDay = await repo.aiUsage.perLearnerDay(d, {sinceDay: learnerDay(Date.now() - (days - 1) * 86400000), limit: 200});
      const planCap = id => dailyCap(id, process.env, catalogOn() ? currentVersion().doc.plans.find(p => p.id === id)?.features['coach.daily'] ?? null : null);
      const caps = {essential: planCap('essential'), plus: planCap('plus')};
      const nearLimit = perLearnerDay.filter(r => r.day === today).map(r => { const cap = caps[r.plan === 'plus' ? 'plus' : 'essential']; return {...r, cap}; }).filter(r => r.calls >= nearLimitAt(r.cap));
      const live = aiSwitch ? await aiSwitch.state() : {off: false, at: null, by: null, reason: null};
      if (live.by) live.byLabel = (await repo.admins.byId(d, live.by))?.name || live.by; // who changed it: name, else the id
      // ADM-9: rows per learner (opaque ids) need users.read or ai.write; other roles get caps, totals and live state.
      const perLearner = can(req.admin.role, 'users.read') || can(req.admin.role, 'ai.write') ? {topLearners: data.topLearners, perLearnerDay, nearLimit} : {};
      res.json({windowDays: days, priceConfigured: !!(Number(process.env.AI_PRICE_IN_PER_1K_MICRO) || Number(process.env.AI_PRICE_OUT_PER_1K_MICRO)), costUnit: 'micro-USD (1,000,000 = USD 1); 0 until AI_PRICE_IN_PER_1K_MICRO / AI_PRICE_OUT_PER_1K_MICRO are set', total, days: data.days,
        today, caps, nearLimitPercent: 80, ...perLearner, live: {configured: aiConfigured(), ...live}, spend: spendStop ? await spendStop.state(d) : null, model: process.env.OPENAI_MODEL || 'gpt-4o-mini'});
    } catch (e) { fail(res, e); }
  });

  // ADM-13 kill switch: turns live AI off (or back on) for every learner. Step-up, a reason, and an audit entry.
  router.post('/admin/ai/live', requireAdmin('ai.write'), stepUp, async (req, res) => {
    try {
      if (!aiSwitch) return res.status(503).json({error: 'The AI switch is not available on this server.'});
      if (typeof req.body?.off !== 'boolean') return res.status(400).json({error: 'Send off: true to turn live AI off, or off: false to turn it back on.'});
      const reason = reasonOf(req), off = req.body.off;
      const v = await (await db()).tx(async q => {
        const before = await aiSwitch.state(q);
        const after = await aiSwitch.set(q, {off, by: req.admin.id, reason});
        await audit(q, {event: off ? 'ai_live_turned_off' : 'ai_live_turned_on', actor: actorOf(req), target: {type: 'setting', id: 'ai_live'}, meta: {reason, before: {off: before.off}, after: {off}}});
        return after;
      });
      aiSwitch.forget();
      res.json({live: {configured: aiConfigured(), ...v}});
    } catch (e) { fail(res, e); }
  });

  // ---------------- Inbox (ADM-16, server/alerts.js) ----------------
  // In-app only. Opening the inbox checks every rule, raises or resolves its notification, and lists the ones this
  // role may act on (the permission of the linked section). Acknowledge and snooze need a reason and are audited.
  const visibleRules = role => ALERT_RULES.filter(r => canSeeRule(r, p => can(role, p)));
  const stateOf = (n, now) => n.resolvedAt ? 'resolved' : n.snoozedUntil && Date.parse(n.snoozedUntil) > now ? 'snoozed' : n.ackedAt ? 'acknowledged' : 'open';
  router.get('/admin/notifications', requireAdmin('dashboard.read'), async (req, res) => {
    try {
      const now = Date.now(), at = new Date(now).toISOString(), role = req.admin.role;
      // The backup file and config findings are read BEFORE the lock (file reads must not hold it). Then one
      // transaction, serialized by an advisory lock with a lock timeout, so two consoles opening the inbox at once
      // (one or several instances) never interleave a raise with a resolve, and a stuck holder cannot hang the inbox.
      const backup = await readBackupStatus(), findings = configFindings();
      const {counts, rows} = await (await db()).tx(async q => {
        await q.query("SET LOCAL lock_timeout = '5s'");
        await q.query('SELECT pg_advisory_xact_lock($1)', [INBOX_LOCK]);
        const c = await evaluateRules({q, repo, readBackupStatus: async () => backup, configFindings: () => findings, aiSwitch, now});
        for (const r of ALERT_RULES) {
          if (c[r.id] > 0) await repo.notifications.raise(q, {id: randomUUID(), rule: r.id, severity: r.severity, count: c[r.id], at});
          else await repo.notifications.resolve(q, r.id, at);
        }
        return {counts: c, rows: await repo.notifications.list(q, {rules: visibleRules(role).map(r => r.id)})};
      });
      const rules = visibleRules(role), byId = Object.fromEntries(rules.map(r => [r.id, r]));
      // approvals: only the kinds this role can decide are counted (as the approvals screen shows them). The stored
      // count is the global one, so it is never sent: an open row gets this role's count, a resolved row count null.
      const myApprovals = Object.entries(counts.approvalsByKind || {}).filter(([k]) => Object.hasOwn(APPROVAL_PERM, k) && can(role, APPROVAL_PERM[k])).reduce((a, [, n]) => a + n, 0);
      const items = rows.map(n => ({...n, ...(n.rule === 'approvals' && {count: n.resolvedAt ? null : myApprovals}), state: stateOf(n, now), title: byId[n.rule].title, impact: byId[n.rule].impact, link: byId[n.rule].link, canAct: canActOnRule(byId[n.rule], p => can(role, p))}))
        .filter(n => !(n.rule === 'approvals' && !n.resolvedAt && n.count === 0));
      res.json({items, open: items.filter(n => n.state === 'open').length, rules, snoozeHours: SNOOZE_HOURS});
    } catch (e) { fail(res, e); }
  });
  const inboxAction = (event, apply) => [requireAdmin('dashboard.read'), async (req, res) => {
    try {
      const out = await (await db()).tx(async q => {
        const n = await repo.notifications.byId(q, String(req.params.id).slice(0, 64), {lock: true});
        const rule = n && ALERT_RULES.find(r => r.id === n.rule);
        if (!rule) throw httpError(404, 'Notification not found.');
        // acting needs the write permission of what the alert is about (actPerm), not only seeing it
        if (!canSeeRule(rule, p => can(req.admin.role, p)) || !canActOnRule(rule, p => can(req.admin.role, p))) throw httpError(403, DENIED_MESSAGE);
        const reason = reasonOf(req), meta = await apply(q, n, req, reason);
        await audit(q, {event, actor: actorOf(req), target: {type: 'notification', id: n.id}, meta: {rule: n.rule, reason, ...meta}});
        return repo.notifications.byId(q, n.id);
      });
      res.json({item: {...out, state: stateOf(out, Date.now())}});
    } catch (e) { fail(res, e); }
  }];
  router.post('/admin/notifications/:id/ack', ...inboxAction('notification_acknowledged', async (q, n, req, reason) => {
    await repo.notifications.ack(q, n.id, {by: req.admin.id, reason, at: new Date().toISOString()});
    return {};
  }));
  router.post('/admin/notifications/:id/snooze', ...inboxAction('notification_snoozed', async (q, n, req, reason) => {
    const hours = Number(req.body?.hours);
    if (!SNOOZE_HOURS.includes(hours)) throw httpError(400, `Snooze for ${SNOOZE_HOURS.join(', ')} hours.`);
    const until = new Date(Date.now() + hours * 3600000).toISOString();
    await repo.notifications.snooze(q, n.id, {by: req.admin.id, reason, until});
    return {hours, until};
  }));

  // ---------------- Users ----------------
  const userRow = (u, now = Date.now()) => {
    const e = u.entitlements?.English;
    return {id: u.id, name: u.name, email: u.email, phone: u.phone, createdAt: u.createdAt, emailVerified: !!u.emailVerified, status: u.status || 'active', subscription: e ? {plan: e.plan, expiresAt: e.expiresAt, active: e.expiresAt > now, source: e.source || 'payment'} : null, hasProfile: !!u.profile};
  };
  // ADM-9: how a subscription was paid (payment, manual_payment, manual) is payment detail: it needs orders.read.
  const userRowFor = (u, role) => { const r = userRow(u); if (r.subscription && !can(role, 'orders.read')) delete r.subscription.source; return r; };
  router.get('/admin/users', requireAdmin('users.read'), async (req, res) => {
    try {
      const r = await repo.users.list(await db(), {needle: needle(req), status: clean(req.query.status, 20), verified: clean(req.query.verified, 5), subscription: clean(req.query.subscription, 20), ...paging(req)});
      res.json({...r, items: r.items.map(u => userRowFor(u, req.admin.role))});
    } catch (e) { fail(res, e); }
  });
  router.get('/admin/users/:id', requireAdmin('users.read'), async (req, res) => {
    try {
      const d = await db(), u = await repo.users.byId(d, req.params.id);
      if (!u) return res.status(404).json({error: 'User not found.'});
      const p = {...(u.profile || {}), ...await customer.learning.progress(d, u)}; // server-computed progress
      const due = (p.reviews || []).filter(c => c.due <= Date.now()).length;
      res.json({
        user: userRowFor(u, req.admin.role),
        learning: {level: p.level || null, xp: p.xp || 0, streak: p.streak || 0, sessions: (await repo.learning.history(d, u.id, {pageSize: 1})).total, reviews: (p.reviews || []).length, reviewsDue: due, lastActive: p.lastActive || null, assessedAt: p.assessedAt || null},
        recentActivity: (p.sessions || []).slice(0, 10).map(({id, title, date, xp}) => ({ref: id, title, date, xp})),
        activeSessions: await repo.sessions.countForUser(d, u.id),
        // ADM-9: the order list needs orders.read (a support agent sees the plan and expiry above, not the orders).
        ...can(req.admin.role, 'orders.read') && {orders: (await repo.orders.listForUser(d, u.id)).map(({reference, plan, term, amount, status, createdAt, paidAt, expiresAt}) => ({reference, plan, term, amount, status, createdAt, paidAt, expiresAt}))},
        tickets: (await repo.tickets.listForUser(d, u.id)).map(({reference, subject, status, category, createdAt}) => ({reference, subject, status, category, createdAt})),
      });
    } catch (e) { fail(res, e); }
  });
  // Upgrade 24: one learner's timeline: activities, in-app messages and (with orders.read) orders, newest first.
  router.get('/admin/users/:id/timeline', requireAdmin('users.read'), async (req, res) => {
    try {
      const d = await db(), u = await repo.users.byId(d, req.params.id);
      if (!u) return res.status(404).json({error: 'User not found.'});
      const acts = (await d.query('SELECT created_at, kind, ref, title, xp FROM learning_activities WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [u.id])).rows
        .map(r => ({at: new Date(r.created_at).toISOString(), type: r.kind === 'bonus' ? 'reward' : 'activity', title: r.title, detail: `${r.kind} · ${r.ref} · ${Number(r.xp) || 0} XP`}));
      const msgs = (await d.query('SELECT created_at, source, title, read_at FROM learner_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [u.id])).rows
        .map(r => ({at: new Date(r.created_at).toISOString(), type: 'message', title: r.title, detail: `${String(r.source).startsWith('automation') ? 'automatic' : r.source} · ${r.read_at ? 'read' : 'not read'}`}));
      const orders = can(req.admin.role, 'orders.read') ? (await repo.orders.listForUser(d, u.id)).map(o => ({at: o.createdAt, type: 'order', title: `${o.plan} ${o.term} · ${o.amount} EGP`, detail: `${o.reference} · ${o.status}`})) : [];
      const items = [...acts, ...msgs, ...orders, {at: u.createdAt, type: 'signup', title: 'Account created', detail: ''}]
        .filter(x => x.at).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 150);
      await d.tx(q => audit(q, {event: 'admin_viewed_learner', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {view: 'timeline'}}));
      res.setHeader('Cache-Control', 'no-store');
      res.json({items, ordersHidden: !can(req.admin.role, 'orders.read')});
    } catch (e) { fail(res, e); }
  });
  // Upgrade 22: bulk actions on up to 100 learners. Step-up and a reason, one audit row per learner (status) or one
  // for the whole message. Everything runs in one transaction: either all change or none does.
  // Ids are checked as given (strings of 1-64 characters, at most 100) and sorted, so overlapping bulk runs always
  // lock rows in the same order (no deadlock).
  const bulkIds = req => {
    const raw = req.body?.ids;
    if (!Array.isArray(raw) || !raw.length) throw httpError(400, 'Choose at least one learner.');
    if (raw.length > 100) throw httpError(400, 'At most 100 learners at a time.');
    if (!raw.every(x => typeof x === 'string' && x.length >= 1 && x.length <= 64)) throw httpError(400, 'Each learner id must be text of 1-64 characters.');
    return [...new Set(raw)].sort();
  };
  router.post('/admin/users/bulk/status', requireAdmin('users.write'), stepUp, async (req, res) => {
    try {
      const ids = bulkIds(req), status = clean(req.body?.status, 20), reason = reasonOf(req);
      if (!['active', 'suspended'].includes(status)) throw httpError(400, 'Status must be active or suspended.');
      const changed = await (await db()).tx(async q => {
        let n = 0;
        for (const id of ids) {
          const u = await repo.users.lockById(q, id);
          if (!u) throw httpError(404, `User not found: ${id}. Nothing was changed.`);
          if ((u.status || 'active') === status) continue;
          await repo.users.update(q, u.id, {status});
          if (status === 'suspended') await repo.sessions.removeForUser(q, u.id);
          await audit(q, {event: 'user_status_changed', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {from: u.status || 'active', to: status, reason, bulk: true}});
          n++;
        }
        return n;
      });
      res.json({changed, unchanged: ids.length - changed});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/users/bulk/message', requireAdmin('engines.write'), stepUp, async (req, res) => {
    try {
      const ids = bulkIds(req), reason = reasonOf(req);
      const title = String(req.body?.title || '').trim().slice(0, 100), body = String(req.body?.body || '').trim().slice(0, 600), tone = clean(req.body?.tone, 10) || 'info';
      if (title.length < 3 || body.length < 3) throw httpError(400, 'A message needs a title and a text.');
      if (!['info', 'success', 'warning'].includes(tone)) throw httpError(400, 'tone: info, success or warning.');
      const sent = await (await db()).tx(async q => {
        // Unknown or suspended learners are skipped (reported), unlike the status change, which refuses the batch.
        const found = (await q.query("SELECT id FROM users WHERE id = ANY($1::text[]) AND status = 'active' ORDER BY id", [ids])).rows.map(r => r.id);
        if (found.length) await q.query("INSERT INTO learner_messages (id, user_id, source, title, body, tone) SELECT md5(random()::text || u), u, 'admin', $2, $3, $4 FROM unnest($1::text[]) AS u", [found, title, body, tone]);
        const skipped = ids.filter(id => !found.includes(id));
        await audit(q, {event: 'learner_bulk_message_sent', actor: actorOf(req), target: {type: 'learner_messages', id: 'bulk'}, meta: {reason, title, bodySha256: createHash('sha256').update(body).digest('hex'), recipients: found, skipped}});
        return found.length;
      });
      res.json({sent, skipped: ids.length - sent});
    } catch (e) { fail(res, e); }
  });
  // Shared shape for "act on one learner inside a transaction, audit it, return the updated row".
  const userAction = (perm, fn, {sensitive = false} = {}) => [requireAdmin(perm), ...(sensitive ? [stepUp] : []), async (req, res) => {
    try {
      const out = await (await db()).tx(async q => {
        const u = await repo.users.lockById(q, req.params.id);
        if (!u) throw httpError(404, 'User not found.');
        const extra = await fn(q, u, req);
        return {user: userRow(await repo.users.byId(q, u.id)), ...extra};
      });
      res.json(out);
    } catch (e) { fail(res, e); }
  }];
  router.patch('/admin/users/:id/status', ...userAction('users.write', async (q, u, req) => {
    const status = clean(req.body?.status, 20), reason = reasonOf(req);
    if (!['active', 'suspended'].includes(status)) throw httpError(400, 'Status must be active or suspended.');
    await repo.users.update(q, u.id, {status});
    if (status === 'suspended') await repo.sessions.removeForUser(q, u.id);
    await audit(q, {event: 'user_status_changed', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {from: u.status || 'active', to: status, reason}});
  }, {sensitive: true}));
  router.post('/admin/users/:id/revoke-sessions', ...userAction('users.write', async (q, u, req) => {
    const reason = reasonOf(req), count = await repo.sessions.removeForUser(q, u.id);
    await audit(q, {event: 'user_sessions_revoked', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {count, reason}});
    return {ok: true, revoked: count};
  }));
  router.post('/admin/users/:id/verify-email', ...userAction('users.write', async (q, u, req) => {
    const reason = reasonOf(req);
    await repo.users.update(q, u.id, {emailVerified: true});
    await audit(q, {event: 'user_email_marked_verified', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {reason}});
  }));
  router.post('/admin/users/:id/entitlements', ...userAction('orders.write', async (q, u, req) => {
    const reason = reasonOf(req), plan = clean(req.body?.plan, 20), days = parseInt(req.body?.days, 10);
    if (!planIds().includes(plan) || !(days >= 1 && days <= 400)) throw httpError(400, 'Choose a plan (essential/plus) and 1-400 days.');
    const now = Date.now(), prior = u.entitlements?.English, start = prior?.expiresAt > now ? prior.expiresAt : now;
    const expiresAt = start + days * 86400000;
    await repo.entitlements.set(q, u.id, 'English', {plan, expiresAt, source: 'manual', grantedBy: req.admin.id, grantedAt: nowIso(), catalogVersions: boughtUnder(prior, null, 0, now)});
    await audit(q, {event: 'entitlement_granted', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {language: 'English', plan, days, expiresAt, reason}});
  }, {sensitive: true}));
  // Step 1.6: a gift of coach messages, with a reason.
  router.post('/admin/users/:id/coach-messages', ...userAction('orders.write', async (q, u, req) => {
    const reason = reasonOf(req), amount = Number(req.body?.amount), days = Number(req.body?.days ?? 90);
    if (!allowanceOn()) throw httpError(409, 'Turn on "Coach messages per month" in Go-live first.');
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000 || !Number.isInteger(days) || days < 1 || days > 365) throw httpError(400, 'Give 1 to 10,000 messages, valid 1 to 365 days.');
    await grantGift(q, u.id, amount, days);
    await audit(q, {event: 'coach_messages_given', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {amount, days, reason}});
  }, {sensitive: true}));
  router.delete('/admin/users/:id/entitlements/English', ...userAction('orders.write', async (q, u, req) => {
    const reason = reasonOf(req), had = await repo.entitlements.remove(q, u.id, 'English');
    await audit(q, {event: 'entitlement_revoked', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {language: 'English', existed: had, reason}});
    return {revoked: had};
  }, {sensitive: true}));

  // FEA-5: override a learner's placement level (overall, or one skill of a v2 result). No earlier admin path set a
  // level. The learner's latest result is copied with the new level into a new assessments row of kind
  // 'placement-override' (no migration); the profile level and the learner model read the latest row, so they follow.
  // A reason is required; the audit row holds who, the learner, the old and new level and the reason. The learner can
  // read their own assessments row (history, data export), so it holds only from, to, skill, at and basedOn: never
  // the admin or the reason.
  router.post('/admin/users/:id/placement-level', ...userAction('users.write', async (q, u, req) => {
    // the reason comes from a fixed list (overrideReasonFrom), with a short note only for "other"; a fresh step-up
    // (re-entered password, as for the other sensitive actions) is required
    const why = overrideReasonFrom(req.body);
    if (why.error) throw Object.assign(httpError(400, why.error), {needReason: true});
    const {reason, note = null} = why, level = clean(req.body?.level, 4), skill = req.body?.skill == null || req.body.skill === '' ? null : clean(req.body.skill, 20);
    if (!PLACEMENT_LEVELS.includes(level)) throw httpError(400, 'Choose a level: A1, A2, B1, B2, C1 or C2.');
    if (skill !== null && !PLACEMENT_SKILLS.includes(skill)) throw httpError(400, 'Skill must be Listening, Reading, Grammar or Vocabulary.');
    const latest = await repo.learning.latestAssessment(q, u.id);
    if (!latest) throw httpError(409, 'This learner has no placement result to override.');
    if (skill && latest.result?.version !== 2) throw httpError(409, 'Per-skill levels exist only on placement v2 results.');
    const from = skill ? latest.result.skillLevels?.[skill] ?? null : latest.result?.level ?? null;
    // detail is emptied so the learner model does not count the same answers twice (it reads every row's detail)
    const result = {...structuredClone(latest.result || {}), detail: []};
    if (skill) { result.skillLevels = {...result.skillLevels, [skill]: level}; result.skills = {...result.skills, [skill]: scoreFor(level)}; } else result.level = level;
    const at = nowIso();
    result.override = {skill, from, to: level, at, basedOn: latest.id};
    const row = {id: randomUUID(), userId: u.id, kind: 'placement-override', answers: {}, result, createdAt: at};
    await repo.learning.insertAssessment(q, row);
    await audit(q, {event: 'placement_level_overridden', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {skill, from, to: level, reason, ...(note ? {note} : {}), assessmentId: row.id, basedOn: latest.id}});
    return {placement: {level: result.level ?? null, skillLevels: result.skillLevels ?? null, assessmentId: row.id}};
  }, {sensitive: true}));

  // FEA-11: a manual change to a learner's learning points (not money). Reason from a fixed list, a short note only
  // with 'other', a fresh step-up, and an audit row (who, learner, delta, balance before and after, reason).
  router.post('/admin/users/:id/points', ...userAction('users.write', async (q, u, req) => {
    if (!pointsLedgerEnabled()) throw httpError(409, 'The points ledger is off (POINTS_LEDGER).');
    const m = manualPointsFrom(req.body);
    if (m.error) throw Object.assign(httpError(400, m.error), {needReason: /reason|note/i.test(m.error)});
    const r = await adjustPoints(q, {userId: u.id, delta: m.delta, reason: m.reason, actor: req.admin.legacy ? 'legacy-token' : req.admin.id, day: learnerDay()});
    if (r.error) throw httpError(409, r.error);
    await audit(q, {event: 'points_adjusted', actor: actorOf(req), target: {type: 'user', id: u.id}, meta: {delta: m.delta, before: r.before, after: r.after, reason: m.reason, ...(m.note ? {note: m.note} : {}), rowId: r.id}});
    return {points: {balance: r.after, delta: m.delta}};
  }, {sensitive: true}));

  // FEA-15: revoke or reissue a learner's certificate (users.write, a fresh step-up, a reason from a fixed list with a
  // note only for "other", and an audit row). A revoked number fails verify; a reissue gives a new number.
  const certificateAction = (event, fn) => [requireAdmin('users.write'), stepUp, async (req, res) => {
    try {
      if (!certificatesEnabled()) throw httpError(409, 'Certificates are off (CERTIFICATES).');
      const number = cleanCertificateNumber(req.params.number);
      if (!number) throw httpError(404, 'Certificate not found.');
      const why = certificateReasonFrom(req.body);
      if (why.error) throw Object.assign(httpError(400, why.error), {needReason: true});
      const out = await (await db()).tx(async q => {
        const r = await fn(q, number, why.note ? `${why.reason}: ${why.note}` : why.reason);
        if (r.error) throw httpError(r.status, r.error);
        await audit(q, {event, actor: actorOf(req), target: {type: 'user', id: r.certificate.userId}, meta: {number, reason: why.reason, ...(why.note ? {note: why.note} : {}), ...(r.old ? {newNumber: r.certificate.number} : {})}});
        return {certificate: {number: r.certificate.number, status: r.certificate.status, level: r.certificate.level}, ...(r.old ? {revoked: r.old.number} : {})};
      });
      res.json(out);
    } catch (e) { fail(res, e); }
  }];
  router.post('/admin/certificates/:number/revoke', ...certificateAction('certificate_revoked', revokeCertificate));
  router.post('/admin/certificates/:number/reissue', ...certificateAction('certificate_reissued', reissueCertificate));

  // ---------------- Orders ----------------
  router.get('/admin/orders', requireAdmin('orders.read'), async (req, res) => {
    try {
      const r = await repo.orders.list(await db(), {needle: needle(req), status: clean(req.query.status, 30), plan: clean(req.query.plan, 20), ...paging(req)});
      res.json({...r, items: r.items.map(({intentionId, ...o}) => o)});
    } catch (e) { fail(res, e); }
  });
  // Manual activation after staff independently reconciled the payment (replaces scripts/activate-manual.mjs).
  router.post('/admin/orders/:reference/activate', requireAdmin('orders.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), paymentReference = clean(req.body?.paymentReference, 80);
      if (paymentReference.length < 6) return res.status(400).json({error: 'Enter the verified payment reference (at least 6 characters).'});
      const order = await (await db()).tx(async q => {
        const o = await repo.orders.byRef(q, req.params.reference, {lock: true});
        if (!o) throw httpError(404, 'Order not found.');
        if (o.status !== 'pending_contact') throw httpError(409, `Only orders awaiting manual payment can be activated (this one is ${o.status}).`);
        if (await repo.orders.manualRefUsed(q, paymentReference)) throw httpError(409, 'This payment reference was already used for another order.');
        const u = o.userId && await repo.users.lockById(q, o.userId);
        if (!u) throw httpError(409, 'The customer account no longer exists.');
        const now = Date.now();
        const patch = {status: 'paid', paidAt: new Date(now).toISOString(), manualPaymentReference: paymentReference, activatedBy: req.admin.id};
        try { await repo.orders.update(q, o.reference, patch); }
        catch (e) { if (isUniqueViolation(e)) throw httpError(409, 'This payment reference was already used for another order.'); throw e; }
        patch.expiresAt = await fulfil(q, repo, o, u, 'manual_payment', now);
        await repo.orders.update(q, o.reference, {expiresAt: patch.expiresAt});
        await rewardReferrer(q, u.id, o); // STATUS 4.8 (REFERRALS=on): a free week for the friend who referred this buyer; never blocks the payment
        await audit(q, {event: 'order_manually_activated', actor: actorOf(req), target: {type: 'order', id: o.reference}, meta: {userId: u.id, amount: o.amount, currency: o.currency, paymentReference, expiresAt: patch.expiresAt, reason}});
        return {...o, ...patch};
      });
      res.json({order});
    } catch (e) { fail(res, e); }
  });
  // Records a refund decision and removes the access it paid for. The money itself is returned through the
  // payment provider's merchant dashboard; this endpoint does NOT move money.
  // Needs step-up and a second administrator: this only stores a pending request (202). The refund is recorded
  // when a different administrator with orders.write approves it (POST /admin/approvals/:id/approve).
  router.post('/admin/orders/:reference/refund', requireAdmin('orders.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const approval = await requestApproval(req, {kind: 'refund', target: req.params.reference, reason, check: async q => {
        const o = await repo.orders.byRef(q, req.params.reference);
        if (!o) throw httpError(404, 'Order not found.');
        if (o.status !== 'paid') throw httpError(409, `Only paid orders can be marked refunded (this one is ${o.status}).`);
        return {amount: o.amount};
      }});
      res.status(202).json({pending: true, approval, message: 'Refund request saved. A different administrator must approve it before it takes effect.'});
    } catch (e) { fail(res, e); }
  });
  async function applyRefund(q, reference, {approver, ap}) {
    const o = await repo.orders.byRef(q, reference, {lock: true});
    if (!o) throw httpError(404, 'Order not found.');
    if (o.status !== 'paid') throw httpError(409, `Only paid orders can be marked refunded (this one is ${o.status}).`);
    const revoked = o.userId ? await takeBack(q, repo, o) : false;
    const patch = {status: 'refunded', refundedAt: nowIso(), refundedBy: approver.id};
    await repo.orders.update(q, o.reference, patch);
    await audit(q, {event: 'order_refund_recorded', actor: {type: 'admin', id: approver.id, role: approver.role}, target: {type: 'order', id: o.reference}, meta: {userId: o.userId, amount: o.amount, entitlementRevoked: revoked, reason: ap.reason, requestedBy: ap.requestedBy, approvedBy: approver.id, approvalId: ap.id}});
    return {order: {...o, ...patch}, entitlementRevoked: revoked, notice: 'Refund recorded. Return the money in the payment provider dashboard; this action does not move funds.'};
  }

  // Stores a pending request and audits it. `check` validates the target inside the same transaction.
  async function requestApproval(req, {kind, target, reason, payload = {}, check}) {
    const ap = {id: randomUUID(), kind, target, payload, reason, requestedBy: req.admin.id, requestedAt: Date.now()};
    try {
      await (await db()).tx(async q => {
        await repo.approvals.expireStale(q, kind, target, Date.now() - APPROVAL_TTL_MS); // an expired request must not block a new one
        const info = await check(q);
        await repo.approvals.create(q, ap);
        await audit(q, {event: 'approval_requested', actor: actorOf(req), target: {type: kind === 'refund' ? 'order' : 'admin', id: target}, meta: {kind, approvalId: ap.id, reason, ...info, ...payload}});
      });
    } catch (e) { if (isUniqueViolation(e)) throw httpError(409, 'A request for this item is already waiting for approval.'); throw e; }
    return {id: ap.id, kind, target, status: 'pending', requestedAt: ap.requestedAt};
  }

  // ---------------- Second-approver requests ----------------
  const approvalKinds = role => Object.keys(APPROVAL_PERM).filter(k => can(role, APPROVAL_PERM[k]));
  router.get('/admin/approvals', requireAdmin(null), async (req, res) => {
    try {
      const d = await db(), status = clean(req.query.status, 20) || 'pending';
      const items = await repo.approvals.list(d, {status: status === 'all' ? '' : status, kinds: approvalKinds(req.admin.role)});
      const emails = await repo.admins.emailsById(d, [...new Set(items.flatMap(i => [i.requestedBy, i.decidedBy].filter(Boolean)))]);
      // What the request is about, so the approver sees who and how much. Only these fields are exposed; null when the record is gone.
      const subjectOf = async i => {
        if (i.kind === 'refund') {
          const o = await repo.orders.byRef(d, i.target);
          if (!o) return null;
          const u = o.userId ? await repo.users.byId(d, o.userId) : null;
          return {reference: o.reference, amount: o.amount, currency: o.currency || 'EGP', learnerName: u?.name ?? null, learnerEmail: u?.email ?? null};
        }
        const a = await repo.admins.byId(d, i.target);
        return a ? {adminName: a.name, adminEmail: a.email} : null;
      };
      const subjects = await Promise.all(items.map(subjectOf));
      res.json({items: items.map((i, n) => ({...i, subject: subjects[n], requestedByLabel: emails.get(i.requestedBy) || 'deleted admin', decidedByLabel: i.decidedBy ? emails.get(i.decidedBy) || 'deleted admin' : null, mine: i.requestedBy === req.admin.id, expiresAt: i.requestedAt + APPROVAL_TTL_MS}))});
    } catch (e) { fail(res, e); }
  });
  router.post('/admin/approvals/:id/approve', requireAdmin(null), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const out = await (await db()).tx(async q => {
        const ap = await repo.approvals.byId(q, req.params.id, {lock: true});
        if (!ap) throw httpError(404, 'Request not found.');
        if (ap.status !== 'pending') throw httpError(409, `This request was already ${ap.status}.`);
        if (ap.requestedBy === req.admin.id) throw httpError(403, 'You cannot approve your own request. Ask a different administrator.');
        if (!can(req.admin.role, APPROVAL_PERM[ap.kind])) throw httpError(403, DENIED_MESSAGE);
        if (ap.requestedAt + APPROVAL_TTL_MS < Date.now()) {
          await repo.approvals.decide(q, ap.id, {status: 'expired', decidedBy: req.admin.id, decidedAt: Date.now()});
          return {status: 409, error: 'This request expired. Ask for it again.'};
        }
        const result = ap.kind === 'refund' ? await applyRefund(q, ap.target, {approver: req.admin, ap}) : await applyAdminUpdate(q, ap.target, ap.payload, {approver: req.admin, ap});
        await repo.approvals.decide(q, ap.id, {status: 'approved', decidedBy: req.admin.id, decidedAt: Date.now(), decisionReason: reason});
        await audit(q, {event: 'approval_approved', actor: actorOf(req), target: {type: ap.kind === 'refund' ? 'order' : 'admin', id: ap.target}, meta: {kind: ap.kind, approvalId: ap.id, requestedBy: ap.requestedBy, reason}});
        return {status: 200, result};
      });
      if (out.status !== 200) return res.status(out.status).json({error: out.error});
      res.json({approved: true, ...out.result});
    } catch (e) { fail(res, e); }
  });
  // The requester (to withdraw) or any administrator who could approve it may reject. No step-up: it changes nothing.
  router.post('/admin/approvals/:id/reject', requireAdmin(null), async (req, res) => {
    try {
      const reason = clean(req.body?.reason, 500) || null;
      await (await db()).tx(async q => {
        const ap = await repo.approvals.byId(q, req.params.id, {lock: true});
        if (!ap) throw httpError(404, 'Request not found.');
        if (ap.status !== 'pending') throw httpError(409, `This request was already ${ap.status}.`);
        if (ap.requestedBy !== req.admin.id && !can(req.admin.role, APPROVAL_PERM[ap.kind])) throw httpError(403, DENIED_MESSAGE);
        await repo.approvals.decide(q, ap.id, {status: 'rejected', decidedBy: req.admin.id, decidedAt: Date.now(), decisionReason: reason});
        await audit(q, {event: 'approval_rejected', actor: actorOf(req), target: {type: ap.kind === 'refund' ? 'order' : 'admin', id: ap.target}, meta: {kind: ap.kind, approvalId: ap.id, requestedBy: ap.requestedBy, reason}});
      });
      res.json({rejected: true});
    } catch (e) { fail(res, e); }
  });

  // ---------------- Support ----------------
  const TICKET_STATUS = ['open', 'in_progress', 'resolved', 'closed'];
  router.get('/admin/support', requireAdmin('support.read'), async (req, res) => {
    try { res.json(await repo.tickets.list(await db(), {needle: needle(req), status: clean(req.query.status, 20), category: clean(req.query.category, 30), ...paging(req)})); } catch (e) { fail(res, e); }
  });
  router.patch('/admin/support/:reference', requireAdmin('support.write'), async (req, res) => {
    try {
      const status = clean(req.body?.status, 20), resolution = clean(req.body?.resolution, 800);
      if (!TICKET_STATUS.includes(status)) return res.status(400).json({error: 'Invalid status.'});
      const ticket = await (await db()).tx(async q => {
        const t = await repo.tickets.byRef(q, req.params.reference);
        if (!t) throw httpError(404, 'Ticket not found.');
        await repo.tickets.update(q, t.reference, {status, resolution, updatedBy: req.admin.id});
        await audit(q, {event: 'support_updated', actor: actorOf(req), target: {type: 'ticket', id: t.reference}, meta: {from: t.status, to: status}});
        return repo.tickets.byRef(q, t.reference);
      });
      res.json({ticket});
    } catch (e) { fail(res, e); }
  });

  // ---------------- Leads ----------------
  const LEAD_STATUS = ['new', 'contacted', 'qualified', 'converted', 'closed'];
  // One-time import of the legacy JSONL leads file (idempotent by reference).
  async function importLegacyLeads() {
    const d = await db();
    if (!leadsFile || await repo.meta.get(d, 'leads_jsonl_imported')) return;
    let rows = [];
    try { rows = (await readFile(leadsFile, 'utf8')).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(r => r?.reference); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    await d.tx(async q => {
      if (await repo.meta.get(q, 'leads_jsonl_imported')) return;
      for (const r of rows) await repo.leads.create(q, r);
      await repo.meta.set(q, 'leads_jsonl_imported', {at: nowIso(), count: rows.length});
      if (rows.length) await audit(q, {event: 'leads_imported', actor: {type: 'system'}, meta: {count: rows.length}});
    });
  }
  router.get('/admin/leads', requireAdmin('leads.read'), async (req, res) => {
    try {
      await importLegacyLeads();
      res.json(await repo.leads.list(await db(), {needle: needle(req), status: clean(req.query.status, 20), kind: clean(req.query.kind, 20), ...paging(req)}));
    } catch (e) { fail(res, e); }
  });
  router.patch('/admin/leads/:reference', requireAdmin('leads.write'), async (req, res) => {
    try {
      const status = clean(req.body?.status, 20), note = clean(req.body?.note, 1000);
      if (!LEAD_STATUS.includes(status)) return res.status(400).json({error: 'Invalid lead status.'});
      const lead = await (await db()).tx(async q => {
        const before = await repo.leads.byRef(q, req.params.reference);
        if (!before) throw httpError(404, 'Lead not found.');
        const after = await repo.leads.update(q, before.reference, {status, note: note || null, adminId: req.admin.id});
        await audit(q, {event: 'lead_updated', actor: actorOf(req), target: {type: 'lead', id: before.reference}, meta: {from: before.status || 'new', to: status, noted: !!note}});
        return after;
      });
      res.json({lead});
    } catch (e) { fail(res, e); }
  });

  // ---------------- Audit ----------------
  router.get('/admin/audit', requireAdmin('audit.read'), async (req, res) => {
    try {
      const d = await db();
      const r = await repo.audit.list(d, {needle: needle(req), event: clean(req.query.event, 60), actorType: clean(req.query.actorType, 20), ...paging(req)});
      const emails = await repo.admins.emailsById(d, [...new Set(r.items.filter(e => e.actor?.type === 'admin').map(e => e.actor.id))]);
      const items = r.items.map(e => {
        const actor = e.actor || (e.legacy?.userId ? {type: 'user', id: e.legacy.userId} : null);
        return {seq: e.seq > 0 ? e.seq : null, id: e.id, at: e.at, event: e.event, chained: !!e.hash, actor,
          actorLabel: actor?.type === 'admin' ? (emails.get(actor.id) || 'deleted admin') : actor?.type || 'system', target: e.target || null, meta: e.meta || {}};
      });
      res.json({...r, items, events: await repo.audit.events(d)});
    } catch (e) { fail(res, e); }
  });
  router.get('/admin/audit/verify', requireAdmin('audit.read'), async (req, res) => {
    try {
      const d = await db(), result = await repo.audit.verify(d);
      await d.tx(q => audit(q, {event: 'audit_verified', actor: actorOf(req), meta: {ok: result.ok, checked: result.checked}}));
      res.json(result);
    } catch (e) { fail(res, e); }
  });

  // ---------------- Roles & administrators ----------------
  router.get('/admin/roles', requireAdmin('admins.read'), (_req, res) => res.json({roles: ROLES, permissions: PERMISSIONS}));
  router.get('/admin/admins', requireAdmin('admins.read'), async (req, res) => {
    try { const r = await repo.admins.list(await db(), {needle: needle(req), ...paging(req)}); res.json({...r, items: r.items.map(publicAdmin)}); } catch (e) { fail(res, e); }
  });
  router.post('/admin/admins', requireAdmin('admins.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req), role = clean(req.body?.role, 20);
      if (role === 'owner' && req.admin.role !== 'owner') return res.status(403).json({error: 'Only an owner can create another owner.'});
      const a = await buildAdmin({email: req.body?.email, name: req.body?.name, role, password: String(req.body?.password || ''), createdBy: req.admin.id});
      try {
        await (await db()).tx(async q => { await repo.admins.create(q, a); await audit(q, {event: 'admin_created', actor: actorOf(req), target: {type: 'admin', id: a.id}, meta: {role, reason}}); });
      } catch (e) { if (isUniqueViolation(e)) return res.status(409).json({error: 'An administrator with this email already exists.'}); throw e; }
      res.status(201).json({admin: publicAdmin(a)});
    } catch (e) { fail(res, e); }
  });
  // Lost authenticator: an owner/admins.write holder resets another admin's MFA (they re-enroll at next sign-in).
  router.post('/admin/admins/:id/mfa/reset', requireAdmin('admins.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      if (req.params.id === req.admin.id) return res.status(409).json({error: 'Use your own security settings to change your two-factor authentication.'});
      const admin = await (await db()).tx(async q => {
        const a = await repo.admins.byId(q, req.params.id, {lock: true});
        if (!a) throw httpError(404, 'Administrator not found.');
        await repo.admins.update(q, a.id, {mfa: null});
        await repo.adminSessions.removeForAdmin(q, a.id);
        await audit(q, {event: 'admin_mfa_reset', actor: actorOf(req), target: {type: 'admin', id: a.id}, meta: {wasEnabled: !!a.mfa?.enabled, reason}});
        return publicAdmin({...a, mfa: null});
      });
      res.json({admin});
    } catch (e) { fail(res, e); }
  });
  // Role or status change: step-up, a reason, and a second administrator's approval (202 = pending).
  router.patch('/admin/admins/:id', requireAdmin('admins.write'), stepUp, async (req, res) => {
    try {
      const reason = reasonOf(req);
      const role = req.body?.role === undefined ? undefined : clean(req.body.role, 20);
      const status = req.body?.status === undefined ? undefined : clean(req.body.status, 20);
      if (req.params.id === req.admin.id) return res.status(409).json({error: 'You cannot change your own role or status.'});
      if (role !== undefined && !isRole(role)) return res.status(400).json({error: 'Unknown role.'});
      if (status !== undefined && !['active', 'disabled'].includes(status)) return res.status(400).json({error: 'Status must be active or disabled.'});
      if (role === 'owner' && req.admin.role !== 'owner') return res.status(403).json({error: 'Only an owner can grant the owner role.'});
      if (role === undefined && status === undefined) return res.status(400).json({error: 'Choose a role or a status to change.'});
      // Single-administrator exception: disabling an account needs no second approver when nobody else could approve
      // (no other active administrator holds admins.write). Step-up and the reason still apply, and the audit entry says so.
      if (role === undefined && status === 'disabled') {
        const writers = Object.keys(ROLES).filter(r => can(r, 'admins.write'));
        const solo = await (await db()).tx(async q => {
          if (await repo.admins.activeWithRolesExcept(q, writers, req.admin.id) > 0) return null;
          return applyAdminUpdate(q, req.params.id, {status}, {approver: req.admin, ap: {solo: true, reason, requestedBy: req.admin.id}});
        });
        if (solo) return res.json({...solo, approved: true, singleAdmin: true});
      }
      const approval = await requestApproval(req, {kind: 'admin_update', target: req.params.id, reason, payload: {...(role !== undefined && {role}), ...(status !== undefined && {status})}, check: async q => {
        const a = await repo.admins.byId(q, req.params.id);
        if (!a) throw httpError(404, 'Administrator not found.');
        return {before: {role: a.role, status: a.status}};
      }});
      res.status(202).json({pending: true, approval, message: 'Change saved as a request. A different administrator must approve it before it takes effect.'});
    } catch (e) { fail(res, e); }
  });
  async function applyAdminUpdate(q, id, {role, status}, {approver, ap}) {
    const a = await repo.admins.byId(q, id, {lock: true});
    if (!a) throw httpError(404, 'Administrator not found.');
    if (id === ap.requestedBy) throw httpError(409, 'You cannot change your own role or status.');
    if (role === 'owner' && approver.role !== 'owner') throw httpError(403, 'Only an owner can grant the owner role.');
    const next = {role: role ?? a.role, status: status ?? a.status};
    const ownersAfter = await repo.admins.activeOwnersExcept(q, a.id) + (next.role === 'owner' && next.status === 'active' ? 1 : 0);
    if (ownersAfter === 0) throw httpError(409, 'At least one active owner must remain.');
    const before = {role: a.role, status: a.status};
    await repo.admins.update(q, a.id, next);
    if (next.status === 'disabled' || next.role !== before.role) await repo.adminSessions.removeForAdmin(q, a.id);
    await audit(q, {event: 'admin_updated', actor: {type: 'admin', id: approver.id, role: approver.role}, target: {type: 'admin', id: a.id}, meta: {before, after: next, reason: ap.reason, requestedBy: ap.requestedBy, approvedBy: approver.id, ...(ap.id ? {approvalId: ap.id} : {}), ...(ap.solo ? {singleAdmin: true} : {})}});
    return {admin: publicAdmin({...a, ...next})};
  }

  return router;
}
