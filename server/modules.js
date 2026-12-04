// ADM-8 admin module registry: one entry per console section, with the permission that opens it and every admin
// route its screen uses. A module "works" when all of its routes are registered in the running router; the console
// shows only working modules the role may open (sent in the admin session as `modules`). tests/admin-modules.test.mjs
// checks that the registry and the route-permission table (tests/route-permissions.test.mjs) cover the same routes.

// Routes every signed-in console uses, outside any section (sign-in, MFA, session, password, step-up).
export const SHARED_ROUTES = [
  'POST /admin/auth/login', 'POST /admin/auth/mfa', 'POST /admin/auth/logout',
  'POST /admin/mfa/setup', 'POST /admin/mfa/enable', 'POST /admin/mfa/disable',
  'GET /admin/auth/me', 'POST /admin/auth/password', 'POST /admin/auth/step-up',
];

// perm: the permission (or any of a list) that opens the section; routes: what its screen calls.
export const ADMIN_MODULES = [
  {id: 'overview', perm: 'dashboard.read', routes: ['GET /admin/overview', 'GET /admin/engines', 'GET /admin/backup-status', 'GET /admin/kpis']},
  {id: 'users', perm: 'users.read', routes: ['GET /admin/users', 'GET /admin/users/:id', 'PATCH /admin/users/:id/status', 'POST /admin/users/:id/revoke-sessions', 'POST /admin/users/:id/placement-level', 'POST /admin/users/:id/points', 'POST /admin/users/:id/verify-email', 'POST /admin/users/:id/entitlements', 'DELETE /admin/users/:id/entitlements/English']},
  {id: 'winback', perm: 'users.read', routes: ['GET /admin/winback', 'PUT /admin/winback/draft', 'POST /admin/winback/draft/approve']},
  {id: 'orders', perm: 'orders.read', routes: ['GET /admin/orders', 'POST /admin/orders/:reference/activate', 'POST /admin/orders/:reference/refund']},
  {id: 'prices', perm: 'orders.read', routes: ['GET /admin/prices', 'POST /admin/prices']},
  {id: 'support', perm: 'support.read', routes: ['GET /admin/support', 'PATCH /admin/support/:reference']},
  {id: 'leads', perm: 'leads.read', routes: ['GET /admin/leads', 'PATCH /admin/leads/:reference']},
  {id: 'audit', perm: 'audit.read', routes: ['GET /admin/audit', 'GET /admin/audit/verify']},
  {id: 'ai', perm: 'dashboard.read', routes: ['GET /admin/ai-usage', 'POST /admin/ai/live']},
  {id: 'inbox', perm: 'dashboard.read', routes: ['GET /admin/notifications', 'POST /admin/notifications/:id/ack', 'POST /admin/notifications/:id/snooze']},
  {id: 'admins', perm: 'admins.read', routes: ['GET /admin/roles', 'GET /admin/admins', 'POST /admin/admins', 'POST /admin/admins/:id/mfa/reset', 'PATCH /admin/admins/:id']},
  {id: 'settings', perm: 'admins.read', routes: ['GET /admin/settings']},
  {id: 'exports', perm: 'data.export', routes: ['POST /admin/export/:dataset']},
  {id: 'landing', perm: 'content.write', routes: ['GET /admin/landing', 'PUT /admin/landing/draft', 'POST /admin/landing/publish', 'POST /admin/landing/restore', 'POST /admin/landing/builtin']},
  {id: 'approvals', perm: ['orders.write', 'admins.write'], routes: ['GET /admin/approvals', 'POST /admin/approvals/:id/approve', 'POST /admin/approvals/:id/reject']},
];

// "METHOD /path" for every route an Express router registers.
export function routerRoutes(router) {
  const out = [];
  for (const layer of router.stack) if (layer.route) for (const m of Object.keys(layer.route.methods)) out.push(`${m.toUpperCase()} ${layer.route.path}`);
  return out;
}

// Ids of the modules that work in this router and that a role with `can(perm)` may open, in registry order.
export function workingModules(registered, can) {
  const have = new Set(registered);
  return ADMIN_MODULES.filter(m => m.routes.every(r => have.has(r)) && [].concat(m.perm).some(p => can(p))).map(m => m.id);
}
