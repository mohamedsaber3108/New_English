// D20 step 3: the learner app (workspace screens) reads its English texts from client/src/i18n/areas/learner.en.js through t().
// The checks: every key a screen calls exists, no key is left unused, the English has no Arabic, the Arabic version falls back
// to the English text, and no screen got new hard-coded English text between tags.
import {readFile} from 'node:fs/promises';
import {messages, messagesEn, translatorFor, t} from '../client/src/i18n/index.js';
import {setActiveLang, resetLang} from '../client/src/i18n/lang.js';
import {learnerEn} from '../client/src/i18n/areas/learner.en.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const FILES = ['main.jsx', 'Classes.jsx', 'Friends.jsx', 'Reader.jsx', 'arHelp.jsx', 'stage3/Situations.jsx', 'stage3/ScenePlus.jsx', 'stage3/Trophy.jsx', 'stage3/VoiceStudio.jsx', 'stage3/PitchOverlay.jsx', 'voice/consentGate.jsx',
  'practice/TaskBox.jsx', 'practice/Cards.jsx', 'practice/Drills.jsx', 'practice/FirstMonth.jsx', 'retry/Again.jsx', 'today/Today.jsx', 'placement/Placement.jsx'];
const read = f => readFile(new URL('../client/src/' + f, import.meta.url), 'utf8');
const sources = Object.fromEntries(await Promise.all(FILES.map(async f => [f, await read(f)])));
const all = Object.values(sources).join('\n');

console.log('-- the table');
const keys = Object.keys(learnerEn);
ok(keys.length > 600, `the learner table has ${keys.length} texts`);
ok(keys.every(k => /^[a-z0-9_]+\.[a-z0-9_]+\.[a-z0-9_]+$/.test(k)), 'every key is <screen>.<part>.<name or number>');
ok(keys.every(k => typeof learnerEn[k] === 'string' && learnerEn[k].trim().length > 0), 'every text is a non-empty string');
ok(keys.every(k => !/[\u0600-\u06FF]/.test(learnerEn[k])), 'the English texts hold no Arabic');
ok(keys.every(k => messagesEn[k] === learnerEn[k]), 'the English table includes every learner text');
ok(keys.every(k => !Object.hasOwn(messages, k)), 'the learner texts are English only; the Arabic table has none of them');

console.log('-- the screens');
const used = new Set([...all.matchAll(/\bt\('([a-z0-9_.]+)'/g)].map(m => m[1]));
const learnerUsed = [...used].filter(k => /^(app|classes|friends|reader|situations|trophy|voice|pitch|arhelp|practice)\./.test(k));
const missing = learnerUsed.filter(k => !Object.hasOwn(messagesEn, k));
ok(missing.length === 0, `every key a learner screen calls exists (${missing.slice(0, 3).join(', ')})`);
const unused = keys.filter(k => !used.has(k));
ok(unused.length === 0, `no learner text is left unused (${unused.slice(0, 3).join(', ')})`);
ok(FILES.every(f => /import \{[^}]*\bt\b[^}]*\}/.test(sources[f]) && sources[f].includes('i18n/index.js')), 'every learner screen imports t from the i18n helper');

console.log('-- no new hard-coded English text between tags');
const CODE = new Set([':report?', 'idx', ': !data.enabled ?', 't.key ?', 'finally']); // code that only looks like text between tags
const strays = [];
for (const [f, src] of Object.entries(sources)) {
  for (const m of src.matchAll(/(?:[>}])([ A-Za-z'’,.:!?·%\-–—0-9]*[A-Za-z]{3}[ A-Za-z'’,.:!?·%\-–—0-9]*)(?=[<{])/g)) {
    const text = m[1].trim();
    if (text.length > 2 && !CODE.has(text) && !/^(else|return|true|false|null|const|let|var|function|await|async|new|typeof|in|of|if|for|while|try|catch|throw|class|export|default|void)\b/.test(text)) strays.push(`${f}: ${text}`);
  }
  for (const m of src.matchAll(/>([^<>{}()&|;=\n]*[A-Za-z]{3}[^<>{}()&|;=\n]*)</g)) {
    const text = m[1].trim();
    if (text && !/[\u0600-\u06FF]/.test(text) && !CODE.has(text)) strays.push(`${f}: ${text}`);
  }
}
ok(strays.length === 0, `no learner screen holds English text between tags (${strays.slice(0, 3).join(' | ')})`);

console.log('-- the Arabic version');
const k = keys[0];
setActiveLang('ar');
ok(t(k) === learnerEn[k], 'with the Arabic version on screen, a learner text still answers in English (it falls back)');
resetLang();
ok(t('app.review.5', {v0: 'fair'}).includes('fair') && !t('app.review.5', {v0: 'fair'}).includes('{v0}'), 'a text with a variable fills it in');

if (failures) { console.error(`Learner i18n tests FAILED (${failures}).`); process.exit(1); }
console.log('Learner i18n tests passed.');
