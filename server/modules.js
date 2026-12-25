// ADM-8 admin module registry: one entry per console section, with the permission that opens it and every admin
// route its screen uses. A module "works" when all of its routes are registered in the running router; the console
// shows only working modules the role may open (sent in the admin session as `modules`). tests/admin-modules.test.mjs
// checks that the registry and the route-permission table (tests/route-table.mjs) cover the same routes.

import {log} from './observability.js';

// Routes every signed-in console uses, outside any section (sign-in, MFA, session, password, step-up).
export const SHARED_ROUTES = [
  'POST /admin/auth/login', 'POST /admin/auth/mfa', 'POST /admin/auth/logout',
  'POST /admin/mfa/setup', 'POST /admin/mfa/enable', 'POST /admin/mfa/disable',
  'GET /admin/auth/me', 'POST /admin/auth/password', 'POST /admin/auth/step-up',
];

// perm: the permission (or any of a list) that opens the section; routes: what its screen calls.
export const ADMIN_MODULES = [
  {id: 'overview', perm: 'dashboard.read', routes: ['GET /admin/overview', 'GET /admin/engines', 'GET /admin/backup-status', 'GET /admin/kpis']},
  {id: 'users', perm: 'users.read', routes: ['GET /admin/users', 'GET /admin/users/:id', 'GET /admin/users/:id/timeline', 'GET /admin/users/:id/as-learner', 'POST /admin/users/bulk/status', 'POST /admin/users/bulk/message', 'PATCH /admin/users/:id/status', 'POST /admin/users/:id/revoke-sessions', 'POST /admin/users/:id/placement-level', 'POST /admin/users/:id/points', 'POST /admin/certificates/:number/revoke', 'POST /admin/certificates/:number/reissue', 'POST /admin/users/:id/verify-email', 'POST /admin/users/:id/entitlements', 'POST /admin/users/:id/coach-messages', 'DELETE /admin/users/:id/entitlements/English']},
  {id: 'learning', perm: 'users.read', routes: ['GET /admin/learning-quality']},
  {id: 'winback', perm: 'users.read', routes: ['GET /admin/winback', 'PUT /admin/winback/draft', 'POST /admin/winback/draft/approve']},
  {id: 'orders', perm: 'orders.read', routes: ['GET /admin/orders', 'POST /admin/orders/:reference/activate', 'POST /admin/orders/:reference/refund']},
  {id: 'prices', perm: 'orders.read', routes: ['GET /admin/prices', 'POST /admin/prices', 'POST /admin/prices/2026', 'POST /admin/plans', 'POST /admin/plans/:version/restore', 'POST /admin/currencies/:code', 'POST /admin/taxes/:country']},
  {id: 'support', perm: 'support.read', routes: ['GET /admin/support', 'PATCH /admin/support/:reference']},
  {id: 'leads', perm: 'leads.read', routes: ['GET /admin/leads', 'PATCH /admin/leads/:reference']},
  {id: 'audit', perm: 'audit.read', routes: ['GET /admin/audit', 'GET /admin/audit/verify']},
  {id: 'ai', perm: 'dashboard.read', routes: ['GET /admin/ai-usage', 'POST /admin/ai/live']},
  {id: 'inbox', perm: 'dashboard.read', routes: ['GET /admin/notifications', 'POST /admin/notifications/:id/ack', 'POST /admin/notifications/:id/snooze']},
  {id: 'admins', perm: 'admins.read', routes: ['GET /admin/roles', 'GET /admin/admins', 'POST /admin/admins', 'POST /admin/admins/:id/mfa/reset', 'PATCH /admin/admins/:id']},
  {id: 'settings', perm: 'admins.read', routes: ['GET /admin/settings']},
  {id: 'exports', perm: 'data.export', routes: ['POST /admin/export/:dataset']},
  {id: 'landing', perm: 'content.write', routes: ['GET /admin/landing', 'PUT /admin/landing/draft', 'POST /admin/landing/publish', 'POST /admin/landing/restore', 'POST /admin/landing/builtin']},
  {id: 'control', perm: 'dashboard.read', routes: ['GET /admin/control', 'PUT /admin/control/engines', 'POST /admin/control/rollback', 'GET /admin/control/automation', 'PUT /admin/control/automation/rules', 'POST /admin/control/automation/run', 'GET /admin/control/content', 'GET /admin/control/content/:set', 'PUT /admin/control/content/:set/:id', 'POST /admin/control/content/:set/:id/hidden', 'DELETE /admin/control/content/:set/:id', 'GET /admin/control/situations', 'PUT /admin/control/situations/:id', 'DELETE /admin/control/situations/:id', 'GET /admin/control/broadcast/preview', 'POST /admin/control/situations/draft', 'GET /admin/control/cohorts', 'GET /admin/control/schedule', 'POST /admin/control/schedule', 'DELETE /admin/control/schedule/:id', 'GET /admin/control/funnel', 'GET /admin/control/funnel/:id', 'GET /admin/control/lessons', 'GET /admin/control/course-lessons', 'PUT /admin/control/course-lessons/:id', 'POST /admin/control/course-lessons/:id/publish', 'POST /admin/control/course-lessons/:id/unpublish', 'DELETE /admin/control/course-lessons/:id', 'GET /admin/control/challenges/calendar', 'POST /admin/control/situations/import', 'POST /admin/control/broadcast', 'GET /admin/control/insights', 'GET /admin/control/golive', 'POST /admin/control/golive/:id/test', 'GET /admin/control/experiments', 'POST /admin/control/experiments', 'POST /admin/control/experiments/:id/start', 'POST /admin/control/experiments/:id/stop', 'DELETE /admin/control/experiments/:id', 'GET /admin/control/experiments/:id/results']},
  {id: 'approvals', perm: ['orders.write', 'admins.write'], routes: ['GET /admin/approvals', 'POST /admin/approvals/:id/approve', 'POST /admin/approvals/:id/reject']},
];

// "METHOD /path" for every route an Express router registers.
export function routerRoutes(router) {
  const out = [];
  for (const layer of router.stack) if (layer.route) for (const m of Object.keys(layer.route.methods)) out.push(`${m.toUpperCase()} ${layer.route.path}`);
  return out;
}

// Ids of the modules that work in this router and that a role with `can(perm)` may open, in registry order.
// A module with a missing route is still hidden. In production it also logs one warning per module per process,
// so a broken section is seen in the logs instead of vanishing silently.
const warned = new Set();
export function workingModules(registered, can, {env = process.env, warn = (msg, fields) => log('warn', msg, fields)} = {}) {
  const have = new Set(registered);
  return ADMIN_MODULES.filter(m => {
    const missing = m.routes.filter(r => !have.has(r));
    if (missing.length && env.NODE_ENV === 'production' && !warned.has(m.id)) {
      warned.add(m.id);
      warn('admin module hidden: route not registered', {module: m.id, missing});
    }
    return !missing.length && [].concat(m.perm).some(p => can(p));
  }).map(m => m.id);
}
