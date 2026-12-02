// ADM-7 / O19-11.13: settings and feature flags, read-only view.
// Only settings that code reads today are listed. The four security and access switches stay in the server
// environment and are never switchable from the console (an admin could otherwise turn off MFA or open paid
// content). The one runtime flag, ai_live_off, lives in the meta table and is changed on the AI usage screen
// (ADM-13: step-up, reason, audit). No secret value is stored or returned here.
// Env values come from the environment of the instance that answers; with several instances they can differ.

// key: environment name. value(env): what the code sees, using the same rule as the reader.
// risk(value): 'good' (safe), 'warn' (allowed, worth a look) or 'bad' (unsafe for production). readBy is for code
// readers only and is not sent to the browser.
export const ENV_FLAGS = [
  {key: 'ACCESS_ENFORCEMENT', default: 'auto', readBy: 'server/customer.js: paid learning content gate',
    value: env => { const v = String(env.ACCESS_ENFORCEMENT || 'auto').toLowerCase(); return ['open', 'enforced', 'auto'].includes(v) ? v : 'auto'; },
    risk: v => v === 'open' ? 'bad' : 'good'},
  {key: 'REQUIRE_VERIFIED_EMAIL', default: false, readBy: 'server/customer.js: checkout needs a verified email',
    value: env => env.REQUIRE_VERIFIED_EMAIL === 'true', risk: v => v ? 'good' : 'warn'},
  {key: 'ADMIN_REQUIRE_MFA', default: false, readBy: 'server/admin.js: administrators must use two-factor sign-in (required in production)',
    value: env => env.ADMIN_REQUIRE_MFA === 'true', risk: v => v ? 'good' : 'bad'},
  {key: 'ADMIN_LEGACY_TOKEN', default: false, readBy: 'server/admin.js: the old shared read-only admin token',
    value: env => env.ADMIN_LEGACY_TOKEN === 'true', risk: v => v ? 'warn' : 'good'},
];

// The runtime flags kept in the meta table: key, default, and the console section where it is changed.
export const RUNTIME_FLAGS = [{key: 'ai_live_off', default: false, changedIn: 'ai', readBy: 'server/index.js and server/ai.js: live AI for every learner'}];

// Throws when the database cannot be read: the screen then shows the error, never a made-up "off".
export async function settingsView({db, repo, env = process.env}) {
  const d = await db();
  const runtime = [];
  for (const f of RUNTIME_FLAGS) {
    const v = await repo.meta.get(d, f.key);
    runtime.push({key: f.key, value: !!v?.off, default: f.default, changedAt: v?.at || null, changedIn: f.changedIn, source: 'database', editable: false});
  }
  return {
    env: ENV_FLAGS.map(f => { const value = f.value(env); return {key: f.key, value, default: f.default, risk: f.risk(value), source: 'env', editable: false}; }),
    runtime,
  };
}
