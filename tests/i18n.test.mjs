// SHC-3 i18n helper (client/src/i18n): t(key, vars), the Arabic plural rules, number and date formatting (Latin digits, Cairo
// time) and the <Ltr> component. The helper is plain JavaScript, so it is tested directly; <Ltr> is compiled with Vite's
// transform and rendered on the server.
import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {transformWithEsbuild} from 'vite';
import {setActiveLang} from '../client/src/i18n/lang.js';
import {t as tDefault, has, createI18n, pluralCategory, formatNumber, formatDate, formatTime, formatDateTime, messages, PLURAL_CATEGORIES, DEFAULT_DIGITS, TIME_ZONE, LOCALE} from '../client/src/i18n/index.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const read = p => readFile(new URL(p, import.meta.url), 'utf8');
const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;
const make = (table, extra = {}) => { const warnings = []; return {...createI18n(table, {dev: true, warn: m => warnings.push(m), ...extra}), warnings}; };

console.log('-- t(key, vars)');
{
  const {t, warnings} = make({'a.hello': 'أهلًا {name}', 'a.n': 'لديك {n} نقطة', 'a.two': '{x} و{y}', 'a.plain': 'نص'});
  ok(t('a.plain') === 'نص' && warnings.length === 0, 'a message is returned as written, with no warning');
  ok(t('a.hello', {name: 'سارة'}) === 'أهلًا سارة' && t('a.two', {x: 'أ', y: 'ب'}) === 'أ وب', 'variables fill {name} (and several in one message)');
  ok(t('a.n', {n: 1234567}) === 'لديك 1,234,567 نقطة' && !ARABIC_INDIC.test(t('a.n', {n: 42})), 'a number variable is written with Latin digits (and a thousands separator)');
  ok(t('a.n', {n: 42, digits: 'arab'}) === 'لديك ٤٢ نقطة', 'digits: "arab" asks for Arabic-Indic digits for that call');
  ok(t('a.hello', {name: '<b>x</b>'}) === 'أهلًا <b>x</b>' && t('a.hello', {name: 5}) === 'أهلًا 5', 'a string variable is used as it is (React escapes it when shown); it is not parsed');
  ok(t('a.hello', {name: '{n}'}) === 'أهلًا {n}', 'a variable value that looks like {n} is not filled again');
}
{
  const {t, warnings} = make({'a.hello': 'أهلًا {name}'});
  ok(t('no.such.key') === 'no.such.key' && warnings.length === 1 && /missing message "no\.such\.key"/.test(warnings[0]), 'a missing key returns the key itself and warns (development)');
  t('no.such.key'); t('no.such.key');
  ok(warnings.length === 1, 'the same missing key warns only once');
  ok(t('a.hello') === 'أهلًا {name}' && warnings.some(w => /needs the variable \{name\}/.test(w)) && t('a.hello', {name: null}) === 'أهلًا {name}', 'a missing variable stays visible as {name} and warns');
  ok(['constructor', '__proto__', 'toString', 'hasOwnProperty'].every(k => t(k) === k) && warnings.filter(w => /missing message/.test(w)).length === 5, 'prototype names are missing keys, never functions or objects (own keys only)');
  ok(make({}, {dev: true}).t('') === '' && String(make({}).t(undefined)) === 'undefined', 'an empty or undefined key does not throw');
}
{
  const {t, warnings} = make({'a.hello': 'أهلًا {name}'}, {dev: false});
  ok(t('missing') === 'missing' && t('a.hello') === 'أهلًا {name}' && warnings.length === 0, 'in production (dev: false) there are no warnings, and the fallback is the same');
  setActiveLang('ar');
  ok(tDefault('common.save') === 'حفظ' && has('common.save') && !has('nope') && !has('constructor') && tDefault('common.cancel') === 'إلغاء', 'the default translator reads the Arabic table while the Arabic version is on screen');
  setActiveLang('en');
}

