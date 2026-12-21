// The language runtime (client/src/i18n/lang.js, index.js, react.js): English by default, Arabic on request, the choice kept on
// the device, a translator that follows the page on screen and falls back to English, and the two message tables kept in step.
import {readFile} from 'node:fs/promises';
import {renderToString} from 'react-dom/server';
import React from 'react';
import {LANGS, DEFAULT_LANG, LANG_KEY, DIRECTION, isLang, readChoice, saveChoice, getChosenLang, getActiveLang, chooseLang, setActiveLang, subscribeLang, resetLang} from '../client/src/i18n/lang.js';
import {t, has, createI18n, createLangI18n, translatorFor, messages, messagesEn} from '../client/src/i18n/index.js';
import {useLang} from '../client/src/i18n/react.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const mem = (init = {}) => { const d = {...init}; const s = {getItem: k => Object.hasOwn(d, k) ? d[k] : null, setItem: (k, v) => { d[k] = String(v); }, d}; return () => s; };

console.log('-- the choice kept on the device');
ok(LANGS.join() === 'en,ar' && DEFAULT_LANG === 'en' && LANG_KEY === 'usam.lang' && DIRECTION.en === 'ltr' && DIRECTION.ar === 'rtl', 'two languages, English first and by default, with their directions');
ok(isLang('en') && isLang('ar') && !isLang('fr') && !isLang('') && !isLang(null) && !isLang(['en']) && !isLang({}), 'only "en" and "ar" are languages');
ok(readChoice(mem()) === 'en' && readChoice(mem({[LANG_KEY]: 'ar'})) === 'ar' && readChoice(mem({[LANG_KEY]: 'AR'})) === 'en' && readChoice(mem({[LANG_KEY]: '<script>'})) === 'en', 'nothing stored, or anything but "en" and "ar" exactly, is English');
const store = mem();
ok(saveChoice('ar', store) === 'ar' && store().d[LANG_KEY] === 'ar' && saveChoice('klingon', store) === 'en' && store().d[LANG_KEY] === 'en', 'a choice is saved; an unknown language is saved as English');
const throwing = () => { throw new Error('SecurityError'); }, refusing = () => ({getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }});
ok(readChoice(throwing) === 'en' && saveChoice('ar', throwing) === 'ar' && readChoice(refusing) === 'en' && saveChoice('ar', refusing) === 'ar' && readChoice(() => null) === 'en', 'a browser that blocks storage never breaks the page: English, and the choice lasts for the visit');

console.log('-- chosen and active');
resetLang();
ok(getChosenLang() === 'en' && getActiveLang() === 'en', 'a new visitor: English chosen, English on screen');
ok(chooseLang('ar') === true && getChosenLang() === 'ar' && getActiveLang() === 'en' && chooseLang('ar') === false, 'choosing changes the choice only; the page on screen changes when the page says so (setActiveLang)');
const seen = []; const off = subscribeLang(() => seen.push(getActiveLang()));
const off2 = subscribeLang(() => { throw new Error('a bad listener'); }); const off3 = subscribeLang(() => seen.push('third'));
ok(setActiveLang('ar') === true && setActiveLang('ar') === false && setActiveLang('zz') === true && getActiveLang() === 'en', 'setActiveLang tells listeners only when the language really changes; an unknown language is English');
ok(seen.join() === 'ar,third,en,third', `listeners run in order, and a listener that throws does not stop the next one (${seen.join()})`);
off(); off2(); off3(); setActiveLang('ar');
ok(seen.length === 4, 'a removed listener is not called again');
resetLang();

