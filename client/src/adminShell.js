// ADM-5 admin shell: navigation groups, the environment bar, and the "stale data" rule. Pure, so
// tests/admin-shell.test.mjs can run it in Node. The screens themselves live in Admin.jsx.
import {isProduction} from './environment.js';

// Sections by job. A section id that is not listed (a screen added later) goes to the last group, so it is never lost.
export const NAV_GROUPS = [
  {id: 'ops', label: 'Operations', ids: ['overview', 'inbox', 'ai']},
  {id: 'engines', label: 'Learning engines', ids: ['control']},
  {id: 'learners', label: 'Learners & sales', ids: ['users', 'learning', 'winback', 'orders', 'prices', 'approvals']},
  {id: 'contact', label: 'Contact', ids: ['support', 'leads']},
  {id: 'admin', label: 'Administration & security', ids: ['audit', 'admins', 'settings', 'exports', 'landing']},
];

// tabs: the sections this role may open, in TABS order. Returns non-empty groups only, each keeping that order.
export function groupTabs(tabs) {
  const known = new Set(NAV_GROUPS.flatMap(g => g.ids));
  const out = NAV_GROUPS.map(g => ({...g, tabs: tabs.filter(t => g.ids.includes(t.id))}));
  const rest = tabs.filter(t => !known.has(t.id));
  if (rest.length) out[out.length - 1].tabs.push(...rest);
  return out.filter(g => g.tabs.length);
}

// The environment bar. environment comes from the server (APP_ENV, else NODE_ENV). Only the known test copies are
// plain; every other name (production, prod, live, eu-1 ...) is highlighted, because it may hold real data.
const ENV_AR = {production: 'Production', staging: 'Staging copy', development: 'Development', test: 'Test', local: 'Local copy'};
export function envBadge(environment) {
  const e = String(environment || 'development').toLowerCase();
  const production = isProduction(e); // the shared rule (client/src/environment.js), also used for event traffic
  return {label: ENV_AR[e] || e, tone: production ? 'warn' : 'neutral', production};
}

// Data loaded more than maxMs ago (default 5 minutes) is "stale": the screen says so and offers a refresh.
export const STALE_MS = 5 * 60 * 1000;
export const isStale = (loadedAt, now = Date.now(), maxMs = STALE_MS) => !!loadedAt && now - loadedAt > maxMs;