console.log('-- plural rules');
{
  const expected = {0: 'zero', 1: 'one', 2: 'two', 3: 'few', 5: 'few', 10: 'few', 11: 'many', 26: 'many', 99: 'many', 100: 'other', 101: 'other', 102: 'other', 103: 'few', 110: 'few', 111: 'many', 199: 'many', 200: 'other', 1.5: 'other'};
  const wrong = Object.entries(expected).filter(([n, c]) => pluralCategory(Number(n)) !== c).map(([n, c]) => `${n}!=${c}`);
  ok(wrong.length === 0, `Arabic has six forms: 0 zero, 1 one, 2 two, 3-10 few, 11-99 many, 100-102 other, 103 few, 111 many (wrong: ${wrong.join(' ') || 'none'})`);
  ok(PLURAL_CATEGORIES.join() === 'zero,one,two,few,many,other', 'the six category names');
  const {t} = make(messages);
  const cases = {0: 'لا توجد دروس', 1: 'درس واحد', 2: 'درسان', 3: '3 دروس', 10: '10 دروس', 11: '11 درسًا', 99: '99 درسًا', 100: '100 درس', 102: '102 درس', 103: '103 دروس', 1000: '1,000 درس'};
  const bad = Object.entries(cases).filter(([n, s]) => t('lessons.count', {count: Number(n)}) !== s).map(([n]) => n);
  ok(bad.length === 0, `t picks the right form for a count (wrong: ${bad.join(' ') || 'none'})`);
  ok(t('streak.days', {count: 2}) === 'يومان متتاليان' && t('order.items', {count: 12}) === '12 طلبًا', 'the other plural messages in the table follow the same rule');
  const w = make(messages);
  ok(w.t('lessons.count') === '{count} درس' && w.warnings.some(x => /pass \{count: number\}/.test(x)), 'no count: the "other" form is used, {count} stays visible, and it warns');
  ok(make(messages).t('lessons.count', {count: '1'}) === '1 درس', 'a count that is not a number (a string "1") is not guessed: the "other" form is used, not "one"');
  ok(make({k: {other: '{count} x', one: 'one x'}}).t('k', {count: 2}) === '2 x' && make({k: {one: 'one x'}}).t('k', {count: 2}) === 'k', 'a missing category falls back to "other"; no "other" at all is a missing message (the key)');
  const incomplete = Object.entries(messages).filter(([, v]) => typeof v === 'object').filter(([, v]) => PLURAL_CATEGORIES.some(c => typeof v[c] !== 'string')).map(([k]) => k);
  ok(Object.values(messages).some(v => typeof v === 'object') && incomplete.length === 0, `every plural message in the Arabic table has all six forms (incomplete: ${incomplete.join(', ') || 'none'})`);
  ok(Object.values(messages).every(v => typeof v === 'string' || typeof v === 'object') && Object.keys(messages).every(k => /^[a-z]+(\.[a-z0-9_]+)+$/.test(k)), 'the table holds only strings and plural objects, with dotted lower-case keys');
}

console.log('-- numbers and dates');
{
  ok(LOCALE === 'ar-EG' && DEFAULT_DIGITS === 'latn' && TIME_ZONE === 'Africa/Cairo', 'the site default: locale ar-EG, Latin digits, Cairo time');
  ok(formatNumber(1234567.891) === '1,234,567.891' && formatNumber(0) === '0' && formatNumber(-5).replace(/[\u200e\u200f\u061c]/g, '') === '-5' && !ARABIC_INDIC.test(formatNumber(9876543210)), 'numbers: Latin digits by default');
  ok(ARABIC_INDIC.test(formatNumber(1234.5, {digits: 'arab'})) && !/[0-9]/.test(formatNumber(1234.5, {digits: 'arab'})), 'numbers: digits "arab" gives Arabic-Indic digits only');
  ok(formatNumber(0.256, {style: 'percent'}).startsWith('26') && /^1,23[45]$/.test(formatNumber(1234.5, {maximumFractionDigits: 0})), 'Intl options are passed through (percent, fraction digits)');
  ok(formatNumber('x') === '' && formatNumber(NaN) === '' && formatNumber(Infinity) === '' && formatNumber(undefined) === '' && formatNumber(null) === '0', 'a value that is not a finite number gives an empty string, never throws (null is 0)');
  const when = '2026-03-05T22:30:00Z'; // 00:30 on 6 March in Cairo (UTC+2 in March)
  const d = formatDate(when);
  ok(/\b6\b/.test(d) && d.includes('مارس') && d.includes('2026') && !ARABIC_INDIC.test(d), `a date is the Cairo day, Gregorian, Latin digits (${d})`);
  ok(/\b5\b/.test(formatDate(when, {timeZone: 'UTC'})) && /\b6\b/.test(formatDate(new Date(when))) && formatDate(Date.parse(when)) === d, 'timeZone can be changed; a Date, a timestamp and an ISO string give the same result');
  ok(ARABIC_INDIC.test(formatDate(when, {digits: 'arab'})), 'digits: "arab" works for dates too');
  const tm = formatTime(when), dt = formatDateTime(when);
  ok(/^12:30/.test(tm) && !ARABIC_INDIC.test(tm) && dt.includes('2026') && dt.includes('12:30') && !ARABIC_INDIC.test(dt), `time is Cairo time (${tm}) and date-time has both (${dt})`);
  ok(['', 'not a date', null, undefined, {}, NaN, true].every(v => formatDate(v) === '' && formatTime(v) === '' && formatDateTime(v) === ''), 'a value that is not a date (empty, text, null, undefined, an object, NaN, a boolean) gives an empty string and never throws');
  ok(formatDate(when, {dateStyle: 'short'}).length < formatDate(when, {dateStyle: 'full'}).length, 'dateStyle can be changed');
}

