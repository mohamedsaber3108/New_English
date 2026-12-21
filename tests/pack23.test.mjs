// Pack 23 (D29): step-up with the authenticator code. The server behaviour is tested against the real routes in
// tests/admin-mfa.test.mjs; here the wiring and the screen.
import {readFile} from 'node:fs/promises';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')
const admin = await src('server/admin.js'), ui = await src('client/src/Admin.jsx'), deploy = await src('DEPLOY.md'), review = await src('docs/SECURITY_REVIEW.md');

console.log('-- server');
ok(/const stepUpNeedsCode = admin => !!admin\?\.mfa\?\.enabled && !!mfaKey\(\) && process\.env\.ADMIN_STEP_UP_CODE !== 'off';/.test(admin), 'a code is needed when the administrator has MFA on and the server can open the secret; ADMIN_STEP_UP_CODE=off turns it off');
ok(/function secondFactor\(mfa, \{code, recovery\}\)/.test(admin) && /const second = secondFactor\(mfa, \{code, recovery\}\);/.test(admin) && /secondFactor\(a\.mfa, \{code, recovery\}\)/.test(admin), 'sign-in and step-up use the same second-factor check (one definition, two uses)');
ok(/repo\.admins\.byId\(q, req\.admin\.id, \{lock: true\}\)/.test(admin), 'the administrator row is locked while a code is checked, so two requests cannot both use one code');
ok(/Password or code is incorrect\./.test(admin) && !/Code is incorrect\./.test(admin.slice(admin.indexOf("router.post('/admin/auth/step-up'"), admin.indexOf("// ---------------- Overview"))), 'the refusal never says which of the two was wrong');
ok(/meta: needsCode \? \{mfa: second\.method\} : \{\}/.test(admin), 'the audit row records the factor that was used and never the code');

console.log('-- screen');
ok(/const needCode = needPassword && \(mfa \|\| forceCode\);/.test(ui) && /err\.data\?\.needCode/.test(ui) && !/inputMode="numeric"/.test(ui.slice(ui.indexOf('Authenticator code'), ui.indexOf('Authenticator code') + 300)) && /Authenticator code<input[^>]*autoComplete="one-time-code"/.test(ui) && /mfa=\{!!session\?\.admin\?\.mfaEnabled\}/.test(ui), 'the confirm dialog asks for the code when the administrator has MFA on');
ok(/\{code: code\.trim\(\)\}\) : \{recoveryCode: code\.trim\(\)\}/.test(ui.replace(/\s+/g, ' ')) || /recoveryCode: code\.trim\(\)/.test(ui), 'six digits are sent as a code, anything longer as a recovery code');
ok(/Wrong password or code\./.test(ui), 'the dialog says "password or code" too');

console.log('-- docs');
ok(/ADMIN_STEP_UP_CODE/.test(deploy) && /Pack 23/.test(deploy), 'DEPLOY.md lists the setting and the pack');
ok(/L2[^\n]*Fixed in pack 23/.test(review), 'the security review marks L2 as fixed');

if (failures) { console.error(`\nPack 23 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 23 tests passed.');
process.exit(0);
