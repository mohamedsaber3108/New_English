// ADM-9 starter roles: mapped onto the existing permissions (no new permission, no ladder), in code (no migration:
// admins.role is a plain text column with no CHECK list). The live 401/403 per route and role runs in
// tests/route-permissions.test.mjs, which loops over every role in ROLES.
import {readFile} from 'node:fs/promises';
import {PERMISSIONS, ROLES, can} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const STARTER = {
  content_editor: ['dashboard.read'],
  support_agent: ['dashboard.read', 'users.read', 'support.read', 'support.write'],
  finance_viewer: ['dashboard.read', 'orders.read', 'audit.read'],
  security_auditor: ['dashboard.read', 'audit.read', 'admins.read'],
  ai_workflow_manager: ['dashboard.read', 'ai.write'],
};
ok(Object.keys(PERMISSIONS).length === 13, 'no new permission: still the same 13');
ok(Object.entries(STARTER).every(([r, p]) => JSON.stringify(ROLES[r]?.permissions) === JSON.stringify(p)), 'the five starter roles have exactly their mapped permissions');
ok(Object.values(ROLES).every(r => r.permissions.every(p => p in PERMISSIONS)), 'every role uses only existing permissions');
ok(Object.keys(STARTER).every(r => !can(r, 'admins.write') && !can(r, 'orders.write') && !can(r, 'users.write')), 'no starter role can change administrators, payments or learner accounts');
ok(!['orders.read', 'orders.write', 'users.read'].some(p => can('content_editor', p)), 'content editor: no payment or learner data');
ok(!can('support_agent', 'orders.read') && !can('support_agent', 'leads.read') && can('support_agent', 'support.write'), 'support agent: tickets and learner lookup only');
ok(can('finance_viewer', 'orders.read') && !can('finance_viewer', 'orders.write'), 'finance viewer: reads orders, cannot activate, refund or grant');
ok(can('security_auditor', 'audit.read') && can('security_auditor', 'admins.read') && !can('security_auditor', 'admins.write'), 'security auditor: audit, administrators and settings, read-only');
ok(can('ai_workflow_manager', 'ai.write') && !can('ai_workflow_manager', 'users.read'), 'AI workflow manager: AI usage and the switch, no learner data');
ok(Object.keys(ROLES).every(r => r.length <= 20), 'role names fit the 20-character limit of the admin routes');
const mig = await readFile(new URL('../server/db/migrations/001_init.sql', import.meta.url), 'utf8');
ok(/role\s+text NOT NULL,/.test(mig) && !/role\s+text[^,]*CHECK/.test(mig), 'admins.role has no CHECK list, so new roles need no migration');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const labels = jsx.slice(jsx.indexOf('const ROLE_LABEL = {'), jsx.indexOf('};', jsx.indexOf('const ROLE_LABEL = {')));
ok(Object.keys(ROLES).every(r => new RegExp(`\\b${r}: '[\\u0600-\\u06FF]`).test(labels)), 'every role has an Arabic label in the console');

if (failures) { console.error(`\nRole tests FAILED (${failures}).`); process.exit(1); }
console.log('\nRole tests passed.');
