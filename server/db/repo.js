// Repository: every SQL statement the application runs, with row <-> object mapping.
// Each function takes `q` = a db or a transaction handle (anything with .query(sql, params)).
// Objects keep the shapes routes used with the old document store (camelCase, epoch-ms numbers for session and
// entitlement times, ISO strings for timestamps) so route logic is unchanged.
import {randomUUID} from 'node:crypto';
import {makeEntry, createVerifier} from '../audit.js';

const J = v => (v === undefined || v === null ? null : JSON.stringify(v)); // always pass jsonb as text: pg turns JS arrays into PG arrays
const iso = v => (v ? new Date(v).toISOString() : null);
const num = v => (v === null || v === undefined ? null : Number(v));
const like = s => '%' + String(s).replace(/[\\%_]/g, m => '\\' + m) + '%';
const page = (p = 1, size = 25) => { const pg = Math.max(1, parseInt(p, 10) || 1), ps = Math.min(100, Math.max(1, parseInt(size, 10) || 25)); return {page: pg, pageSize: ps, offset: (pg - 1) * ps}; };
const paged = (rows, total, {page: pg, pageSize}) => ({items: rows, total, page: pg, pageSize, pages: Math.max(1, Math.ceil(total / pageSize))});
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

// ---------------------------------------------------------------- users + entitlements
const USER_COLS = `u.id, u.email, u.name, u.phone, u.password, u.status, u.email_verified, u.preferences, u.profile, u.created_at, u.learning_imported,
  COALESCE((SELECT json_agg(json_build_object('language', e.language, 'plan', e.plan, 'expiresAt', e.expires_at, 'orderReference', e.order_reference,
    'source', e.source, 'grantedBy', e.granted_by, 'grantedAt', e.granted_at, 'catalogVersions', e.catalog_versions)) FROM entitlements e WHERE e.user_id = u.id), '[]'::json) AS ents`;
