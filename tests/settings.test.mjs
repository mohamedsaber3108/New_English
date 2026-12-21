// ADM-7 settings and feature flags (read-only view): server/settings.js and the admin screen wiring.
// The route's 401/403 per role is in tests/route-permissions.test.mjs ('GET /admin/settings': admins.read).
import {readFile} from 'node:fs/promises';
import {ENV_FLAGS, RUNTIME_FLAGS, settingsView} from '../server/settings.js';
import {ADMIN_TABS} from '../client/src/adminTabs.js';
import {readClient} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

// Every listed env flag is really read by the server today (no flag without an effect).
const src = Object.fromEntries(await Promise.all(['customer.js', 'admin.js'].map(async f => [f, await readFile(new URL('../server/' + f, import.meta.url), 'utf8')])));
ok(ENV_FLAGS.length === 4 && ENV_FLAGS.every(f => Object.values(src).some(s => s.includes('process.env.' + f.key))), `the ${ENV_FLAGS.length} env flags are each read by server code (${ENV_FLAGS.map(f => f.key).join(', ')})`);
ok(RUNTIME_FLAGS.length === 1 && RUNTIME_FLAGS[0].key === 'ai_live_off', 'one runtime flag: ai_live_off (meta table)');

const meta = new Map();
const repo = {meta: {get: async (_q, k) => meta.get(k) ?? null}};
const db = async () => ({});
const env = {ACCESS_ENFORCEMENT: 'Open', REQUIRE_VERIFIED_EMAIL: 'true', ADMIN_REQUIRE_MFA: 'yes', ADMIN_LEGACY_TOKEN: 'true', ADMIN_ACCESS_TOKEN: 'secret-token-value-1234567890-abcdef', OPENAI_API_KEY: 'sk-should-never-appear'};
const v = await settingsView({db, repo, env});
const by = Object.fromEntries(v.env.map(r => [r.key, r]));
ok(by.ACCESS_ENFORCEMENT.value === 'open' && by.REQUIRE_VERIFIED_EMAIL.value === true && by.ADMIN_REQUIRE_MFA.value === false && by.ADMIN_LEGACY_TOKEN.value === true, 'values follow the same rule as the readers (open is case-insensitive; only "true" turns a switch on)');
ok((await settingsView({db, repo, env: {}})).env.every(r => r.value === r.default), 'with nothing set every flag shows its default (switches off, access auto)');
ok(v.env.every(r => r.source === 'env' && r.editable === false) && v.runtime.every(r => r.editable === false), 'nothing is editable from this view');
ok(!/readBy|server\//.test(JSON.stringify(v)), 'the response holds no readBy text and no source file paths');
const risk = async e => Object.fromEntries((await settingsView({db, repo, env: e})).env.map(r => [r.key, r.risk]));
const safe = await risk({ADMIN_REQUIRE_MFA: 'true', REQUIRE_VERIFIED_EMAIL: 'true'}), unsafe = await risk({ADMIN_REQUIRE_MFA: 'false', ACCESS_ENFORCEMENT: 'open', ADMIN_LEGACY_TOKEN: 'true'});
ok(safe.ADMIN_REQUIRE_MFA === 'good' && safe.REQUIRE_VERIFIED_EMAIL === 'good' && safe.ACCESS_ENFORCEMENT === 'good' && safe.ADMIN_LEGACY_TOKEN === 'good', 'risk: MFA required, verified email, enforced access and no legacy token are "good"');
ok(unsafe.ADMIN_REQUIRE_MFA === 'bad' && unsafe.ACCESS_ENFORCEMENT === 'bad' && unsafe.ADMIN_LEGACY_TOKEN === 'warn' && unsafe.REQUIRE_VERIFIED_EMAIL === 'warn', 'risk: MFA off and open access are "bad", the legacy token and no email check are "warn" (colour by risk, not by "differs from default")');
ok(!/secret-token-value|sk-should-never-appear/.test(JSON.stringify(v)), 'no secret value is ever returned (the legacy token value and provider keys are not read)');
ok(v.runtime[0].value === false && v.runtime[0].changedAt === null, 'ai_live_off with no row: off = false, never changed');
meta.set('ai_live_off', {off: true, at: '2026-12-02T10:00:00.000Z', by: 'a1', reason: 'cost spike'});
const v2 = await settingsView({db, repo, env});
ok(v2.runtime[0].value === true && v2.runtime[0].changedAt === '2026-12-02T10:00:00.000Z' && !('reason' in v2.runtime[0]), 'ai_live_off from the meta table: on, with the change time (the reason stays on the AI screen and in the audit log)');
let err = null; try { await settingsView({db, repo: {meta: {get: async () => { throw Error('db down'); }}}, env}); } catch (e) { err = e; }
ok(err?.message === 'db down', 'a failing database read throws (the route answers 500 and the screen shows the error), never a made-up value');

const admin = src['admin.js'];
ok(/router\.get\('\/admin\/settings', requireAdmin\('admins\.read'\)/.test(admin) && !/router\.(post|patch|put|delete)\('\/admin\/settings/.test(admin), 'one read-only route, GET /api/admin/settings with admins.read (owner and admin); no write route');

const jsx = await readClient('Admin.jsx');
const screenStart = jsx.indexOf('function SettingsScreen('), screenEnd = jsx.indexOf('\n// ------', screenStart);
const screen = jsx.slice(screenStart, screenEnd > screenStart ? screenEnd : undefined); // just the SettingsScreen block (other screens follow it)
ok(ADMIN_TABS.some(t => t.id === 'settings' && t.label === 'Settings & flags' && t.perm === 'admins.read') && /current === 'settings' \? <SettingsScreen/.test(jsx), 'a settings section with admins.read renders SettingsScreen');
ok(/<Badge tone=\{r\.risk\}>\{RISK_LABEL\[r\.risk\]\}<\/Badge>/.test(screen) && /auto: 'Enforced \(auto\): an active subscription is required'/.test(jsx) && /open: 'Open: paid content is available to everyone'/.test(jsx), 'values are coloured by risk (with a word, not colour alone) and explained in words (auto = enforced, open = open to everyone)');
ok(/can differ between instances/.test(screen), 'the screen says the values come from the answering instance and can differ');
const ops = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/can\s+differ per instance/.test(ops) && /never writes one/.test(ops) && /Audit rows and a revert exist only for the AI switch/.test(ops), 'docs: values per instance, the screen never writes, audit and revert only for the AI switch');
ok(/if \(err\) return <Notice kind="error">\{err\}<\/Notice>;\s*if \(!d\) return/.test(screen), 'a failed load shows the error; nothing renders before data arrives');
ok(/Set in the server environment/.test(screen) && /cannot be changed here/.test(screen) && !/<input|<select|method: 'POST'/.test(screen), 'env flags say "set in the server env" and the screen has no control that changes them');
ok(/openTab\('ai'\)/.test(screen) && /TABS\.some\(tv => tv\.id === 'ai'\)/.test(screen), 'ai_live_off links to the AI usage screen when the console has it');

if (failures) { console.error(`\nSettings tests FAILED (${failures}).`); process.exit(1); }
console.log('\nSettings tests passed.');