console.log('-- t follows the page on screen');
setActiveLang('en');
ok(t('common.save') === 'Save' && t('greeting.hello', {name: 'Sara'}) === 'Hello Sara' && has('common.save'), 'English by default');
setActiveLang('ar');
ok(t('common.save') === 'حفظ' && t('greeting.hello', {name: 'سارة'}) === 'أهلًا سارة', 'Arabic when the Arabic version is on screen');
ok(translatorFor('en').t('common.save') === 'Save' && translatorFor('ar').t('common.save') === 'حفظ', 'a translator can be fixed to one language, whatever the page shows');
setActiveLang('en');
const warnings = [];
const layered = createLangI18n({en: {'a.only': 'English only', 'a.both': 'both en', 'a.n': {one: '{count} item', other: '{count} items'}}, ar: {'a.both': 'كلاهما', 'a.n': {zero: 'z', one: 'o', two: 'tw', few: '{count} f', many: '{count} m', other: '{count} ot'}}}, () => lang, {dev: true, warn: m => warnings.push(m)});
let lang = 'ar';
ok(layered.t('a.both') === 'كلاهما' && layered.t('a.only') === 'English only' && layered.has('a.only') && warnings.length === 0, 'a key the Arabic table lacks shows the English text (no warning, no bare key)');
ok(layered.t('a.n', {count: 3}) === '3 f' && layered.t('a.n', {count: 11}) === '11 m' && layered.t('a.n', {count: 2}) === 'tw', 'Arabic plurals use the six Arabic forms');
lang = 'en';
ok(layered.t('a.n', {count: 1}) === '1 item' && layered.t('a.n', {count: 2}) === '2 items' && layered.t('a.n', {count: 0}) === '0 items' && layered.t('a.n', {count: 1.5}) === '1.5 items', 'English plurals use one and other');
ok(layered.t('nope') === 'nope' && warnings.length === 1 && /missing message "nope"\. Add it to client\/src\/i18n\/messages\.en\.js/.test(warnings[0]), 'a key in neither table returns the key and says which file to add it to');
lang = 'xx';
ok(layered.t('a.both') === 'both en', 'an unknown language falls back to English');
ok(createI18n({k: 'v'}, {lang: 'ar', dev: true, warn: m => warnings.push(m)}).t('x') === 'x' && /messages\.ar\.js/.test(warnings.at(-1)), 'the Arabic table names its own file in the warning');
ok(layered.t('a.n', {count: 1000}) === '1,000 items' && createLangI18n({en: {'p': '{n} points'}}, () => 'en').t('p', {n: 1234567}) === '1,234,567 points', 'numbers in English messages are written with a thousands comma and Latin digits');

console.log('-- the two tables stay in step');
const ph = v => { const text = typeof v === 'string' ? [v] : Object.values(v); return [...new Set(text.flatMap(x => [...x.matchAll(/\{(\w+)\}/g)].map(m => m[1])))].sort().join(); };
const missingInEn = Object.keys(messages).filter(k => !Object.hasOwn(messagesEn, k));
ok(missingInEn.length === 0, `every Arabic key has an English message (the other way round is allowed: learner and administrator screens are English only) (missing: ${missingInEn.join(', ') || 'none'})`);
const mismatch = Object.keys(messages).filter(k => Object.hasOwn(messagesEn, k) && ph(messages[k]) !== ph(messagesEn[k]));
ok(mismatch.length === 0, `a message uses the same {variables} in both languages (different: ${mismatch.join(', ') || 'none'})`);
const badEn = Object.entries(messagesEn).filter(([, v]) => typeof v === 'object' && !(typeof v.one === 'string' && typeof v.other === 'string')).map(([k]) => k);
ok(badEn.length === 0 && Object.keys(messagesEn).every(k => /^[a-z]+(\.[a-z0-9_]+)+$/.test(k)), `an English plural message has "one" and "other"; every key is a dotted lower-case name (bad: ${badEn.join(', ') || 'none'})`);
ok(Object.values(messagesEn).every(v => typeof v === 'string' ? !/[\u0600-\u06FF]/.test(v) : Object.values(v).every(x => !/[\u0600-\u06FF]/.test(x))), 'the English table holds no Arabic text');

console.log('-- React');
{
  function Probe() { return React.createElement('span', null, useLang()); }
  setActiveLang('ar');
  ok(renderToString(React.createElement(Probe)).includes('>en<'), 'on the server (before the browser runs) the language is the default, English, so server and browser markup agree');
  setActiveLang('en');
  const src = await readFile(new URL('../client/src/i18n/react.js', import.meta.url), 'utf8');
  ok(/useSyncExternalStore\(subscribeLang, getActiveLang, \(\) => DEFAULT_LANG\)/.test(src), 'the hook subscribes to the store, so a screen renders again when the language changes');
}

if (failures) { console.error(`\ni18n language tests FAILED (${failures}).`); process.exit(1); }
console.log('\ni18n language tests passed.');
process.exit(0);
