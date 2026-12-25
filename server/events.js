// ADM-11: event catalog and metric dictionary for POST /api/events (first-party usage events).
// What may be stored: a catalog name, a known page name, and only the meta keys the catalog lists, each one value of a
// fixed list or a small whole number. No free string fits, so no password, message, email, token or other typed text
// can be stored. Every event needs analytics consent (SHC-4, server/operations.js: header X-Consent-Analytics: 1, sent
// only after the visitor chose "السماح بالقياس"); without it the answer is 403 and nothing is stored. Each row is marked
// live, test or demo; metrics count live only.

import {planIds, PLAN_ID} from './catalog.js';
import {environmentName, isProduction} from '../client/src/environment.js';

const INT = v => Number.isInteger(v) && v >= 0 && v <= 100000 ? v : undefined;
const PLAN = v => typeof v === 'string' && PLAN_ID.test(v) && planIds().includes(v) ? v : undefined; // the plan catalog
const ONE_OF = list => v => list.includes(v) ? v : undefined;

// The call-to-action buttons that may be counted. No screen sends cta yet; a new button is added here first.
export const CTA_IDS = ['hero-start', 'header-start', 'header-sign-in', 'plan-essential', 'plan-plus', 'contact-send'];
// Learning activities: the scenario ids (client/src/data.js scenarios) and the practice areas.
export const ACTIVITY_IDS = ['airport', 'cafe', 'interview', 'investor', 'hotel', 'client', 'coach', 'pronunciation', 'writing', 'story', 'review'];
// Hash routes of the app (client/src/pageMeta.js ARABIC_PAGES, WORKSPACE_PAGES, and admin). tests/events.test.mjs
// fails when the client has a page that is missing here.
export const PAGES = ['landing', 'languages', 'method', 'pricing', 'groups', 'contact', 'faq', 'about', 'account', 'support', 'privacy', 'terms', 'resources', 'placement',
  'forgot-password', 'reset-password', 'verify-email', 'payment-result', 'refund', 'acceptable', 'accessibility', 'data',
  'home', 'path', 'coach', 'practice', 'world', 'review', 'progress', 'pronunciation', 'writing', 'story', 'group', 'friends', 'classes', 'settings', 'engines', 'admin', 'situations', 'voice', 'achievements', 'course', 'library', 'lesson', 'reader'];

export const EVENT_CATALOG = {
  page_view: {description: 'A page or screen was opened.', meta: {}},
  cta: {description: 'A call-to-action button was pressed.', meta: {id: v => CTA_IDS.includes(v) || (typeof v === 'string' && v.startsWith('plan-') && PLAN(v.slice(5))) ? v : undefined}},
  lesson_start: {description: 'A learning activity was started.', meta: {activity: ONE_OF(ACTIVITY_IDS)}},
  lesson_complete: {description: 'A learning activity was finished.', meta: {activity: ONE_OF(ACTIVITY_IDS), xp: INT}},
  checkout_start: {description: 'Checkout was opened for a plan.', meta: {plan: PLAN, term: ONE_OF(['monthly', 'yearly'])}},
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

// Only a known page name is kept, as '/#<page>' ('/' with no hash is the landing page). The query string and anything
// after the first hash segment are dropped (they can carry tokens): '/#reset-password/abc?x' -> '/#reset-password'.
// Any other path is stored as null.
export function cleanPath(p) {
  const [base, hash] = String(p ?? '').split('#');
  if (!['', '/', '/index.html'].includes(base.split('?')[0])) return null;
  const page = (hash ?? '').split('?')[0].split('/')[0] || 'landing';
  return page === 'landing' ? '/' : PAGES.includes(page) ? '/#' + page : null;
}

// live, test or demo. The environment follows the rule shared with the console's environment bar
// (client/src/environment.js): APP_ENV, else NODE_ENV; development, test, staging and local are test copies, any
// other name (production, prod, live ...) is production. Demo: a production request marked as a demo (presentations,
// sales walkthroughs) with header X-Usam-Traffic: demo or body.traffic 'demo'.
export function trafficOf(req, env = process.env) {
  if (!isProduction(environmentName(env))) return 'test';
  const marked = String(req.get?.('x-usam-traffic') || req.body?.traffic || '').toLowerCase();
  return marked === 'demo' ? 'demo' : marked === 'test' ? 'test' : 'live';
}
