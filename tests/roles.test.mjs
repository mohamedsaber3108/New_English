// ADM-9 starter roles: mapped onto the existing permissions (no new permission, no ladder), in code (no migration:
// admins.role is a plain text column with no CHECK list). The live 401/403 per route and role, and the fields each role
// gets from overview, kpis, ai-usage and user detail, run in tests/route-permissions.test.mjs (it loops over ROLES).
import {readFile} from 'node:fs/promises';
import {PERMISSIONS, ROLES, can, OVERVIEW_NEEDS, KPI_NEEDS} from '../server/admin.js';
import {KPI_DEFS} from '../server/kpis.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {readClient} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const STARTER = {
  support_agent: ['dashboard.read', 'users.read', 'support.read', 'support.write'],
  finance_viewer: ['dashboard.read', 'orders.read', 'audit.read'],
  security_auditor: ['dashboard.read', 'audit.read', 'admins.read'],
  ai_workflow_manager: ['dashboard.read', 'ai.write'],
};
// 15 from main plus prices.write (ADM-14 price book, this PR; owner only, no starter role gets it)
ok(Object.keys(PERMISSIONS).length === 17 && 'prices.write' in PERMISSIONS && 'engines.write' in PERMISSIONS && Object.keys(STARTER).every(r => !can(r, 'engines.write')) && Object.keys(STARTER).every(r => !can(r, 'prices.write')), 'permissions: the 15 of main plus prices.write (owner only) and engines.write (Stage 3 Control Center); no starter role can change prices or engines');
ok(Object.entries(STARTER).every(([r, p]) => JSON.stringify(ROLES[r]?.permissions) === JSON.stringify(p)), 'the four starter roles have exactly their mapped permissions');
ok(!('content_editor' in ROLES), 'content_editor is held back until the content module (A-4) exists (default taken, owner may change)');
ok(Object.values(ROLES).every(r => r.permissions.every(p => p in PERMISSIONS)), 'every role uses only existing permissions');
ok(Object.keys(STARTER).every(r => !can(r, 'admins.write') && !can(r, 'orders.write') && !can(r, 'users.write')), 'no starter role can change administrators, payments or learner accounts');
ok(!can('support_agent', 'orders.read') && !can('support_agent', 'leads.read') && can('support_agent', 'support.write'), 'support agent: tickets and learner lookup only');
ok(/not orders/.test(ROLES.support_agent.description), 'support agent description says the learner page shows no orders');
ok(can('finance_viewer', 'orders.read') && !can('finance_viewer', 'orders.write'), 'finance viewer: reads orders, cannot activate, refund or grant');
ok(can('security_auditor', 'audit.read') && can('security_auditor', 'admins.read') && !can('security_auditor', 'admins.write'), 'security auditor: audit, administrators and settings, read-only');
ok(can('ai_workflow_manager', 'ai.write') && !can('ai_workflow_manager', 'users.read') && /opaque learner ids only/.test(ROLES.ai_workflow_manager.description), 'AI workflow manager: AI usage and the switch, opaque learner ids only');
ok(Object.values(OVERVIEW_NEEDS).every(p => p in PERMISSIONS) && Object.values(KPI_NEEDS).every(p => p in PERMISSIONS), 'every field rule names an existing permission');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const keys = Object.keys(await repo.overview(db));
  await db.close();
  const noRule = keys.filter(k => !(k in OVERVIEW_NEEDS)), stale = Object.keys(OVERVIEW_NEEDS).filter(k => !keys.includes(k));
  ok(keys.length === 10 && noRule.length === 0 && stale.length === 0, `every key repo.overview returns has a rule in OVERVIEW_NEEDS, and no rule is stale${noRule.length ? ' - NO RULE: ' + noRule.join(', ') : ''}`);
}
ok(KPI_DEFS.every(k => k.id in KPI_NEEDS), 'every KPI has a permission rule (a KPI without one would be hidden from everyone)');
ok(Object.keys(ROLES).every(r => r.length <= 20), 'role names fit the 20-character limit of the admin routes');
const mig = await readFile(new URL('../server/db/migrations/001_init.sql', import.meta.url), 'utf8');
ok(/role\s+text NOT NULL,/.test(mig) && !/role\s+text[^,]*CHECK/.test(mig), 'admins.role has no CHECK list, so new roles need no migration');
const jsx = await readClient('Admin.jsx');
const labels = jsx.slice(jsx.indexOf('const ROLE_LABEL = {'), jsx.indexOf('};', jsx.indexOf('const ROLE_LABEL = {')));
ok(Object.keys(ROLES).every(r => new RegExp(`\\b${r}: '[A-Z]`).test(labels)), 'every role has an English label in the console');
ok(/\.filter\(\(\[, v\]\) => v !== undefined\)/.test(jsx) && /!d\.kpis\.length\) return null/.test(jsx) && /detail\.orders && /.test(jsx), 'the console hides overview cards, the KPI card and the order list it did not get');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/content_editor` is not shipped yet/.test(doc) && /Default taken, owner may change/.test(doc), 'docs say content_editor is held back (default taken, owner may change)');

if (failures) { console.error(`\nRole tests FAILED (${failures}).`); process.exit(1); }
console.log('\nRole tests passed.');