console.log('-- <Ltr>');
{
  const SRC = new URL('../client/src/i18n/Ltr.jsx', import.meta.url), OUT = new URL('../node_modules/.usam-i18n-test/', import.meta.url);
  await mkdir(OUT, {recursive: true});
  await writeFile(new URL('Ltr.mjs', OUT), (await transformWithEsbuild(await readFile(SRC, 'utf8'), 'Ltr.jsx', {loader: 'jsx', jsx: 'automatic', format: 'esm'})).code);
  const {Ltr} = await import(pathToFileURL(join(OUT.pathname, 'Ltr.mjs')).href), React = (await import('react')).default, {renderToStaticMarkup: html} = await import('react-dom/server');
  const h = React.createElement;
  ok(html(h(Ltr, null, 'USL-AB12')) === '<bdi dir="ltr" lang="en">USL-AB12</bdi>', '<Ltr> renders <bdi dir="ltr" lang="en">');
  ok(html(h(Ltr, {lang: 'de'}, 'Guten Tag')) === '<bdi dir="ltr" lang="de">Guten Tag</bdi>' && /^<span dir="ltr" lang="en" class="x">/.test(html(h(Ltr, {as: 'span', className: 'x'}, 'a'))) && /^<code /.test(html(h(Ltr, {as: 'code'}, 'a'))), 'lang and as can be changed');
  ok(/^<bdi /.test(html(h(Ltr, {as: 'script'}, 'a'))) && /^<bdi /.test(html(h(Ltr, {as: 'div'}, 'a'))) && /^<bdi /.test(html(h(Ltr, {as: undefined}, 'a'))), 'an element that is not on the allowed list becomes bdi (no script, no div)');
  ok(/dir="ltr"/.test(html(h(Ltr, {dir: 'rtl'}, 'a'))) && !/dir="rtl"/.test(html(h(Ltr, {dir: 'rtl'}, 'a'))), 'a caller cannot turn dir="ltr" off');
  ok(html(h(Ltr, null, '<script>alert(1)</script>')).includes('&lt;script&gt;') && !html(h(Ltr, null, '<script>')).includes('<script>'), 'the text inside is escaped');
  ok(/title="t"/.test(html(h(Ltr, {title: 't'}, 'a'))), 'other attributes such as title pass through');
}

console.log('-- files and docs');
{
  const files = await readdir(new URL('../client/src/i18n/', import.meta.url));
  ok(['index.js', 'messages.ar.js', 'messages.en.js', 'lang.js', 'react.js', 'Ltr.jsx'].every(f => files.includes(f)), 'the helper has index.js, the two message tables, lang.js, react.js and Ltr.jsx');
  const src = (await readdir(new URL('../client/src/', import.meta.url))).filter(f => /\.(js|jsx)$/.test(f));
  const users = []; for (const f of src) if (/["']\.\/i18n(\/[\w.]*)?["']/.test(await read('../client/src/' + f))) users.push(f);
  const allowed = ['Admin.jsx', 'AdminAsLearner.jsx', 'AdminContent.jsx', 'AdminControl.jsx', 'AdminExport.jsx', 'AdminInbox.jsx', 'AdminLanding.jsx', 'AdminPalette.jsx', 'AdminPlans.jsx', 'AdminStates.jsx', 'AdminWinback.jsx', 'Attribution.jsx', 'Classes.jsx', 'Customer.jsx', 'Friends.jsx', 'Gate.jsx', 'LandingIntro.jsx', 'LegalNote.jsx', 'Marketing.jsx', 'PortalExtras.jsx', 'Reader.jsx', 'SceneEditor.jsx', 'arHelp.jsx', 'main.jsx', 'pageMeta.js'];
  ok(users.every(f => allowed.includes(f)) && allowed.every(f => users.includes(f)), `the screens that use the helper are the marketing, account, trust, learner and administrator pages (FOUND: ${users.join(', ')})`);
  const doc = await read('../docs/I18N.md');
  ok(/Latin digits/.test(doc) && /Africa\/Cairo/.test(doc) && /Intl\.PluralRules/.test(doc) && /<Ltr>/.test(doc) && /zero/.test(doc) && /DEFAULT_DIGITS/.test(doc), 'docs/I18N.md states the digits choice and why, the time zone, the plural rules and <Ltr>');
}

if (failures) { console.error(`\ni18n tests FAILED (${failures}).`); process.exit(1); }
console.log('\ni18n tests passed.');
