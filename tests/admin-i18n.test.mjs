// D20 step 4: the administrator console reads its English texts from client/src/i18n/areas/admin.en.js through t().
// The checks: every key a screen calls exists, no key is left unused, the English has no Arabic, the Arabic version falls back
// to the English text, and no screen got new hard-coded English text between tags.
import {readFile} from 'node:fs/promises';
import {messages, messagesEn, translatorFor, t} from '../client/src/i18n/index.js';
import {setActiveLang, resetLang} from '../client/src/i18n/lang.js';
import {adminEn} from '../client/src/i18n/areas/admin.en.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const FILES = ['Admin.jsx', 'AdminContent.jsx', 'AdminControl.jsx', 'AdminAsLearner.jsx', 'AdminExport.jsx', 'AdminInbox.jsx', 'AdminLanding.jsx', 'AdminPlans.jsx', 'AdminPalette.jsx', 'AdminStates.jsx', 'AdminWinback.jsx', 'SceneEditor.jsx'];
const read = f => readFile(new URL('../client/src/' + f, import.meta.url), 'utf8');
const sources = Object.fromEntries(await Promise.all(FILES.map(async f => [f, await read(f)])));
const all = Object.values(sources).join('\n');

console.log('-- the table');
const keys = Object.keys(adminEn);
ok(keys.length > 800, `the admin table has ${keys.length} texts`);
ok(keys.every(k => /^[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+$/.test(k)), 'every key is <screen>.<part>.<name or number>');
ok(keys.every(k => typeof adminEn[k] === 'string' && adminEn[k].trim().length > 0), 'every text is a non-empty string');
ok(keys.every(k => !/[\u0600-\u06FF]/.test(adminEn[k])), 'the English texts hold no Arabic');
ok(keys.every(k => messagesEn[k] === adminEn[k]), 'the English table includes every admin text');
ok(keys.every(k => !Object.hasOwn(messages, k)), 'the admin texts are English only; the Arabic table has none of them');

console.log('-- the screens');
const used = new Set([...all.matchAll(/\bt\('([a-z0-9_.]+)'/g)].map(m => m[1]));
const adminUsed = [...used].filter(k => /^(admin|control|scenes|landing|winback|aslearner|inbox|palette|export|states)\./.test(k));
const missing = adminUsed.filter(k => !Object.hasOwn(messagesEn, k));
ok(missing.length === 0, `every key a admin screen calls exists (${missing.slice(0, 3).join(', ')})`);
const unused = keys.filter(k => !used.has(k));
ok(unused.length === 0, `no admin text is left unused (${unused.slice(0, 3).join(', ')})`);
ok(FILES.every(f => /import \{[^}]*\bt\b[^}]*\}/.test(sources[f]) && sources[f].includes('i18n/index.js')), 'every admin screen imports t from the i18n helper');

console.log('-- values the console saves or sends stay plain strings');
const control = sources['AdminControl.jsx'], admin = sources['Admin.jsx'];
ok(/const TEMPLATE = \{id: 'my-scene', title: 'At the pharmacy'/.test(control) && !/control\.template\./.test(control), 'the scene example (TEMPLATE) is plain text: it is turned into JSON and saved');
ok(/title: 'Bonus XP'/.test(control) && /title: 'Hi \{name\}'/.test(control) && /name: 'New rule'/.test(control), 'the defaults of a new automation rule are plain text: they are saved with the rule');
ok(/decide\(i, 'reject', 'Request withdrawn'\)/.test(admin), 'the reason sent when a request is withdrawn is plain text: it goes to the audit log');
ok(keys.every(k => !/^control\.template\./.test(k)) && !Object.values(adminEn).includes('Request withdrawn') && !Object.values(adminEn).includes('Bonus XP'), 'none of those texts is in the table');

console.log('-- no new hard-coded English text between tags');
const CODE = text => /^: |^[\w.!?]+( \?)?$| \?$|\? '$|^npm run|^autoFocus required$|^finally$/.test(text); // code that only looks like text between tags
const strays = [];
for (const [f, src] of Object.entries(sources)) {
  for (const m of src.matchAll(/(?:[>}])([ A-Za-z'’,.:!?·%\-–—0-9]*[A-Za-z]{3}[ A-Za-z'’,.:!?·%\-–—0-9]*)(?=[<{])/g)) {
    const text = m[1].trim();
    if (text.length > 2 && !CODE(text) && !/^(else|return|true|false|null|const|let|var|function|await|async|new|typeof|in|of|if|for|while|try|catch|throw|class|export|default|void)\b/.test(text)) strays.push(`${f}: ${text}`);
  }
  for (const m of src.matchAll(/>([^<>{}()&|;=\n]*[A-Za-z]{3}[^<>{}()&|;=\n]*)</g)) {
    const text = m[1].trim();
    if (text && !/[\u0600-\u06FF]/.test(text) && !CODE(text)) strays.push(`${f}: ${text}`);
  }
}
ok(strays.length === 0, `no admin screen holds English text between tags (${strays.slice(0, 3).join(' | ')})`);

console.log('-- the Arabic version');
const k = keys[0];
setActiveLang('ar');
ok(t(k) === adminEn[k], 'with the Arabic version on screen, a admin text still answers in English (it falls back)');
resetLang();
ok(t('admin.aiusagescreen.7', {v0: 30}) === 'Last 30 days', 'a text with a variable fills it in (Last 30 days)');

if (failures) { console.error(`Admin i18n tests FAILED (${failures}).`); process.exit(1); }
console.log('Admin i18n tests passed.');
