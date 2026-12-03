// ADM-11: event catalog and metric dictionary for POST /api/events (first-party usage events).
// What may be stored: a catalog name, a cleaned path (no query string), and only the meta keys the catalog lists,
// each of a fixed shape (short id, small whole number or one value of a list). Free text never fits these shapes, so
// no password, message, email or other typed text can be stored. Events need analytics consent (the browser sends
// consent: 'analytics', set only after the visitor chose "السماح بالقياس"); without it nothing is stored.
// Each row is marked live, test or demo, and every metric counts live traffic only.

const ID = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : undefined;
const INT = v => Number.isInteger(v) && v >= 0 && v <= 100000 ? v : undefined;
const ONE_OF = list => v => list.includes(v) ? v : undefined;

export const EVENT_CATALOG = {
  page_view: {description: 'A page or screen was opened.', meta: {}},
  cta: {description: 'A call-to-action button was pressed.', meta: {id: ID}},
  lesson_start: {description: 'A learning activity was started.', meta: {activity: ID}},
  lesson_complete: {description: 'A learning activity was finished.', meta: {activity: ID, xp: INT}},
  checkout_start: {description: 'Checkout was opened for a plan.', meta: {plan: ONE_OF(['essential', 'plus']), term: ONE_OF(['monthly', 'yearly'])}},
  support_open: {description: 'The help centre or a support form was opened.', meta: {category: ONE_OF(['account', 'payment', 'learning', 'technical', 'other'])}},
  consent: {description: "The visitor's privacy choice (stored without a user id).", meta: {choice: ONE_OF(['necessary', 'analytics'])}},
};

// Each metric: what it counts, from which event, how. All metrics read traffic = 'live' only.
export const METRIC_DICTIONARY = [
  {id: 'page_views', event: 'page_view', count: 'rows per Cairo day', note: 'live traffic only; with analytics consent only'},
  {id: 'cta_clicks', event: 'cta', count: 'rows per Cairo day, by meta.id'},
  {id: 'lessons_started', event: 'lesson_start', count: 'rows per Cairo day, by meta.activity'},
  {id: 'lessons_completed', event: 'lesson_complete', count: 'rows per Cairo day, by meta.activity'},
  {id: 'checkout_starts', event: 'checkout_start', count: 'rows per Cairo day, by meta.plan and meta.term'},
  {id: 'support_opens', event: 'support_open', count: 'rows per Cairo day, by meta.category'},
  {id: 'analytics_opt_in_share', event: 'consent', count: "rows with meta.choice = 'analytics' divided by all consent rows"},
];

// Keeps only the catalog keys, each in its fixed shape. Anything else is dropped.
export function cleanMeta(name, meta) {
  const spec = Object.hasOwn(EVENT_CATALOG, name) ? EVENT_CATALOG[name].meta : {};
  const out = {};
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return out;
  for (const [k, check] of Object.entries(spec)) { const v = check(meta[k]); if (v !== undefined) out[k] = v; }
  return out;
}

// The path without query string or fragment parameters (they can carry tokens): '/#reset-password/abc?x' -> '/#reset-password'.
export function cleanPath(p) {
  const s = String(p ?? '').split('?')[0];
  const [base, hash] = s.split('#');
  const route = hash === undefined ? '' : '#' + hash.split('/')[0];
  const out = (base || '/') + route;
  return /^[A-Za-z0-9/#_.-]{1,120}$/.test(out) ? out : null;
}

// live, test or demo. Test: any server that is not production. Demo: a request marked as a demo (presentations,
// sales walkthroughs) with header X-Usam-Traffic: demo or body.traffic 'demo'.
export function trafficOf(req, env = process.env) {
  if (env.NODE_ENV !== 'production') return 'test';
  const marked = String(req.get?.('x-usam-traffic') || req.body?.traffic || '').toLowerCase();
  return marked === 'demo' ? 'demo' : marked === 'test' ? 'test' : 'live';
}