function toUser(r) {
  if (!r) return null;
  const ents = typeof r.ents === 'string' ? JSON.parse(r.ents) : (r.ents || []);
  const entitlements = {};
  for (const e of ents) { const {language, ...rest} = e; entitlements[language] = clean({...rest, expiresAt: num(rest.expiresAt), grantedAt: rest.grantedAt ? iso(rest.grantedAt) : null}); }
  return {id: r.id, email: r.email, name: r.name, phone: r.phone, password: r.password, status: r.status, emailVerified: !!r.email_verified,
    preferences: r.preferences || {product: true, learning: true, marketing: false}, profile: r.profile ?? null, createdAt: iso(r.created_at), learningImported: !!r.learning_imported, entitlements};
}
export const users = {
  async byId(q, id) { return toUser((await q.query(`SELECT ${USER_COLS} FROM users u WHERE u.id = $1`, [id])).rows[0]); },
  async byEmail(q, email) { return toUser((await q.query(`SELECT ${USER_COLS} FROM users u WHERE lower(u.email) = lower($1)`, [email])).rows[0]); },
  async lockById(q, id) { await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [id]); return users.byId(q, id); },
  async create(q, u) {
    await q.query(`INSERT INTO users (id, email, name, phone, password, status, email_verified, preferences, profile, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10)`,
      [u.id, u.email, u.name, u.phone || '', u.password, u.status || 'active', !!u.emailVerified, J(u.preferences || {product: true, learning: true, marketing: false}), J(u.profile), u.createdAt || new Date().toISOString()]);
  },
  // patch keys: name, phone, password, status, emailVerified, preferences, profile
  async update(q, id, patch) {
    const map = {name: 'name', phone: 'phone', password: 'password', status: 'status', emailVerified: 'email_verified', preferences: 'preferences', profile: 'profile'};
    const sets = [], vals = [];
    for (const [k, col] of Object.entries(map)) if (Object.hasOwn(patch, k)) {
      vals.push(['preferences', 'profile'].includes(k) ? J(patch[k]) : patch[k]);
      sets.push(`${col} = $${vals.length}${['preferences', 'profile'].includes(k) ? '::jsonb' : ''}`);
    }
    if (!sets.length) return false;
    vals.push(id);
    return (await q.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals)).rowCount > 0 || (await q.query('SELECT 1 FROM users WHERE id = $1', [id])).rows.length > 0;
  },
  async remove(q, id) { await q.query('DELETE FROM users WHERE id = $1', [id]); }, // cascades to sessions/orders/tickets/tokens/entitlements
  async list(q, {needle = '', status = '', verified = '', subscription = '', page: p, pageSize} = {}, now = Date.now()) {
    const pg = page(p, pageSize), where = [], vals = [];
    if (needle) { vals.push(like(needle)); where.push(`(u.name ILIKE $${vals.length} OR u.email ILIKE $${vals.length} OR u.phone ILIKE $${vals.length} OR u.id ILIKE $${vals.length})`); }
    if (status) { vals.push(status); where.push(`u.status = $${vals.length}`); }
    if (verified === 'true' || verified === 'false') { vals.push(verified === 'true'); where.push(`u.email_verified = $${vals.length}`); }
    if (subscription === 'active' || subscription === 'none') { vals.push(now); where.push(`${subscription === 'active' ? '' : 'NOT '}EXISTS (SELECT 1 FROM entitlements e WHERE e.user_id = u.id AND e.language = 'English' AND e.expires_at > $${vals.length})`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = Number((await q.query(`SELECT count(*) AS n FROM users u ${w}`, vals)).rows[0].n);
    const rows = (await q.query(`SELECT ${USER_COLS} FROM users u ${w} ORDER BY u.created_at DESC, u.id LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, vals)).rows.map(toUser);
    return paged(rows, total, pg);
  },
};
export const entitlements = {
  async set(q, userId, language, e) {
    await q.query(`INSERT INTO entitlements (user_id, language, plan, expires_at, order_reference, source, granted_by, granted_at, catalog_versions) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)
      ON CONFLICT (user_id, language) DO UPDATE SET plan = EXCLUDED.plan, expires_at = EXCLUDED.expires_at, order_reference = EXCLUDED.order_reference,
      source = EXCLUDED.source, granted_by = EXCLUDED.granted_by, granted_at = EXCLUDED.granted_at, catalog_versions = EXCLUDED.catalog_versions`,
      [userId, language, e.plan, e.expiresAt, e.orderReference || null, e.source || null, e.grantedBy || null, e.grantedAt || null, e.catalogVersions?.length ? JSON.stringify(e.catalogVersions) : null]);
  },
  async remove(q, userId, language) { return (await q.query('DELETE FROM entitlements WHERE user_id = $1 AND language = $2', [userId, language])).rowCount > 0; },
  // Removes the entitlement only if it was granted by this order (refund/void must not remove a newer purchase).
  async removeIfOrder(q, userId, language, orderReference) { return (await q.query('DELETE FROM entitlements WHERE user_id = $1 AND language = $2 AND order_reference = $3', [userId, language, orderReference])).rowCount > 0; },
};

// ---------------------------------------------------------------- learner sessions
const toSession = r => r && ({id: r.id, hash: r.hash, userId: r.user_id, createdAt: num(r.created_at), lastSeen: num(r.last_seen), device: r.device, expires: num(r.expires)});
export const sessions = {
  async create(q, s) { await q.query('INSERT INTO sessions (id, hash, user_id, created_at, last_seen, device, expires) VALUES ($1,$2,$3,$4,$5,$6,$7)', [s.id, s.hash, s.userId, s.createdAt, s.lastSeen, s.device, s.expires]); },
  async findValid(q, hash, now = Date.now()) { return toSession((await q.query('SELECT * FROM sessions WHERE hash = $1 AND expires > $2', [hash, now])).rows[0]); },
  async listForUser(q, userId, now = Date.now()) { return (await q.query('SELECT * FROM sessions WHERE user_id = $1 AND expires > $2 ORDER BY created_at DESC', [userId, now])).rows.map(toSession); },
  async countForUser(q, userId, now = Date.now()) { return Number((await q.query('SELECT count(*) AS n FROM sessions WHERE user_id = $1 AND expires > $2', [userId, now])).rows[0].n); },
  async removeByHash(q, hash) { await q.query('DELETE FROM sessions WHERE hash = $1', [hash]); },
  async removeById(q, userId, id) { await q.query('DELETE FROM sessions WHERE user_id = $1 AND id = $2', [userId, id]); },
  async removeForUser(q, userId, exceptHash = null) { return (await q.query('DELETE FROM sessions WHERE user_id = $1 AND ($2::text IS NULL OR hash <> $2)', [userId, exceptHash])).rowCount; },
  async purgeExpired(q, now = Date.now()) { await q.query('DELETE FROM sessions WHERE expires <= $1', [now]); },
};

// ---------------------------------------------------------------- orders
const ORDER_MAP = {userId: 'user_id', language: 'language', plan: 'plan', term: 'term', amount: 'amount', status: 'status', createdAt: 'created_at', paidAt: 'paid_at', expiresAt: 'expires_at',
  paymobOrderId: 'paymob_order_id', intentionId: 'intention_id', transactionId: 'transaction_id', manualPaymentReference: 'manual_payment_reference', activatedBy: 'activated_by', refundedAt: 'refunded_at', refundedBy: 'refunded_by', currency: 'currency',
  paymentProvider: 'payment_provider', gatewaySessionId: 'gateway_session_id',
  amountMinor: 'amount_minor', usdMinor: 'usd_minor', fxRate: 'fx_rate', fxAt: 'fx_at', taxMinor: 'tax_minor', taxPercent: 'tax_percent', billingCountry: 'billing_country', productKind: 'product_kind', productId: 'product_id', catalogVersion: 'catalog_version'};
function toOrder(r) {
  if (!r) return null;
  const o = {reference: r.reference};
  for (const [k, col] of Object.entries(ORDER_MAP)) o[k] = r[col];
  o.amount = num(o.amount); o.expiresAt = num(o.expiresAt); o.createdAt = iso(o.createdAt); o.paidAt = iso(o.paidAt); o.refundedAt = iso(o.refundedAt); o.fxAt = iso(o.fxAt);
  for (const k of ['amountMinor', 'usdMinor', 'fxRate', 'taxMinor', 'taxPercent', 'catalogVersion']) if (o[k] != null) o[k] = Number(o[k]);
  if (r.c_email !== undefined) o.customer = r.c_id ? {id: r.c_id, name: r.c_name, email: r.c_email} : null;
  return clean(o);
}
export const orders = {
  async create(q, o) { 
    await q.query(`INSERT INTO orders (reference, user_id, language, plan, term, amount, status, created_at, currency, amount_minor, usd_minor, fx_rate, fx_at, tax_minor, tax_percent, billing_country, product_kind, product_id, catalog_version)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`, [o.reference, o.userId, o.language, o.plan, o.term ?? null, o.amount, o.status, o.createdAt, o.currency || 'EGP', o.amountMinor ?? Number(o.amount) * 100,
      o.usdMinor ?? null, o.fxRate ?? null, o.fxAt ?? null, o.taxMinor ?? null, o.taxPercent ?? null, o.billingCountry ?? null, o.productKind || 'plan', o.productId ?? null, o.catalogVersion ?? null]);
  },
  async byRef(q, ref, {lock = false} = {}) { return toOrder((await q.query(`SELECT * FROM orders WHERE reference = $1${lock ? ' FOR UPDATE' : ''}`, [ref])).rows[0]); },
  async update(q, ref, patch) {
    const sets = [], vals = [];
    for (const [k, v] of Object.entries(patch)) { if (!ORDER_MAP[k]) throw Error('unknown order field ' + k); vals.push(v); sets.push(`${ORDER_MAP[k]} = $${vals.length}`); }
    vals.push(ref);
    await q.query(`UPDATE orders SET ${sets.join(', ')} WHERE reference = $${vals.length}`, vals);
  },
  async listForUser(q, userId) { return (await q.query('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC', [userId])).rows.map(toOrder); },
  async byPaymob(q, paymobOrderId, {lock = false} = {}) { return toOrder((await q.query(`SELECT * FROM orders WHERE paymob_order_id = $1${lock ? ' FOR UPDATE' : ''}`, [paymobOrderId])).rows[0]); },
  async manualRefUsed(q, ref) { return (await q.query('SELECT 1 FROM orders WHERE manual_payment_reference = $1', [ref])).rows.length > 0; },
  async list(q, {needle = '', status = '', plan = '', page: p, pageSize} = {}) {
    const pg = page(p, pageSize), where = [], vals = [];
    if (needle) { vals.push(like(needle)); const n = `$${vals.length}`; where.push(`(o.reference ILIKE ${n} OR u.email ILIKE ${n} OR u.name ILIKE ${n} OR o.paymob_order_id ILIKE ${n} OR o.manual_payment_reference ILIKE ${n})`); }
    if (status) { vals.push(status); where.push(`o.status = $${vals.length}`); }
    if (plan) { vals.push(plan); where.push(`o.plan = $${vals.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const from = 'FROM orders o LEFT JOIN users u ON u.id = o.user_id';
    const total = Number((await q.query(`SELECT count(*) AS n ${from} ${w}`, vals)).rows[0].n);
    const rows = (await q.query(`SELECT o.*, u.id AS c_id, u.name AS c_name, u.email AS c_email ${from} ${w} ORDER BY o.created_at DESC, o.reference LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, vals)).rows.map(toOrder);
    return paged(rows, total, pg);
  },
};

// ---------------------------------------------------------------- support tickets
const toTicket = r => r && clean({reference: r.reference, userId: r.user_id, category: r.category, subject: r.subject, message: r.message, status: r.status, resolution: r.resolution, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), updatedBy: r.updated_by,
  ...(r.c_email !== undefined ? {customer: r.c_id ? {id: r.c_id, name: r.c_name, email: r.c_email} : null} : {})});
// ---------------------------------------------------------------- AI usage (E-8): numbers only, never message text
export const aiUsage = {
  // Adds one call's numbers to the learner's row for this Cairo day and route.
  async add(q, {userId, day, route, tokensIn = 0, tokensOut = 0, costMicro = 0}) {
    await q.query(`INSERT INTO ai_usage (user_id, day, route, calls, tokens_in, tokens_out, est_cost_micro_usd) VALUES ($1,$2,$3,1,$4,$5,$6)
      ON CONFLICT (user_id, day, route) DO UPDATE SET calls = ai_usage.calls + 1, tokens_in = ai_usage.tokens_in + EXCLUDED.tokens_in,
        tokens_out = ai_usage.tokens_out + EXCLUDED.tokens_out, est_cost_micro_usd = ai_usage.est_cost_micro_usd + EXCLUDED.est_cost_micro_usd`,
      [userId, day, route, Math.max(0, Math.round(tokensIn)), Math.max(0, Math.round(tokensOut)), Math.max(0, Math.round(costMicro))]);
  },
  // Per-day totals for the last `days` Cairo days (newest first) and the top learners by cost (ids only).
  async summary(q, {sinceDay, limit = 10}) {
    const days = (await q.query(`SELECT day, sum(calls)::bigint AS calls, sum(tokens_in)::bigint AS tokens_in, sum(tokens_out)::bigint AS tokens_out, sum(est_cost_micro_usd)::bigint AS cost,
      count(DISTINCT user_id)::bigint AS learners FROM ai_usage WHERE day >= $1 GROUP BY day ORDER BY day DESC`, [sinceDay])).rows
      .map(r => ({day: r.day, calls: Number(r.calls), tokensIn: Number(r.tokens_in), tokensOut: Number(r.tokens_out), costMicroUsd: Number(r.cost), learners: Number(r.learners)}));
    const top = (await q.query(`SELECT user_id, sum(calls)::bigint AS calls, sum(tokens_in)::bigint AS tokens_in, sum(tokens_out)::bigint AS tokens_out, sum(est_cost_micro_usd)::bigint AS cost
      FROM ai_usage WHERE day >= $1 GROUP BY user_id ORDER BY cost DESC, calls DESC, user_id LIMIT $2`, [sinceDay, Math.min(50, Math.max(1, limit))])).rows
      .map(r => ({userId: r.user_id, calls: Number(r.calls), tokensIn: Number(r.tokens_in), tokensOut: Number(r.tokens_out), costMicroUsd: Number(r.cost)}));
    return {days, topLearners: top};
  },
  // SHC-6: one learner's calls and estimated cost for one Cairo day, all routes (the adapter's budget check).
  async dayTotal(q, {userId, day}) {
    const r = (await q.query(`SELECT coalesce(sum(calls), 0)::bigint AS calls, coalesce(sum(est_cost_micro_usd), 0)::bigint AS cost FROM ai_usage WHERE user_id = $1 AND day = $2`, [userId, day])).rows[0];
    return {calls: Number(r?.calls || 0), costMicroUsd: Number(r?.cost || 0)};
  },
  // ADM-13: calls and cost per learner per Cairo day (ids only), with the learner's current English plan (null = none).
  async perLearnerDay(q, {sinceDay, now = Date.now(), limit = 200}) {
    return (await q.query(`SELECT a.user_id, a.day, sum(a.calls)::bigint AS calls, sum(a.est_cost_micro_usd)::bigint AS cost,
      (SELECT e.plan FROM entitlements e WHERE e.user_id = a.user_id AND e.language = 'English' AND e.expires_at > $2) AS plan
      FROM ai_usage a WHERE a.day >= $1 GROUP BY a.user_id, a.day ORDER BY a.day DESC, cost DESC, calls DESC, a.user_id LIMIT $3`, [sinceDay, now, Math.min(500, Math.max(1, limit))])).rows
      .map(r => ({userId: r.user_id, day: r.day, plan: r.plan || null, calls: Number(r.calls), costMicroUsd: Number(r.cost)}));
  },
};

// ---------------------------------------------------------------- payment events (E-6)
export const paymentEvents = {
  // Claims a provider event for processing, inside the caller's transaction. {replay: true} only when this event was
  // already APPLIED: any other earlier outcome (rejected, unmatched, ignored) is processed again. An existing row is
  // locked, so two concurrent deliveries of one event are processed one after the other. Call setOutcome afterwards.
  async claim(q, {provider, eventId, orderRef = null, rawBody, signatureVerified = true}) {
    const ins = await q.query("INSERT INTO payment_events (provider, event_id, order_ref, raw_body, signature_verified, outcome) VALUES ($1,$2,$3,$4,$5,'ignored') ON CONFLICT (provider, event_id) DO NOTHING RETURNING id", [provider, eventId, orderRef, rawBody, !!signatureVerified]);
    if (ins.rows.length) return {id: ins.rows[0].id, replay: false, previousOrderRef: null};
    const ex = (await q.query('SELECT id, outcome, order_ref FROM payment_events WHERE provider = $1 AND event_id = $2 FOR UPDATE', [provider, eventId])).rows[0];
    return {id: ex.id, replay: ex.outcome === 'applied', previousOrderRef: ex.order_ref};
  },
  async setOutcome(q, id, outcome, orderRef = null) { await q.query('UPDATE payment_events SET outcome = $2, order_ref = COALESCE($3, order_ref) WHERE id = $1', [id, outcome, orderRef]); },
  // Anomaly record written OUTSIDE a transaction that failed (the failed one rolled back its own claim).
  async markRejected(q, {provider, eventId, orderRef = null, rawBody}) {
    await q.query("INSERT INTO payment_events (provider, event_id, order_ref, raw_body, signature_verified, outcome) VALUES ($1,$2,$3,$4,true,'rejected') ON CONFLICT (provider, event_id) DO UPDATE SET outcome = 'rejected'", [provider, eventId, orderRef, rawBody]);
  },
  // Account deletion: remove the provider payloads (billing data) of every order of this learner.
  async removeForUser(q, userId) { await q.query('DELETE FROM payment_events WHERE order_ref IN (SELECT reference FROM orders WHERE user_id = $1)', [userId]); },
};

export const tickets = {
  async create(q, t) { await q.query('INSERT INTO support_tickets (reference, user_id, category, subject, message, status, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [t.reference, t.userId, t.category, t.subject, t.message, t.status, t.createdAt, t.updatedAt]); },
  async listForUser(q, userId) { return (await q.query('SELECT * FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC', [userId])).rows.map(toTicket); },
  async byRef(q, ref) { return toTicket((await q.query('SELECT * FROM support_tickets WHERE reference = $1', [ref])).rows[0]); },
  async update(q, ref, {status, resolution, updatedBy}) { await q.query('UPDATE support_tickets SET status = $1, resolution = $2, updated_at = now(), updated_by = $3 WHERE reference = $4', [status, resolution, updatedBy, ref]); },
  async list(q, {needle = '', status = '', category = '', page: p, pageSize} = {}) {
    const pg = page(p, pageSize), where = [], vals = [];
    if (needle) { vals.push(like(needle)); const n = `$${vals.length}`; where.push(`(t.reference ILIKE ${n} OR t.subject ILIKE ${n} OR t.message ILIKE ${n} OR u.email ILIKE ${n})`); }
    if (status) { vals.push(status); where.push(`t.status = $${vals.length}`); }
    if (category) { vals.push(category); where.push(`t.category = $${vals.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const from = 'FROM support_tickets t LEFT JOIN users u ON u.id = t.user_id';
    const total = Number((await q.query(`SELECT count(*) AS n ${from} ${w}`, vals)).rows[0].n);
    const rows = (await q.query(`SELECT t.*, u.id AS c_id, u.name AS c_name, u.email AS c_email ${from} ${w} ORDER BY t.created_at DESC, t.reference LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, vals)).rows.map(toTicket);
    return paged(rows, total, pg);
  },
};

// ---------------------------------------------------------------- one-use security tokens (verify / reset)
export const tokens = {
  // Replaces any previous token of the same purpose for the user.
  async issue(q, {hash, userId, purpose, expires, now = Date.now()}) {
    await q.query('DELETE FROM security_tokens WHERE expires <= $1 OR (user_id = $2 AND purpose = $3)', [now, userId, purpose]);
    await q.query('INSERT INTO security_tokens (hash, user_id, purpose, expires, created_at) VALUES ($1,$2,$3,$4,$5)', [hash, userId, purpose, expires, now]);
  },
  // Atomically consumes a valid token; returns its userId or null. Single use: the row is deleted.
  async consume(q, hash, purpose, now = Date.now()) { return (await q.query('DELETE FROM security_tokens WHERE hash = $1 AND purpose = $2 AND expires > $3 RETURNING user_id', [hash, purpose, now])).rows[0]?.user_id || null; },
  // Read only: is this token still valid? (does not use it up)
  async valid(q, hash, purpose, now = Date.now()) { return (await q.query('SELECT 1 FROM security_tokens WHERE hash = $1 AND purpose = $2 AND expires > $3', [hash, purpose, now])).rows.length === 1; },
  async removeForUser(q, userId) { await q.query('DELETE FROM security_tokens WHERE user_id = $1', [userId]); },
};

// ---------------------------------------------------------------- leads
const toLead = r => r && clean({reference: r.reference, createdAt: iso(r.created_at), name: r.name, email: r.email, phone: r.phone, company: r.company, kind: r.kind, language: r.language, plan: r.plan, term: r.term,
  groupSize: num(r.group_size), preferredDate: r.preferred_date, preferredTime: r.preferred_time, message: r.message, status: r.status, updatedAt: iso(r.updated_at), notes: r.notes || []});
export const leads = {
  async create(q, l) {
    await q.query(`INSERT INTO leads (reference, created_at, name, email, phone, company, kind, language, plan, term, group_size, preferred_date, preferred_time, message, status, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb) ON CONFLICT (reference) DO NOTHING`,
      [l.reference, l.createdAt || new Date().toISOString(), l.name, l.email, l.phone, l.company || '', l.kind, l.language, l.plan ?? null, l.term ?? null, l.groupSize ?? null, l.preferredDate ?? null, l.preferredTime ?? null, l.message || '', l.status || 'new', J(l.notes || [])]);
  },
  async byRef(q, ref) { return toLead((await q.query('SELECT * FROM leads WHERE reference = $1', [ref])).rows[0]); },
  async update(q, ref, {status, note, adminId}) {
    const r = (await q.query(`UPDATE leads SET status = $1, updated_at = now(),
      notes = CASE WHEN $2::text IS NULL THEN notes ELSE notes || jsonb_build_array(jsonb_build_object('at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'adminId', $3::text, 'text', $2::text)) END
      WHERE reference = $4 RETURNING *`, [status, note || null, adminId, ref])).rows[0];
    return toLead(r);
  },
  async list(q, {needle = '', status = '', kind = '', page: p, pageSize} = {}) {
    const pg = page(p, pageSize), where = [], vals = [];
    if (needle) { vals.push(like(needle)); const n = `$${vals.length}`; where.push(`(reference ILIKE ${n} OR name ILIKE ${n} OR email ILIKE ${n} OR phone ILIKE ${n} OR company ILIKE ${n} OR message ILIKE ${n})`); }
    if (status) { vals.push(status); where.push(`status = $${vals.length}`); }
    if (kind) { vals.push(kind); where.push(`kind = $${vals.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = Number((await q.query(`SELECT count(*) AS n FROM leads ${w}`, vals)).rows[0].n);
    const rows = (await q.query(`SELECT * FROM leads ${w} ORDER BY created_at DESC, reference LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, vals)).rows.map(toLead);
    return paged(rows, total, pg);
  },
};

// ---------------------------------------------------------------- administrators
const toAdmin = r => r && {id: r.id, email: r.email, name: r.name, role: r.role, status: r.status, password: r.password, createdAt: iso(r.created_at), createdBy: r.created_by, lastLoginAt: iso(r.last_login_at), mfa: r.mfa || undefined};
export const admins = {
  async byId(q, id, {lock = false} = {}) { return toAdmin((await q.query(`SELECT * FROM admins WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id])).rows[0]); },
  async byEmail(q, email) { return toAdmin((await q.query('SELECT * FROM admins WHERE lower(email) = lower($1)', [email])).rows[0]); },
  async create(q, a) { await q.query('INSERT INTO admins (id, email, name, role, status, password, created_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [a.id, a.email, a.name, a.role, a.status, a.password, a.createdAt, a.createdBy]); },
  // patch keys: role, status, password, lastLoginAt, mfa (null clears)
  async update(q, id, patch) {
    const map = {role: 'role', status: 'status', password: 'password', lastLoginAt: 'last_login_at', mfa: 'mfa'}, sets = [], vals = [];
    for (const [k, col] of Object.entries(map)) if (Object.hasOwn(patch, k)) { vals.push(k === 'mfa' ? J(patch[k]) : patch[k]); sets.push(`${col} = $${vals.length}${k === 'mfa' ? '::jsonb' : ''}`); }
    vals.push(id);
    await q.query(`UPDATE admins SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
  },
  async activeWithRolesExcept(q, roles, id) { return Number((await q.query("SELECT count(*) AS n FROM admins WHERE role = ANY($1) AND status = 'active' AND id <> $2", [roles, id])).rows[0].n); },
  async activeOwnersExcept(q, id) { return Number((await q.query("SELECT count(*) AS n FROM admins WHERE role = 'owner' AND status = 'active' AND id <> $1", [id])).rows[0].n); },
  async list(q, {needle = '', page: p, pageSize} = {}) {
    const pg = page(p, pageSize), vals = [], w = needle ? (vals.push(like(needle)), 'WHERE email ILIKE $1 OR name ILIKE $1 OR role ILIKE $1') : '';
    const total = Number((await q.query(`SELECT count(*) AS n FROM admins ${w}`, vals)).rows[0].n);
    return paged((await q.query(`SELECT * FROM admins ${w} ORDER BY created_at DESC, id LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, vals)).rows.map(toAdmin), total, pg);
  },
  async emailsById(q, ids) { if (!ids.length) return new Map(); return new Map((await q.query('SELECT id, email FROM admins WHERE id = ANY($1)', [ids])).rows.map(r => [r.id, r.email])); },
};
const toAdminSession = r => r && {id: r.id, hash: r.hash, adminId: r.admin_id, stage: r.stage, attempts: r.attempts, createdAt: num(r.created_at), lastSeen: num(r.last_seen), expires: num(r.expires), device: r.device, stepUpAt: r.step_up_at == null ? null : num(r.step_up_at)};
export const adminSessions = {
  // Atomic: parallel wrong passwords cannot both read the same counter.
  async bumpAttempts(q, id) { return Number((await q.query('UPDATE admin_sessions SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts', [id])).rows[0]?.attempts ?? 0); },
  async setStepUp(q, id, at) { await q.query('UPDATE admin_sessions SET step_up_at = $1, attempts = 0 WHERE id = $2', [at, id]); },
  // Uses up the step-up: clears it only if it is still fresh (newer than minAt), in one UPDATE. The row lock makes two
  // requests with the same step-up take turns: the first gets true, the second finds it cleared and gets false.
  async consumeStepUp(q, id, minAt) { return (await q.query('UPDATE admin_sessions SET step_up_at = NULL WHERE id = $1 AND step_up_at > $2 RETURNING id', [id, minAt])).rows.length === 1; },
  async create(q, s) { await q.query('INSERT INTO admin_sessions (id, hash, admin_id, stage, attempts, created_at, last_seen, expires, device) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [s.id, s.hash, s.adminId, s.stage || 'full', s.attempts || 0, s.createdAt, s.lastSeen, s.expires, s.device || null]); },
  async byHash(q, hash, {lock = false} = {}) { return toAdminSession((await q.query(`SELECT * FROM admin_sessions WHERE hash = $1${lock ? ' FOR UPDATE' : ''}`, [hash])).rows[0]); },
  async touch(q, id, now) { await q.query('UPDATE admin_sessions SET last_seen = $1 WHERE id = $2', [now, id]); },
  async setAttempts(q, id, n) { await q.query('UPDATE admin_sessions SET attempts = $1 WHERE id = $2', [n, id]); },
  async remove(q, id) { await q.query('DELETE FROM admin_sessions WHERE id = $1', [id]); },
  async removeByHash(q, hash) { return toAdminSession((await q.query('DELETE FROM admin_sessions WHERE hash = $1 RETURNING *', [hash])).rows[0]); },
  async removeForAdmin(q, adminId, exceptId = null) { await q.query('DELETE FROM admin_sessions WHERE admin_id = $1 AND ($2::text IS NULL OR id <> $2)', [adminId, exceptId]); },
  async purge(q, now, idleMs) { await q.query("DELETE FROM admin_sessions WHERE expires <= $1 OR (stage = 'full' AND last_seen <= $2)", [now, now - idleMs]); },
};

// ---------------------------------------------------------------- second-approver requests
const toApproval = r => r && {id: r.id, kind: r.kind, target: r.target, payload: r.payload || {}, reason: r.reason, requestedBy: r.requested_by, requestedAt: num(r.requested_at), status: r.status, decidedBy: r.decided_by, decidedAt: r.decided_at == null ? null : num(r.decided_at), decisionReason: r.decision_reason};
export const approvals = {
  async create(q, a) { await q.query('INSERT INTO admin_approvals (id, kind, target, payload, reason, requested_by, requested_at) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7)', [a.id, a.kind, a.target, J(a.payload), a.reason, a.requestedBy, a.requestedAt]); },
  // Marks pending requests for this item that were requested before `cutoff` as expired (frees the one-open-request slot).
  async expireStale(q, kind, target, cutoff) { await q.query("UPDATE admin_approvals SET status = 'expired', decided_at = $4 WHERE status = 'pending' AND kind = $1 AND target = $2 AND requested_at < $3", [kind, target, cutoff, Date.now()]); },
  async byId(q, id, {lock = false} = {}) { return toApproval((await q.query(`SELECT * FROM admin_approvals WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id])).rows[0]); },
  async decide(q, id, {status, decidedBy, decidedAt, decisionReason = null}) { await q.query('UPDATE admin_approvals SET status = $1, decided_by = $2, decided_at = $3, decision_reason = $4 WHERE id = $5', [status, decidedBy, decidedAt, decisionReason, id]); },
  async list(q, {status = '', kinds = []} = {}) {
    const vals = [kinds], where = ['kind = ANY($1)'];
    if (status) { vals.push(status); where.push(`status = $${vals.length}`); }
    return (await q.query(`SELECT * FROM admin_approvals WHERE ${where.join(' AND ')} ORDER BY requested_at DESC LIMIT 100`, vals)).rows.map(toApproval);
  },
};

// ---------------------------------------------------------------- audit chain
const toEntry = r => ({seq: num(r.seq), id: r.id, at: r.at, event: r.event, actor: r.actor ?? null, target: r.target ?? null, meta: r.meta ?? {}, kid: r.kid, prevHash: r.prev_hash, hash: r.hash});
const maxAudit = () => Number(process.env.AUDIT_MAX_ENTRIES || 0); // 0 = keep everything (the table scales; archiving is a follow-up)
// ADM-20: how many exports this administrator has downloaded since `sinceIso` (audit rows of data_exported).
export async function exportsSince(q, adminId, sinceIso) {
  return Number((await q.query("SELECT count(*) AS n FROM audit_log WHERE event = 'data_exported' AND actor->>'id' = $1 AND at >= $2", [adminId, sinceIso])).rows[0].n);
}
export const audit = {
  // Must run inside the transaction of the action it records: locks the chain head so appends are strictly serial.
  async append(q, input) {
    const c = (await q.query('SELECT seq, head FROM audit_chain WHERE id = 1 FOR UPDATE')).rows[0];
    const e = makeEntry({seq: num(c.seq), head: c.head}, input);
    await q.query('INSERT INTO audit_log (seq, id, at, event, actor, target, meta, kid, prev_hash, hash) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10)',
      [e.seq, e.id, e.at, e.event, J(e.actor), J(e.target), J(e.meta), e.kid, e.prevHash, e.hash]);
    await q.query('UPDATE audit_chain SET seq = $1, head = $2 WHERE id = 1', [e.seq, e.hash]);
    // Hot-store cap. Needs DELETE on audit_log, so leave AUDIT_MAX_ENTRIES unset when the app runs with the
    // insert-only role and run scripts/audit-retention.mjs with the retention role instead.
    if (maxAudit() > 0) await audit.trim(q, {maxEntries: maxAudit()});
    return e;
  },
  // Archive-then-delete: copies the oldest rows to audit_archive, deletes them, moves the chain anchor.
  // Keeps at most `maxEntries` rows (0 = no cap) and removes rows older than `retentionDays` (0 = no age limit).
  // The newest entry is never removed. Returns the number of rows archived.
  async trim(q, {maxEntries = 0, retentionDays = 0, now = Date.now()} = {}) {
    const c = (await q.query('SELECT seq, anchor_seq FROM audit_chain WHERE id = 1 FOR UPDATE')).rows[0];
    const head = num(c.seq);
    let cut = num(c.anchor_seq);
    if (maxEntries > 0 && head > maxEntries) cut = Math.max(cut, head - maxEntries);
    if (retentionDays > 0) {
      const old = (await q.query('SELECT max(seq) AS s FROM audit_log WHERE seq > 0 AND seq < $1 AND at < $2', [head, new Date(now - retentionDays * 86400000).toISOString()])).rows[0].s;
      if (old != null) cut = Math.max(cut, num(old));
    }
    if (cut <= num(c.anchor_seq)) return 0;
    const last = (await q.query('SELECT seq, hash FROM audit_log WHERE seq > 0 AND seq <= $1 AND hash IS NOT NULL ORDER BY seq DESC LIMIT 1', [cut])).rows[0];
    if (!last) return 0;
    await q.query('INSERT INTO audit_archive (seq, id, at, event, actor, target, meta, kid, prev_hash, hash, legacy) SELECT seq, id, at, event, actor, target, meta, kid, prev_hash, hash, legacy FROM audit_log WHERE seq > 0 AND seq <= $1 ON CONFLICT (seq) DO NOTHING', [last.seq]);
    const n = (await q.query('DELETE FROM audit_log WHERE seq > 0 AND seq <= $1', [last.seq])).rowCount;
    await q.query('UPDATE audit_chain SET anchor_seq = $1, anchor_hash = $2 WHERE id = 1', [last.seq, last.hash]);
    return n;
  },
  async list(q, {needle = '', event = '', actorType = '', page: p, pageSize} = {}) {
    const pg = page(p, pageSize), where = [], vals = [];
    if (event) { vals.push(event); where.push(`event = $${vals.length}`); }
    if (actorType) { vals.push(actorType); where.push(`COALESCE(actor->>'type', CASE WHEN legacy->>'userId' IS NOT NULL THEN 'user' END) = $${vals.length}`); }
    if (needle) { vals.push(like(needle)); const n = `$${vals.length}`; where.push(`(event ILIKE ${n} OR actor::text ILIKE ${n} OR target::text ILIKE ${n} OR meta::text ILIKE ${n} OR id IN (SELECT a.id FROM audit_log a JOIN admins ad ON ad.id = a.actor->>'id' WHERE ad.email ILIKE ${n}))`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const total = Number((await q.query(`SELECT count(*) AS n FROM audit_log ${w}`, vals)).rows[0].n);
    const rows = (await q.query(`SELECT * FROM audit_log ${w} ORDER BY seq DESC LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, vals)).rows.map(r => ({...toEntry(r), legacy: r.legacy}));
    return paged(rows, total, pg);
  },
  // Account erasure: detaches pre-chain (legacy) rows from a user. Touches only the `legacy` column, which is not part of
  // any entry hash, so the insert-only app role needs just UPDATE (legacy) on audit_log (docs/audit-roles.sql).
  async forgetUser(q, userId) { await q.query("UPDATE audit_log SET legacy = jsonb_set(legacy, '{userId}', 'null') WHERE hash IS NULL AND legacy->>'userId' = $1", [userId]); },
  async events(q) { return (await q.query('SELECT DISTINCT event FROM audit_log ORDER BY event')).rows.map(r => r.event); },
  // Streams the chain in pages so verification stays bounded in memory for very large logs.
  async verify(q, pageSize = 5000) {
    const c = (await q.query('SELECT * FROM audit_chain WHERE id = 1')).rows[0];
    const v = createVerifier({seq: num(c.seq), head: c.head, anchorSeq: num(c.anchor_seq), anchorHash: c.anchor_hash});
    let after = num(c.anchor_seq), ok = true;
    while (ok) {
      const rows = (await q.query('SELECT * FROM audit_log WHERE hash IS NOT NULL AND seq > $1 ORDER BY seq LIMIT $2', [after, pageSize])).rows;
      if (!rows.length) break;
      for (const r of rows) if (!v.push(toEntry(r))) { ok = false; break; }
      after = num(rows[rows.length - 1].seq);
    }
    const legacy = Number((await q.query('SELECT count(*) AS n FROM audit_log WHERE hash IS NULL')).rows[0].n);
    return v.finish({legacy});
  },
};

// ---------------------------------------------------------------- learning records
const toActivity = r => r && {id: r.id, ref: r.ref, kind: r.kind, title: r.title, skill: r.skill, words: r.words || [], summary: r.summary, metrics: r.metrics || {}, xp: num(r.xp), day: r.day, createdAt: iso(r.created_at)};
// FSRS state (migration 013) is added only when the card has it, so an SM-2 card has exactly the shape it always had.
const toCard = r => ({word: r.word, reps: num(r.reps), interval: num(r.interval_days), ease: num(r.ease), due: num(r.due), lapses: num(r.lapses), lastReviewed: num(r.last_reviewed),
  ...(r.stability != null && r.difficulty != null ? {stability: Number(r.stability), difficulty: Number(r.difficulty), fsrsState: r.fsrs_state == null ? 2 : Number(r.fsrs_state), fsrsStep: r.fsrs_step == null ? null : Number(r.fsrs_step)} : {})});
export const learning = {
  // Row lock on the learner: serializes one learner's learning writes (daily caps, card limits stay exact).
  async lockUser(q, userId) { await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]); },
  // Returns the current import flag under a row lock (null when the user no longer exists).
  async lockImportFlag(q, userId) { const r = (await q.query('SELECT learning_imported FROM users WHERE id = $1 FOR UPDATE', [userId])).rows[0]; return r ? !!r.learning_imported : null; },
  async setImported(q, userId) { await q.query('UPDATE users SET learning_imported = true WHERE id = $1', [userId]); },
  async insertActivity(q, a) {
    await q.query(`INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10::jsonb,$11,$12,$13)`,
      [a.id, a.userId, a.clientId, a.kind, a.ref, a.title, a.skill, J(a.words || []), a.summary || '', J(a.metrics || {}), a.xp, a.day, a.createdAt]);
  },
  async byClientId(q, userId, clientId) { return toActivity((await q.query('SELECT * FROM learning_activities WHERE user_id = $1 AND client_id = $2', [userId, clientId])).rows[0]); },
  async countXpActivitiesOnDay(q, userId, day) { return Number((await q.query("SELECT count(*) AS n FROM learning_activities WHERE user_id = $1 AND day = $2 AND xp > 0 AND kind <> 'legacy'", [userId, day])).rows[0].n); },
  async totalXp(q, userId) { return Number((await q.query('SELECT COALESCE(sum(xp), 0) AS n FROM learning_activities WHERE user_id = $1', [userId])).rows[0].n); },
  async activeDays(q, userId) { return (await q.query("SELECT DISTINCT day FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' ORDER BY day DESC LIMIT 400", [userId])).rows.map(r => r.day); },
  async lastActivityAt(q, userId) { return (await q.query("SELECT max(created_at) AS t FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy'", [userId])).rows[0].t; },
  // FEA-10: one session of one learner (null when it is not theirs), and their sessions before it (newest first).
  async activityById(q, userId, id) { return toActivity((await q.query("SELECT * FROM learning_activities WHERE user_id = $1 AND id = $2 AND kind <> 'legacy'", [userId, id])).rows[0]) || null; },
  // ordered by (created_at, id), so two sessions with the same time are still one before the other
  async activitiesBefore(q, userId, createdAt, id, limit) { return (await q.query("SELECT * FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' AND (created_at, id) < ($2::timestamptz, $3) ORDER BY created_at DESC, id DESC LIMIT $4", [userId, createdAt, id, limit])).rows.map(toActivity); },
  async recentActivities(q, userId, limit) { return (await q.query("SELECT * FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' ORDER BY created_at DESC, id LIMIT $2", [userId, limit])).rows.map(toActivity); },
  async history(q, userId, {page: p, pageSize} = {}) {
    const pg = page(p, pageSize);
    const total = Number((await q.query("SELECT count(*) AS n FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy'", [userId])).rows[0].n);
    const rows = (await q.query(`SELECT * FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' ORDER BY created_at DESC, id LIMIT ${pg.pageSize} OFFSET ${pg.offset}`, [userId])).rows.map(toActivity);
    return paged(rows, total, pg);
  },
  async evidence(q, userId) { return Object.fromEntries((await q.query("SELECT skill, count(*) AS n FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' GROUP BY skill", [userId])).rows.map(r => [r.skill, Number(r.n)])); },
  // All aggregates in ONE round trip (xp, active days for the streak, evidence per skill, completed refs, last activity).
  async summary(q, userId) {
    const r = (await q.query(`SELECT
      (SELECT COALESCE(sum(xp), 0) FROM learning_activities WHERE user_id = $1) AS xp,
      (SELECT COALESCE(json_agg(day ORDER BY day DESC), '[]'::json) FROM (SELECT DISTINCT day FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' ORDER BY day DESC LIMIT 400) d) AS days,
      (SELECT COALESCE(json_object_agg(skill, n), '{}'::json) FROM (SELECT skill, count(*) AS n FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' GROUP BY skill) e) AS evidence,
      (SELECT COALESCE(json_agg(ref ORDER BY ref), '[]'::json) FROM (SELECT DISTINCT ref FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy') c) AS completed,
      (SELECT max(created_at) FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy') AS last`, [userId])).rows[0];
    const j = v => typeof v === 'string' ? JSON.parse(v) : v;
    return {xp: Number(r.xp), days: j(r.days), evidence: Object.fromEntries(Object.entries(j(r.evidence)).map(([k, v]) => [k, Number(v)])), completed: j(r.completed), last: r.last};
  },
  async completedRefs(q, userId) { return (await q.query("SELECT DISTINCT ref FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' ORDER BY ref", [userId])).rows.map(r => r.ref); },
  async cards(q, userId) { return (await q.query('SELECT * FROM review_cards WHERE user_id = $1 ORDER BY due, word', [userId])).rows.map(toCard); },
  async dueCards(q, userId, now = Date.now()) { return (await q.query('SELECT * FROM review_cards WHERE user_id = $1 AND due <= $2 ORDER BY due, word', [userId, now])).rows.map(toCard); },
  // FEA-9: how many cards a learner has and how many are due, without reading the cards.
  async cardCounts(q, userId, now = Date.now()) { const r = (await q.query('SELECT count(*) AS n, count(*) FILTER (WHERE due <= $2) AS due FROM review_cards WHERE user_id = $1', [userId, now])).rows[0]; return {total: Number(r.n), due: Number(r.due)}; },
  async cardCount(q, userId) { return Number((await q.query('SELECT count(*) AS n FROM review_cards WHERE user_id = $1', [userId])).rows[0].n); },
  async cardForUpdate(q, userId, word) { const r = (await q.query('SELECT * FROM review_cards WHERE user_id = $1 AND word = $2 FOR UPDATE', [userId, word])).rows[0]; return r ? toCard(r) : null; },
  // onlyIfMissing: insert a new card, never overwrite an existing one. Returns true when a row was written.
  // stability/difficulty (FSRS, migration 013): written when the card carries them; an SM-2 write (no FSRS state) keeps
  // whatever FSRS state the row already has (it does not name those columns), so switching schedulers never drops data.
  // A card without FSRS state is written with the original SQL, which names only the SM-2 columns: it works before
  // migration 013 and after its down script, and never touches stability or difficulty (any FSRS state stays).
  // clearFsrs: an SM-2 write to a row that holds FSRS state also empties the four FSRS columns, so a later FSRS review
  // converts the current SM-2 card instead of reusing a stale stability. Only that case names the 013 columns; every
  // other SM-2 write is the original statement, so it works before migration 013 too.
  async upsertCard(q, userId, c, now, {onlyIfMissing = false, reviewed = false, clearFsrs = false} = {}) {
    const fs = Number.isFinite(c.stability) && Number.isFinite(c.difficulty);
    if (!fs) {
      const reset = clearFsrs && !onlyIfMissing ? ', stability = NULL, difficulty = NULL, fsrs_state = NULL, fsrs_step = NULL' : '';
      const r = await q.query(`INSERT INTO review_cards (user_id, word, reps, interval_days, ease, due, lapses, last_reviewed, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (user_id, word) DO ${onlyIfMissing ? 'NOTHING' : 'UPDATE SET reps = EXCLUDED.reps, interval_days = EXCLUDED.interval_days, ease = EXCLUDED.ease, due = EXCLUDED.due, lapses = EXCLUDED.lapses, last_reviewed = EXCLUDED.last_reviewed' + reset}`,
        [userId, c.word, c.reps | 0, c.interval | 0, c.ease, c.due, c.lapses | 0, reviewed ? now : null, now]);
      return r.rowCount > 0;
    }
    // FSRS state (migration 013): only a card that has it uses the wider statement
    const st = [1, 2, 3].includes(c.fsrsState) ? c.fsrsState : 2, sp = Number.isInteger(c.fsrsStep) && c.fsrsStep >= 0 ? c.fsrsStep : null;
    const r = await q.query(`INSERT INTO review_cards (user_id, word, reps, interval_days, ease, due, lapses, last_reviewed, created_at, stability, difficulty, fsrs_state, fsrs_step) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (user_id, word) DO ${onlyIfMissing ? 'NOTHING' : 'UPDATE SET reps = EXCLUDED.reps, interval_days = EXCLUDED.interval_days, ease = EXCLUDED.ease, due = EXCLUDED.due, lapses = EXCLUDED.lapses, last_reviewed = EXCLUDED.last_reviewed, stability = EXCLUDED.stability, difficulty = EXCLUDED.difficulty, fsrs_state = EXCLUDED.fsrs_state, fsrs_step = EXCLUDED.fsrs_step'}`,
      [userId, c.word, c.reps | 0, c.interval | 0, c.ease, c.due, c.lapses | 0, reviewed ? now : null, now, c.stability, c.difficulty, st, sp]);
    return r.rowCount > 0;
  },
  // C9: per-learner FSRS review history and fitted weights (migration 023).
  async reviewEventCount(q, userId) { return Number((await q.query('SELECT count(*) AS n FROM review_events WHERE user_id = $1', [userId])).rows[0].n); },
  async insertReviewEvent(q, e) {
    const r = await q.query('INSERT INTO review_events (user_id, word, reviewed_at, rating, quality, elapsed_days, prev) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id',
      [e.userId, e.word, e.reviewedAt, e.rating, e.quality, e.elapsedDays, J(e.prev)]);
    return Number(r.rows[0].id);
  },
  async reviewEvents(q, userId, limit = 800) {
    const r = await q.query('SELECT * FROM (SELECT * FROM review_events WHERE user_id = $1 ORDER BY reviewed_at DESC, id DESC LIMIT $2) x ORDER BY reviewed_at, id', [userId, Math.max(1, Math.min(2000, limit))]);
    return r.rows.map(x => ({word: x.word, reviewedAt: num(x.reviewed_at), rating: Number(x.rating), quality: Number(x.quality), elapsedDays: Number(x.elapsed_days), prev: typeof x.prev === 'string' ? JSON.parse(x.prev) : (x.prev || {})}));
  },
  async pruneReviewEvents(q, userId, keep = 1000) {
    return (await q.query('DELETE FROM review_events WHERE user_id = $1 AND id NOT IN (SELECT id FROM review_events WHERE user_id = $1 ORDER BY reviewed_at DESC, id DESC LIMIT $2)', [userId, keep])).rowCount;
  },
  async fsrsParams(q, userId) {
    const x = (await q.query('SELECT * FROM fsrs_params WHERE user_id = $1', [userId])).rows[0];
    if (!x) return null;
    const params = typeof x.params === 'string' ? JSON.parse(x.params) : x.params;
    return {params, fitted: !!x.fitted, fittedAt: num(x.fitted_at), reviewCount: Number(x.review_count), baselineLoss: x.baseline_loss == null ? null : Number(x.baseline_loss), fittedLoss: x.fitted_loss == null ? null : Number(x.fitted_loss)};
  },
  // Atomic fit slot: only one caller can claim a learner's fit for the interval. The row is created if needed, and
  // its fitted_at is moved only when the previous attempt is older than minIntervalMs. Returns true when claimed.
  async claimFsrsFit(q, userId, now, minIntervalMs) {
    const r = await q.query(`INSERT INTO fsrs_params (user_id, params, fitted, fitted_at, review_count) VALUES ($1, '[]'::jsonb, false, $2, 0)
      ON CONFLICT (user_id) DO UPDATE SET fitted_at = EXCLUDED.fitted_at
      WHERE fsrs_params.fitted_at < $2 - $3 RETURNING user_id`, [userId, now, minIntervalMs]);
    return r.rowCount > 0;
  },
  async saveFsrsParams(q, p) {
    await q.query(`INSERT INTO fsrs_params (user_id, params, fitted, fitted_at, review_count, baseline_loss, fitted_loss) VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7)
      ON CONFLICT (user_id) DO UPDATE SET params = EXCLUDED.params, fitted = EXCLUDED.fitted, fitted_at = EXCLUDED.fitted_at, review_count = EXCLUDED.review_count, baseline_loss = EXCLUDED.baseline_loss, fitted_loss = EXCLUDED.fitted_loss`,
      [p.userId, J(p.params), !!p.fitted, p.fittedAt, p.reviewCount, p.baselineLoss ?? null, p.fittedLoss ?? null]);
  },
  // FEA-5: the newest completed placement v2 attempt (kind placement, result version 2) after `since` (ISO time).
  async lastPlacementV2Since(q, userId, since) { const r = (await q.query("SELECT created_at FROM assessments WHERE user_id = $1 AND kind = 'placement' AND result->>'version' = '2' AND created_at > $2 ORDER BY created_at DESC LIMIT 1", [userId, since])).rows[0]; return r ? iso(r.created_at) : null; },
  // FEA-5: how many completed placement v2 attempts a learner has stored (all of them, not a window of rows).
  async placementV2Count(q, userId) { return Number((await q.query("SELECT count(*) AS n FROM assessments WHERE user_id = $1 AND kind = 'placement' AND result->>'version' = '2'", [userId])).rows[0].n); },
  async insertAssessment(q, a) { await q.query('INSERT INTO assessments (id, user_id, kind, answers, result, created_at) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6)', [a.id, a.userId, a.kind, J(a.answers), J(a.result), a.createdAt]); },
  async latestAssessment(q, userId) { const r = (await q.query('SELECT * FROM assessments WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 1', [userId])).rows[0]; return r ? {id: r.id, kind: r.kind, result: r.result, createdAt: iso(r.created_at)} : null; },
  // The latest real placement test only (kind 'placement'): an admin level override ('placement-override') is left out.
  async latestPlacement(q, userId) { const r = (await q.query("SELECT * FROM assessments WHERE user_id = $1 AND kind = 'placement' ORDER BY created_at DESC, id LIMIT 1", [userId])).rows[0]; return r ? {id: r.id, kind: r.kind, result: r.result, createdAt: iso(r.created_at)} : null; },
  async assessments(q, userId) { return (await q.query('SELECT id, kind, result, created_at FROM assessments WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 50', [userId])).rows.map(r => ({id: r.id, kind: r.kind, result: r.result, createdAt: iso(r.created_at)})); },
};

// ---------------------------------------------------------------- price book (migration 008)
const priceRow = r => ({id: r.id, plan: r.plan, term: r.term, currency: r.currency, amountMinor: Number(r.amount_minor), effectiveFrom: new Date(r.effective_from).toISOString(), createdAt: new Date(r.created_at).toISOString(), createdBy: r.created_by || null, reason: r.reason});
export const priceBook = {
  // The price in force at `at` for each plan, term and currency: the latest row whose effective_from has passed.
  async current(q, at = new Date().toISOString()) {
    return (await q.query(`SELECT DISTINCT ON (plan, term, currency) * FROM price_book WHERE effective_from <= $1
      ORDER BY plan, term, currency, effective_from DESC`, [at])).rows.map(priceRow);
  },
  async history(q, {limit = 200} = {}) { return (await q.query('SELECT * FROM price_book ORDER BY effective_from DESC, created_at DESC LIMIT $1', [limit])).rows.map(priceRow); },
  async add(q, p) {
    await q.query('INSERT INTO price_book (id, plan, term, currency, amount_minor, effective_from, created_by, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [p.id, p.plan, p.term, p.currency, p.amountMinor, p.effectiveFrom, p.createdBy, p.reason]);
  },
};
// ---------------------------------------------------------------- admin inbox (migration 009, server/alerts.js)
const isoOr = v => v ? new Date(v).toISOString() : null;
const toNotification = r => r && ({id: r.id, rule: r.rule, severity: r.severity, count: Number(r.count), firstSeenAt: isoOr(r.first_seen_at), lastSeenAt: isoOr(r.last_seen_at), resolvedAt: isoOr(r.resolved_at),
  ackedAt: isoOr(r.acked_at), ackedBy: r.acked_by || null, ackReason: r.ack_reason || null, snoozedUntil: isoOr(r.snoozed_until), snoozedBy: r.snoozed_by || null, snoozeReason: r.snooze_reason || null});
export const notifications = {
  // Raises (or refreshes) the alert of a rule. A rule that clears and comes back is a new occurrence: its earlier
  // acknowledgement and snooze no longer apply.
  async raise(q, {id, rule, severity, count, at}) {
    await q.query(`INSERT INTO admin_notifications (id, rule, dedupe_key, severity, count, first_seen_at, last_seen_at) VALUES ($1,$2,$2,$3,$4,$5,$5)
      ON CONFLICT (dedupe_key) DO UPDATE SET severity = EXCLUDED.severity, count = EXCLUDED.count, last_seen_at = EXCLUDED.last_seen_at,
        first_seen_at = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.first_seen_at ELSE EXCLUDED.first_seen_at END,
        acked_at = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.acked_at END,
        acked_by = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.acked_by END,
        ack_reason = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.ack_reason END,
        snoozed_until = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.snoozed_until END,
        snoozed_by = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.snoozed_by END,
        snooze_reason = CASE WHEN admin_notifications.resolved_at IS NULL THEN admin_notifications.snooze_reason END,
        resolved_at = NULL`, [id, rule, severity, count, at]);
  },
  async resolve(q, rule, at) { await q.query('UPDATE admin_notifications SET resolved_at = $2 WHERE dedupe_key = $1 AND resolved_at IS NULL', [rule, at]); },
  async list(q, {rules, limit = 100}) { return (await q.query('SELECT * FROM admin_notifications WHERE rule = ANY($1) ORDER BY resolved_at IS NOT NULL, last_seen_at DESC LIMIT $2', [rules, limit])).rows.map(toNotification); },
  async byId(q, id, {lock = false} = {}) { return toNotification((await q.query(`SELECT * FROM admin_notifications WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id])).rows[0]); },
  async ack(q, id, {by, reason, at}) { await q.query('UPDATE admin_notifications SET acked_at = $2, acked_by = $3, ack_reason = $4 WHERE id = $1', [id, at, by, reason]); },
  async snooze(q, id, {by, reason, until}) { await q.query('UPDATE admin_notifications SET snoozed_until = $2, snoozed_by = $3, snooze_reason = $4 WHERE id = $1', [id, until, by, reason]); },
};
// Counts the alert rules read (numbers only). olderThan: ISO time; approvalsSince: epoch ms (pending requests expire).
export async function alertCounts(q, {olderThan, approvalsSince}) {
  const r = (await q.query(`SELECT
    (SELECT count(*) FROM orders WHERE status = 'pending_contact' AND created_at < $1) AS orders_waiting,
    (SELECT count(*) FROM support_tickets WHERE status IN ('open', 'in_progress') AND created_at < $1) AS tickets_waiting`, [olderThan])).rows[0];
  // pending approvals per kind, so each role is shown only the kinds it can decide
  const kinds = (await q.query("SELECT kind, count(*) AS n FROM admin_approvals WHERE status = 'pending' AND requested_at >= $1 GROUP BY kind", [approvalsSince])).rows;
  return {approvalsByKind: Object.fromEntries(kinds.map(k => [k.kind, Number(k.n)])), ordersWaiting: Number(r.orders_waiting), ticketsWaiting: Number(r.tickets_waiting)};
}

// ---------------------------------------------------------------- analytics + meta + aggregates
export const analytics = {
  // traffic: 'live', 'test' or 'demo' (migration 007); metrics count live rows only.
  async add(q, e) { await q.query('INSERT INTO analytics_events (id, name, user_id, path, meta, at, traffic) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)', [e.id, e.name, e.userId, e.path, J(e.meta || {}), e.at, e.traffic || 'live']); },
  // user_id has no foreign key (anonymous visits have none), so account deletion removes these rows itself.
  async removeForUser(q, userId) { await q.query('DELETE FROM analytics_events WHERE user_id = $1', [userId]); },
  async purgeBefore(q, beforeIso) { return (await q.query('DELETE FROM analytics_events WHERE at < $1', [beforeIso])).rowCount; },
};
export const meta = {
  async get(q, key) { return (await q.query('SELECT value FROM meta WHERE key = $1', [key])).rows[0]?.value ?? null; },
  async set(q, key, value) { await q.query('INSERT INTO meta (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, J(value)]); },
  async remove(q, key) { await q.query('DELETE FROM meta WHERE key = $1', [key]); },
};
// ADM-19 win-back candidates (server/winback.js): active accounts with a verified email, whose last learning activity
// (legacy imports left out) falls between fromDay and toDay, with learning activity on at least minDays different days
// in total (the last active day counts as one), who have learning reminders on AND said yes to the account choice
// «العروض والأخبار» (preferences.marketing is true; it is off by default and a missing value is not a yes). Deleted
// accounts have no row, so they never appear. One WHERE (WINBACK_FROM) and one consent condition (CONTACT_OK) for the
// list and the counts, so they always agree. Ids, days and counts only.
const WINBACK_FROM = `FROM users u JOIN (
    SELECT user_id, max(day) AS last_day, count(*) AS activities, count(DISTINCT day) AS days FROM learning_activities WHERE kind <> 'legacy' GROUP BY user_id
  ) a ON a.user_id = u.id
  WHERE u.status = 'active' AND u.email_verified AND a.last_day >= $1 AND a.last_day <= $2 AND a.days >= $3`;
// Consent: reminders not turned off (on by default) AND an explicit yes to offers and news (off by default). Never NULL.
const CONTACT_OK = `((u.preferences->>'learning') IS DISTINCT FROM 'false' AND COALESCE((u.preferences->>'marketing') = 'true', false))`;
// Holdout in SQL, the same rule as winback.js inHoldout: the first 16 bits of sha256('winback-holdout-v1:' || id), mod 100.
const HOLDOUT_SQL = `(('x' || substr(encode(sha256(convert_to('winback-holdout-v1:' || u.id, 'UTF8')), 'hex'), 1, 4))::bit(16)::int % 100) < $4`;
export async function winbackCandidates(q, {fromDay, toDay, minDays, limit = 500}) {
  return (await q.query(`SELECT u.id, a.last_day, a.activities ${WINBACK_FROM} AND ${CONTACT_OK}
    ORDER BY a.last_day DESC, u.id LIMIT $4`, [fromDay, toDay, minDays, limit])).rows.map(r => ({id: r.id, lastDay: r.last_day, activities: Number(r.activities)}));
}
// All counts with SQL COUNT over every candidate (not over the capped list): eligible, held out, and left out because
// the learner turned reminders off or has not said yes to offers and news (optedOut, one number).
export async function winbackCounts(q, {fromDay, toDay, minDays, holdoutPercent}) {
  const r = (await q.query(`SELECT count(*) FILTER (WHERE ${CONTACT_OK}) AS eligible,
      count(*) FILTER (WHERE ${CONTACT_OK} AND ${HOLDOUT_SQL}) AS holdout,
      count(*) FILTER (WHERE NOT ${CONTACT_OK}) AS opted_out ${WINBACK_FROM}`, [fromDay, toDay, minDays, holdoutPercent])).rows[0];
  return {eligible: Number(r.eligible), holdout: Number(r.holdout), optedOut: Number(r.opted_out)};
}
// ADM-19 draft row lock: makes sure the row exists, then locks it, so two saves or a save and an approve never interleave.
export async function lockMeta(q, key) {
  await q.query("INSERT INTO meta (key, value) VALUES ($1, 'null'::jsonb) ON CONFLICT (key) DO NOTHING", [key]);
  return (await q.query('SELECT value FROM meta WHERE key = $1 FOR UPDATE', [key])).rows[0]?.value ?? null;
}
// ADM-10: daily KPI series by Cairo day (the learner day used for streaks and AI caps), from `sinceDay` (YYYY-MM-DD).
// Returns only days that have rows; the route fills the other days of the period with 0.
const CAIRO_DAY = col => `to_char(${col} AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD')`;
export async function kpiDaily(q, {sinceDay}) {
  const rows = async sql => (await q.query(sql, [sinceDay])).rows;
  // The filter compares the raw column with one instant (00:00 Cairo on sinceDay), so an index on the column can be used;
  // only the grouping converts to the Cairo day. Indexes: users.created_at -> users_created_at_idx (001);
  // orders.paid_at -> orders_paid_at_idx (006). learning_activities.day is a text day column; its index starts with
  // user_id (002), so this scan by day alone has no index yet.
  const START = `($1::date::timestamp AT TIME ZONE 'Africa/Cairo')`;
  const signups = await rows(`SELECT ${CAIRO_DAY('created_at')} AS day, count(*)::bigint AS n FROM users WHERE created_at >= ${START} GROUP BY 1`);
  const paid = await rows(`SELECT ${CAIRO_DAY('paid_at')} AS day, count(*)::bigint AS n, COALESCE(sum(amount) FILTER (WHERE currency = 'EGP'), 0)::bigint AS revenue,
      COALESCE(sum(amount_minor) FILTER (WHERE currency = 'USD'), 0)::bigint AS usd_minor FROM orders WHERE status = 'paid' AND paid_at >= ${START} GROUP BY 1`);
  const active = await rows(`SELECT day, count(DISTINCT user_id)::bigint AS n FROM learning_activities WHERE kind <> 'legacy' AND day >= $1 GROUP BY day`);
  const map = (list, f = r => Number(r.n)) => Object.fromEntries(list.map(r => [r.day, f(r)]));
  return {signups: map(signups), paidOrders: map(paid), revenueEGP: map(paid, r => Number(r.revenue)), revenueUSD: map(paid, r => Number(r.usd_minor) / 100), activeLearners: map(active)};
}

// ADM-12: raw counts for the learning-quality report (server/quality.js hides small counts). Aggregates only: no
// learner id, name or typed text leaves this function. Legacy imports are left out, as in the KPIs.
// knownRefs: lesson ids of the app; any other ref is counted as 'other', so a made-up ref is never named.
export async function learningQuality(q, {sinceDay, idleBeforeDay, knownRefs}) {
  const rows = async (sql, params) => (await q.query(sql, params)).rows;
  const REF = `CASE WHEN ref = ANY($2::text[]) THEN ref ELSE 'other' END`;
  const active = await rows(`SELECT count(DISTINCT user_id)::bigint AS n FROM learning_activities WHERE kind <> 'legacy' AND day >= $1`, [sinceDay]);
  const lessons = await rows(`SELECT ${REF} AS ref, count(DISTINCT user_id)::bigint AS learners, count(*)::bigint AS completions
    FROM learning_activities WHERE kind <> 'legacy' AND day >= $1 GROUP BY 1`, [sinceDay, knownRefs]);
  // drop-off: a learner whose most recent activity (ever) is this lesson, done in the period but before idleBeforeDay
  const stopped = await rows(`SELECT ${REF} AS ref, count(*)::bigint AS n FROM (
      SELECT DISTINCT ON (user_id) user_id, ref, day FROM learning_activities WHERE kind <> 'legacy' ORDER BY user_id, created_at DESC, id DESC
    ) last WHERE day >= $1 AND day < $3 GROUP BY 1`, [sinceDay, knownRefs, idleBeforeDay]);
  const questions = await rows(`SELECT d->>'id' AS id, count(*)::bigint AS attempts, count(DISTINCT a.user_id)::bigint AS learners,
      count(*) FILTER (WHERE d->>'correct' = 'true')::bigint AS correct
    FROM assessments a CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.result->'detail') = 'array' THEN a.result->'detail' ELSE '[]'::jsonb END) d
    WHERE ${CAIRO_DAY('a.created_at')} >= $1 GROUP BY 1`, [sinceDay]);
  // last_reviewed is epoch ms: the period starts at Cairo midnight of sinceDay, with Cairo's own offset that day
  // (summer time included), computed by the database.
  // grouped by lower(word): 'Luggage' and 'luggage' are one word with one learner count
  const errors = await rows(`SELECT lower(word) AS word, count(DISTINCT user_id)::bigint AS learners, sum(lapses)::bigint AS lapses FROM review_cards
    WHERE lapses >= 2 AND last_reviewed >= (extract(epoch from ($1::date::timestamp AT TIME ZONE 'Africa/Cairo')) * 1000)::bigint GROUP BY lower(word)`, [sinceDay]);
  const N = v => Number(v || 0);
  return {
    activeLearners: N(active[0]?.n),
    lessons: lessons.map(r => ({ref: r.ref, learners: N(r.learners), completions: N(r.completions)})),
    stopped: Object.fromEntries(stopped.map(r => [r.ref, N(r.n)])),
    questions: questions.map(r => ({id: r.id, attempts: N(r.attempts), learners: N(r.learners), correct: N(r.correct)})),
    errors: errors.map(r => ({word: r.word, learners: N(r.learners), lapses: N(r.lapses)})),
  };
}

export async function overview(q, now = Date.now()) {
  const r = (await q.query(`SELECT
    (SELECT count(*) FROM users) AS users,
    (SELECT count(*) FROM users WHERE status = 'suspended') AS suspended,
    (SELECT count(*) FROM users WHERE email_verified) AS verified,
    (SELECT count(*) FROM entitlements WHERE expires_at > $1) AS active_entitlements,
    (SELECT count(*) FROM orders WHERE status = 'paid') AS paid_orders,
    (SELECT count(*) FROM orders WHERE status IN ('pending_contact', 'pending_payment')) AS pending_orders,
    (SELECT count(*) FROM orders WHERE status = 'refunded') AS refunded_orders,
    (SELECT COALESCE(sum(amount), 0) FROM orders WHERE status = 'paid' AND currency = 'EGP') AS revenue,
    (SELECT count(*) FROM support_tickets WHERE status IN ('open', 'in_progress')) AS open_tickets,
    (SELECT count(*) FROM leads WHERE status = 'new') AS new_leads`, [now])).rows[0];
  return {users: +r.users, suspended: +r.suspended, verified: +r.verified, activeEntitlements: +r.active_entitlements, paidOrders: +r.paid_orders, pendingOrders: +r.pending_orders,
    refundedOrders: +r.refunded_orders, revenuePaidEGP: +r.revenue, openTickets: +r.open_tickets, newLeads: +r.new_leads};
}

// ---------------------------------------------------------------- curriculum (migration 010, FEA-1)
// Units hold lessons, lessons hold exercises; each row is a draft or published. LEARNER READS (published*) return a row
// only when it AND every parent above it is published, and never an exercise's answer key. ADMIN functions (list*,
// get*, create*, update*, setStatus, remove*) see every row; no route uses them yet (the admin screen comes later).
// Order: `position`, then `id`, so equal positions still come out the same way every time.
// Nothing reads these tables in the app yet: learners still use client/src/data.js (see docs/CURRICULUM.md).
// Tables are curriculum_units, curriculum_lessons and curriculum_exercises; the short names below are only the repo's own keys.
export const CURRICULUM_STATUSES = ['draft', 'published'];
// The answer key is its own column (answer_key). Learner reads NAME the columns they select and leave answer_key out, so
// there is no deny-list to keep up to date. As a second guard, content (the public part) is refused on write when any
// object inside it uses one of these answer-like key names: put those in answerKey instead.
export const ANSWER_LIKE_KEYS = ['answer', 'answers', 'solution', 'correct', 'isCorrect', 'correctIndex', 'correctIndexes', 'accept', 'expected'];
const hasAnswerKey = v => Array.isArray(v) ? v.some(hasAnswerKey) : v && typeof v === 'object' ? Object.keys(v).some(k => ANSWER_LIKE_KEYS.includes(k) || hasAnswerKey(v[k])) : false;
const checkPublicContent = c => { if (hasAnswerKey(c)) throw Error('exercise content is public: put answers in answerKey, not in content'); return c ?? {}; };
const T = table => 'curriculum_' + table; // table names come only from the CUR_TABLES keys below, never from a caller
// Learner reads name their columns (no SELECT * or alias.* in any published* function; tests/curriculum.test.mjs checks the source).
const UNIT_PUBLIC = 'id, slug, title, summary, level, position, status, published_at, created_at, updated_at';
const LESSON_PUBLIC = 'l.id, l.unit_id, l.slug, l.title, l.summary, l.level, l.position, l.status, l.published_at, l.created_at, l.updated_at';
const EXERCISE_PUBLIC = 'e.id, e.lesson_id, e.kind, e.position, e.content, e.status, e.published_at, e.created_at, e.updated_at'; // no answer_key
// a missing row maps to null (not undefined), so callers can test === null
const cRow = r => ({id: r.id, slug: r.slug, title: r.title, summary: r.summary, level: r.level, position: r.position, status: r.status, publishedAt: iso(r.published_at), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at)});
const toUnit = r => r ? cRow(r) : null;
const toLesson = r => r ? {...cRow(r), unitId: r.unit_id, ...(r.unit_slug !== undefined && {unitSlug: r.unit_slug})} : null;
// answerKey is returned only when the row has the column (admin reads select *; learner reads never select it)
const toExercise = r => !r ? null : {id: r.id, lessonId: r.lesson_id, kind: r.kind, position: r.position, content: r.content ?? {}, status: r.status, publishedAt: iso(r.published_at), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
  ...(r.answer_key !== undefined && {answerKey: r.answer_key ?? {}}), ...(r.lesson_slug !== undefined && {lessonSlug: r.lesson_slug})};
// table -> the columns a caller may set (camelCase key -> column)
const CUR_TABLES = {
  units: {slug: 'slug', title: 'title', summary: 'summary', level: 'level', position: 'position'},
  lessons: {unitId: 'unit_id', slug: 'slug', title: 'title', summary: 'summary', level: 'level', position: 'position'},
  exercises: {lessonId: 'lesson_id', kind: 'kind', position: 'position', content: 'content', answerKey: 'answer_key'},
};
const JSON_COLS = ['content', 'answer_key'];
const curValue = (col, v) => col === 'content' ? J(checkPublicContent(v)) : col === 'answer_key' ? J(v ?? {}) : v;
// `v.id` exists only for the importer and for tests. A route must NEVER pass an id from a request body: let this function
// make one, so a caller cannot choose (or overwrite the guess of) a row id.
const curCreate = async (q, table, v) => {
  const map = CUR_TABLES[table], keys = Object.keys(map).filter(k => v[k] !== undefined), cols = keys.map(k => map[k]);
  const vals = keys.map(k => curValue(map[k], v[k])), id = v.id || randomUUID();
  // new rows are always drafts; publishing is a separate step (setStatus)
  await q.query(`INSERT INTO ${T(table)} (id, ${cols.join(', ')}) VALUES ($1, ${cols.map((c, i) => `$${i + 2}${JSON_COLS.includes(c) ? '::jsonb' : ''}`).join(', ')})`, [id, ...vals]);
  return id;
};
const curUpdate = async (q, table, id, patch) => {
  const map = CUR_TABLES[table], keys = Object.keys(patch), bad = keys.find(k => !Object.hasOwn(map, k)); // own keys only: 'constructor' and '__proto__' are not columns
  if (bad !== undefined) throw Error(`unknown ${table} field ${bad}`);
  // an explicit undefined must never reach the database (content and answerKey would be wiped to {}): leave the key out to keep a column
  const missing = keys.find(k => patch[k] === undefined);
  if (missing !== undefined) throw Error(`${table} field ${missing} is undefined: leave the key out to leave the column alone`);
  if (!keys.length) return false;
  const sets = keys.map((k, i) => `${map[k]} = $${i + 2}${JSON_COLS.includes(map[k]) ? '::jsonb' : ''}`), vals = keys.map(k => curValue(map[k], patch[k]));
  return (await q.query(`UPDATE ${T(table)} SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, [id, ...vals])).rowCount === 1;
};
const curStatus = async (q, table, id, status) => {
  if (!CURRICULUM_STATUSES.includes(status)) throw Error('status must be draft or published');
  return (await q.query(`UPDATE ${T(table)} SET status = $2, published_at = CASE WHEN $2 = 'published' THEN COALESCE(published_at, now()) ELSE NULL END, updated_at = now() WHERE id = $1`, [id, status])).rowCount === 1;
};
const curRemove = async (q, table, id) => (await q.query(`DELETE FROM ${T(table)} WHERE id = $1`, [id])).rowCount === 1; // a unit or lesson that still has children is refused by the foreign key
export const curriculum = {
  // ---- learner reads: published only, inside published parents
  async publishedUnits(q) { return (await q.query(`SELECT ${UNIT_PUBLIC} FROM curriculum_units WHERE status = 'published' ORDER BY position, id`)).rows.map(toUnit); },
  async publishedLessons(q, unitSlug) {
    return (await q.query(`SELECT ${LESSON_PUBLIC}, u.slug AS unit_slug FROM curriculum_lessons l JOIN curriculum_units u ON u.id = l.unit_id
      WHERE u.status = 'published' AND l.status = 'published' AND u.slug = $1 ORDER BY l.position, l.id`, [unitSlug])).rows.map(toLesson);
  },
  async publishedLesson(q, slug) {
    return toLesson((await q.query(`SELECT ${LESSON_PUBLIC}, u.slug AS unit_slug FROM curriculum_lessons l JOIN curriculum_units u ON u.id = l.unit_id
      WHERE u.status = 'published' AND l.status = 'published' AND l.slug = $1`, [slug])).rows[0]);
  },
  // the learner read names its columns (EXERCISE_PUBLIC): answer_key is never selected
  async publishedExercises(q, lessonSlug) {
    return (await q.query(`SELECT ${EXERCISE_PUBLIC}, l.slug AS lesson_slug FROM curriculum_exercises e JOIN curriculum_lessons l ON l.id = e.lesson_id JOIN curriculum_units u ON u.id = l.unit_id
      WHERE u.status = 'published' AND l.status = 'published' AND e.status = 'published' AND l.slug = $1 ORDER BY e.position, e.id`, [lessonSlug])).rows.map(toExercise);
  },
  // units with their lessons (no exercises), in order: one query for the learner's path screen
  async publishedTree(q) {
    const rows = (await q.query(`SELECT u.id AS u_id, u.slug AS u_slug, u.title AS u_title, u.summary AS u_summary, u.level AS u_level, u.position AS u_position,
        l.id AS l_id, l.slug AS l_slug, l.title AS l_title, l.summary AS l_summary, l.level AS l_level, l.position AS l_position
      FROM curriculum_units u LEFT JOIN curriculum_lessons l ON l.unit_id = u.id AND l.status = 'published' WHERE u.status = 'published'
      ORDER BY u.position, u.id, l.position, l.id`)).rows;
    const units = [], byId = new Map();
    for (const r of rows) {
      if (!byId.has(r.u_id)) { const u = {id: r.u_id, slug: r.u_slug, title: r.u_title, summary: r.u_summary, level: r.u_level, position: r.u_position, lessons: []}; byId.set(r.u_id, u); units.push(u); }
      if (r.l_id) byId.get(r.u_id).lessons.push({id: r.l_id, slug: r.l_slug, title: r.l_title, summary: r.l_summary, level: r.l_level, position: r.l_position});
    }
    return units;
  },
  // ---- admin reads: every row, drafts included
  async listUnits(q) { return (await q.query('SELECT * FROM curriculum_units ORDER BY position, id')).rows.map(toUnit); },
  async listLessons(q, unitId) { return (await q.query('SELECT * FROM curriculum_lessons WHERE unit_id = $1 ORDER BY position, id', [unitId])).rows.map(toLesson); },
  async listExercises(q, lessonId) { return (await q.query('SELECT * FROM curriculum_exercises WHERE lesson_id = $1 ORDER BY position, id', [lessonId])).rows.map(toExercise); }, // admin: includes answerKey
  async getUnit(q, id) { return toUnit((await q.query('SELECT * FROM curriculum_units WHERE id = $1', [id])).rows[0]); },
  async getLesson(q, id) { return toLesson((await q.query('SELECT * FROM curriculum_lessons WHERE id = $1', [id])).rows[0]); },
  async getExercise(q, id) { return toExercise((await q.query('SELECT * FROM curriculum_exercises WHERE id = $1', [id])).rows[0]); }, // admin: includes answerKey
  // ---- admin writes (all take the caller's transaction handle; creating always makes a draft)
  createUnit: (q, v) => curCreate(q, 'units', v), updateUnit: (q, id, patch) => curUpdate(q, 'units', id, patch), setUnitStatus: (q, id, s) => curStatus(q, 'units', id, s), removeUnit: (q, id) => curRemove(q, 'units', id),
  createLesson: (q, v) => curCreate(q, 'lessons', v), updateLesson: (q, id, patch) => curUpdate(q, 'lessons', id, patch), setLessonStatus: (q, id, s) => curStatus(q, 'lessons', id, s), removeLesson: (q, id) => curRemove(q, 'lessons', id),
  createExercise: (q, v) => curCreate(q, 'exercises', v), updateExercise: (q, id, patch) => curUpdate(q, 'exercises', id, patch), setExerciseStatus: (q, id, s) => curStatus(q, 'exercises', id, s), removeExercise: (q, id) => curRemove(q, 'exercises', id),
};

// ---------------------------------------------------------------- wallet record ledger (migration 011, row 36)
// A RECORD of credits, refunds and payment records, in integer piastres (EGP only). It never moves money and calls no
// provider. APPEND-ONLY: this object has insert and reads, and deliberately no update, delete or remove function (a
// correction is a new 'adjustment' row); the table also refuses UPDATE, DELETE and TRUNCATE in the database. The balance
// is computed from the rows, never stored (netRecorded: a record, not a spendable balance). `reason` is free text: it must not
// hold personal data (name, email, phone, card), because ledger rows are kept after an account is deleted. No route or screen
// uses it yet. A route that calls insert must check a
// permission, require a step-up and a reason, and write an audit row in the same transaction (see docs/WALLET.md).
export const WALLET_KINDS = ['credit', 'refund', 'payment_record', 'adjustment'];
const WALLET_MAX = 100000000000; // 1,000,000,000.00 EGP in piastres: a typo guard well inside JS safe integers
const wBad = message => Object.assign(Error(message), {status: 400});
const toWallet = r => r ? {seq: num(r.seq), id: r.id, userId: r.user_id, kind: r.kind, amountPiastres: num(r.amount_piastres), currency: r.currency, orderReference: r.order_reference, actor: {type: r.actor_type, id: r.actor_id}, reason: r.reason, idempotencyKey: r.idempotency_key, createdAt: iso(r.created_at)} : null;
const WALLET_COLUMNS = 'seq, id, user_id, kind, amount_piastres, currency, order_reference, actor_type, actor_id, reason, idempotency_key, created_at';
const WALLET_KEY_RE = /^[A-Za-z0-9_.:-]{8,100}$/;
export const wallet = {
  // Appends one row and returns it. Checks the same rules as the table (a bad row is refused before it reaches SQL).
  // idempotencyKey (8 to 100 of A-Z a-z 0-9 _ . : -) is REQUIRED for credit, refund and adjustment: a retry or a double click with the
  // same key and the same data returns the row that already exists (with replayed: true) and writes nothing; the same key with
  // different data is refused (409). A route must not write a second audit row for a replay. A payment_record may leave the key
  // out: it is guarded by "one per order" (a second one for the order is refused, 409).
  async insert(q, {userId, kind, amountPiastres, orderReference = null, actor, reason, idempotencyKey = null}) {
    if (typeof userId !== 'string' || !userId) throw wBad('userId is required.');
    if (!WALLET_KINDS.includes(kind)) throw wBad('kind must be credit, refund, payment_record or adjustment.');
    if (!Number.isSafeInteger(amountPiastres) || amountPiastres === 0 || Math.abs(amountPiastres) > WALLET_MAX) throw wBad('amountPiastres must be a non-zero whole number of piastres.');
    if ((kind === 'credit' || kind === 'payment_record') && amountPiastres < 0) throw wBad(`${kind} must be positive.`);
    if (kind === 'refund' && amountPiastres > 0) throw wBad('refund must be negative.');
    if (orderReference !== null && (typeof orderReference !== 'string' || !orderReference)) throw wBad('orderReference must be text or null.');
    if (kind === 'payment_record' && orderReference === null) throw wBad('A payment record must name its order (orderReference).');
    if (!actor || !['admin', 'system'].includes(actor.type) || (actor.type === 'admin' && (typeof actor.id !== 'string' || !actor.id))) throw wBad('actor must be {type: "admin", id} or {type: "system"}.');
    const why = typeof reason === 'string' ? reason.trim() : '';
    if (why.length < 5 || why.length > 500) throw wBad('A reason of 5 to 500 characters is required.');
    if (idempotencyKey !== null && (typeof idempotencyKey !== 'string' || !WALLET_KEY_RE.test(idempotencyKey))) throw wBad('idempotencyKey must be 8 to 100 characters of letters, digits and _ . : -');
    if (idempotencyKey === null && kind !== 'payment_record') throw wBad(`A ${kind} needs an idempotencyKey (the same key makes a retry safe).`);
    const id = randomUUID(), actorId = actor.type === 'admin' ? actor.id : null;
    let row;
    try {
      // ON CONFLICT on the key: a second insert with the same key (even at the same moment, in another transaction) waits for the first, then does nothing
      row = (await q.query(`INSERT INTO wallet_ledger (id, user_id, kind, amount_piastres, order_reference, actor_type, actor_id, reason, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (idempotency_key) DO NOTHING RETURNING ${WALLET_COLUMNS}`, [id, userId, kind, amountPiastres, orderReference, actor.type, actorId, why, idempotencyKey])).rows[0];
    } catch (e) {
      if (e?.code === '23505') throw Object.assign(Error('A payment record for this order already exists.'), {status: 409});
      throw e;
    }
    if (row) return toWallet(row);
    const old = toWallet((await q.query(`SELECT ${WALLET_COLUMNS} FROM wallet_ledger WHERE idempotency_key = $1`, [idempotencyKey])).rows[0]);
    const same = old && old.userId === userId && old.kind === kind && old.amountPiastres === amountPiastres && old.orderReference === orderReference && old.actor.type === actor.type && old.actor.id === actorId && old.reason === why;
    if (!same) throw Object.assign(Error('This idempotencyKey was already used for a different entry.'), {status: 409});
    return {...old, replayed: true};
  },
  // newest first; `limit` is capped at 200
  async listForUser(q, userId, {limit = 50} = {}) { return (await q.query(`SELECT ${WALLET_COLUMNS} FROM wallet_ledger WHERE user_id = $1 ORDER BY seq DESC LIMIT $2`, [userId, Math.min(Math.max(Number(limit) || 50, 1), 200)])).rows.map(toWallet); },
  async forOrder(q, orderReference) { return (await q.query(`SELECT ${WALLET_COLUMNS} FROM wallet_ledger WHERE order_reference = $1 ORDER BY seq`, [orderReference])).rows.map(toWallet); },
  // The NET OF EVERYTHING RECORDED for this user, in piastres (computed each time; 0 when there are no rows). It is a
  // statement of what was recorded, NOT an amount the learner may spend: never use it as a spend limit or an "available
  // balance". That is why it is not called balance.
  async netRecorded(q, userId) { return num((await q.query('SELECT COALESCE(sum(amount_piastres), 0) AS b FROM wallet_ledger WHERE user_id = $1', [userId])).rows[0].b); },
  // the same rows grouped by kind: {credit, refund, payment_record, adjustment} in piastres (0 for a kind with no rows)
  async totals(q, userId) {
    const out = Object.fromEntries(WALLET_KINDS.map(k => [k, 0]));
    for (const r of (await q.query('SELECT kind, sum(amount_piastres) AS t FROM wallet_ledger WHERE user_id = $1 GROUP BY kind', [userId])).rows) out[r.kind] = num(r.t);
    return out;
  },
};

// C14: friends and duels live in their own module, re-exported here so callers keep one repo import.
export {social} from './social.js';
export {teacher} from './teacher.js';
