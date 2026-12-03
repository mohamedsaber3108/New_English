// ADM-8 admin module registry (server/modules.js). The registry, the routes the router really registers and the
// route-permission table in tests/route-permissions.test.mjs must name the same routes; the console shows only the
// sections whose routes all exist and that the role may open.
import {readFile} from 'node:fs/promises';
import {ADMIN_MODULES, SHARED_ROUTES, routerRoutes, workingModules} from '../server/modules.js';
import {adminRouter, can} from '../server/admin.js';
import {ROUTE_TABLE} from './route-table.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// the route-permission table, imported (the same object tests/route-permissions.test.mjs checks live)
const TABLE = ROUTE_TABLE;
ok(Object.keys(TABLE).length >= 40, `the route-permission table was imported (${Object.keys(TABLE).length} routes)`);
const rp = await readFile(new URL('./route-permissions.test.mjs', import.meta.url), 'utf8');
ok(rp.includes('{ROUTE_TABLE} fr' + "om './route-table.mjs'") && /const TABLE = ROUTE_TABLE;/.test(rp) && !/'GET \/admin\/overview':/.test(rp), 'route-permissions.test.mjs uses the same imported table (no second copy)');

const moduleRoutes = ADMIN_MODULES.flatMap(m => m.routes);
const registry = [...SHARED_ROUTES, ...moduleRoutes];
ok(new Set(registry).size === registry.length, 'every route belongs to exactly one module (or to the shared set), never two');
ok(same(registry, Object.keys(TABLE)), `the registry equals the route-permission table${same(registry, Object.keys(TABLE)) ? '' : ' - only in registry: ' + registry.filter(r => !(r in TABLE)).join(', ') + '; only in table: ' + Object.keys(TABLE).filter(r => !registry.includes(r)).join(', ')}`);
const router = adminRouter({repo: {}, db: async () => ({}), throttle: (_q, _s, n) => n()}, {leadsFile: '/dev/null'});
const live = routerRoutes(router);
ok(same(registry, live), `the registry equals the routes the router registers (${live.length})${same(registry, live) ? '' : ' - missing in registry: ' + live.filter(r => !registry.includes(r)).join(', ')}`);
ok(SHARED_ROUTES.every(r => ['public', 'session'].includes(TABLE[r])), 'shared routes are only the public and session ones (sign-in, MFA, session, password, step-up)');

// each section opens with the permission of its first (list) route; approvals is a session route checked per kind
ok(ADMIN_MODULES.filter(m => m.id !== 'approvals').every(m => TABLE[m.routes[0]] === m.perm), 'each module perm equals the table permission of its main route');
const ap = ADMIN_MODULES.find(m => m.id === 'approvals');
ok(TABLE[ap.routes[0]] === 'session' && same(ap.perm, ['orders.write', 'admins.write']), 'approvals: a session route, shown to roles that can approve refunds or admin changes');
ok(ADMIN_MODULES.every(m => m.routes.every(r => { const p = TABLE[r]; return p === 'session' || [].concat(m.perm).includes(p) || /\.write$/.test(p); })), "a module's other routes are its own reads or writes (no read of another section)");

// what the console shows
const roleMods = role => workingModules(live, p => can(role, p));
ok(roleMods('owner').length === ADMIN_MODULES.length, `owner: all ${ADMIN_MODULES.length} modules work and are shown`);
ok(same(roleMods('viewer'), ['overview', 'users', 'orders', 'support', 'leads', 'ai']), `viewer: ${roleMods('viewer').join(', ')}`);
ok(same(roleMods('finance'), ['overview', 'users', 'orders', 'audit', 'ai', 'approvals']), `finance: ${roleMods('finance').join(', ')}`);
ok(!workingModules(live.filter(r => r !== 'GET /admin/kpis'), () => true, {env: {}}).includes('overview') && workingModules(live.filter(r => r !== 'GET /admin/kpis'), () => true, {env: {}}).length === ADMIN_MODULES.length - 1, 'a module with a missing route does not work and is not shown; the others stay');
ok(workingModules([], () => true, {env: {}, warn: () => { throw Error('no warning outside production'); }}).length === 0, 'no routes: no module');
{
  // production: a hidden module logs one warning (per module, per process), and is still hidden
  const logged = [], warn = (msg, fields) => logged.push({msg, ...fields});
  const noKpis = live.filter(r => r !== 'GET /admin/kpis'), prod = {env: {NODE_ENV: 'production'}, warn};
  const first = workingModules(noKpis, () => true, prod);
  workingModules(noKpis, () => true, prod); workingModules(noKpis, () => false, prod);
  ok(!first.includes('overview') && first.length === ADMIN_MODULES.length - 1, 'production: the module with a missing route is still hidden');
  ok(logged.length === 1 && logged[0].module === 'overview' && JSON.stringify(logged[0].missing) === '["GET /admin/kpis"]' && /hidden/.test(logged[0].msg), `production: one warning names the module and the missing route (${logged.length} logged over 3 calls)`);
  workingModules(live, () => true, prod);
  ok(logged.length === 1, 'production: no warning when every route is registered');
  const quiet = [];
  workingModules(live.filter(r => r !== 'GET /admin/leads'), () => true, {env: {NODE_ENV: 'test'}, warn: m => quiet.push(m)});
  ok(quiet.length === 0, 'outside production nothing is logged');
}

// the console uses the same ids and permissions, and filters its sections by session.modules
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const tabs = [...jsx.slice(jsx.indexOf('const TABS = ['), jsx.indexOf('];', jsx.indexOf('const TABS = ['))).matchAll(/\{id: '(\w+)'[^}]*perm: ('[\w.]+'|\[[^\]]+\])\}/g)].map(m => ({id: m[1], perm: m[2].startsWith('[') ? m[2].match(/'[\w.]+'/g).map(s => s.slice(1, -1)) : m[2].slice(1, -1)}));
ok(same(tabs.map(t => t.id), ADMIN_MODULES.map(m => m.id)), `console sections equal the registry (${tabs.map(t => t.id).join(', ')})`);
ok(tabs.every(t => JSON.stringify(t.perm) === JSON.stringify(ADMIN_MODULES.find(m => m.id === t.id).perm)), 'each console section uses the registry permission');
ok(/session\.modules\.includes\(t\.id\)/.test(jsx) && /d\.modules\.includes\(t\.id\)/.test(jsx), 'the console shows only the sections listed in session.modules');
const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/modules: workingModules\(routerRoutes\(router\), p => can\(admin\.role, p\)\)/.test(admin), 'the admin session carries the working modules for the role');

if (failures) { console.error(`\nAdmin module tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin module tests passed.');
