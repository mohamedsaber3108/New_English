// The English version of the marketing, account and trust pages: the two tables agree, the English one has no Arabic, the page
// meta, the API texts, the language switch and the legal note behave, and every Arabic API text has an English twin.
import {readFile} from 'node:fs/promises';
import {messages, messagesEn, translatorFor} from '../client/src/i18n/index.js';
import {setActiveLang, resetLang, getChosenLang, getActiveLang} from '../client/src/i18n/lang.js';
import {apiText} from '../client/src/apiText.js';
import {EN, englishOf, addEnglish} from '../server/messagesEn.js';
import {pageMeta, BILINGUAL_PAGES, hasBothLanguages} from '../client/src/pageMeta.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const hasArabic = s => /[\u0600-\u06FF]/.test(s);
const vars = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
const AREAS = /^(mkt|intro|attr|acct|portal|gate|legal)\./;

console.log('-- the two tables');
const areaKeys = Object.keys(messages).filter(k => AREAS.test(k));
ok(areaKeys.length > 400, `the marketing, account and trust areas have many keys (${areaKeys.length})`);
ok(areaKeys.every(k => Object.hasOwn(messagesEn, k)), 'every Arabic key of these areas has an English one');
const badVars = areaKeys.filter(k => vars(messages[k]) !== vars(messagesEn[k]));
ok(badVars.length === 0, `the English text keeps the same {vars} as the Arabic one (${badVars.slice(0, 3).join(', ')})`);
const arabicInEn = Object.keys(messagesEn).filter(k => AREAS.test(k) && hasArabic(messagesEn[k]) && k !== 'legal.note');
ok(arabicInEn.length === 0, `the English text has no Arabic letters (${arabicInEn.slice(0, 3).join(', ')})`);
const emptyEn = Object.keys(messagesEn).filter(k => AREAS.test(k) && !String(messagesEn[k]).trim());
ok(emptyEn.length === 0, 'no English text is empty');
const sameAsAr = areaKeys.filter(k => messages[k] === messagesEn[k] && /[a-z]{4}/i.test(messages[k]));
ok(sameAsAr.length < 40, `almost no key has the same English and Arabic text (${sameAsAr.length})`);
ok(!areaKeys.some(k => /Basic\b/.test(messagesEn[k]) && /plan/i.test(messagesEn[k])), 'the plan is called Essential, not Basic');
ok(areaKeys.every(k => !/\bTODO\b|\bFIXME\b|lorem/i.test(messagesEn[k])), 'no placeholder text');

console.log('-- one page, both languages');
const en = translatorFor('en'), ar = translatorFor('ar');
const sample = areaKeys.filter(k => k.startsWith('mkt.')).slice(0, 5);
ok(sample.every(k => en.t(k) === messagesEn[k] && ar.t(k) === messages[k]), 'a fixed translator gives the text of its language');
ok(en.t('legal.note').length > 20 && !hasArabic(en.t('legal.note')), 'the legal note is a plain English sentence');

console.log('-- page meta follows the language');
ok(BILINGUAL_PAGES.every(p => hasBothLanguages(p)), 'every bilingual page has both versions');
for (const p of ['landing', 'pricing', 'faq', 'contact', 'account']) {
  const e = pageMeta(p, 'en'), a = pageMeta(p, 'ar');
  ok(e.lang === 'en' && e.dir === 'ltr' && !hasArabic(e.title + e.description) && a.lang === 'ar' && a.dir === 'rtl' && hasArabic(a.description), `${p}: English and Arabic meta agree with their language`);
}
ok(pageMeta('coach', 'ar').lang === 'en', 'a workspace page stays English even when Arabic is chosen');

console.log('-- API texts');
ok(apiText({error: 'ع', errorEn: 'E'}, 'error', 'en') === 'E' && apiText({error: 'ع', errorEn: 'E'}, 'error', 'ar') === 'ع', 'English page shows the English twin, Arabic page the original');
ok(apiText({error: 'ع'}, 'error', 'en') === 'ع' && apiText({}, 'error', 'en') === '' && apiText(null, 'error', 'en') === '' && apiText({message: 'م', messageEn: 'M'}, 'message') === 'M', 'with no twin the original shows; nothing never shows as undefined');
ok(Object.keys(EN).every(hasArabic) && Object.values(EN).every(v => v && !hasArabic(v)), 'every entry maps an Arabic text to an English one');
ok(Object.keys(EN).length >= 50, `the table has ${Object.keys(EN).length} entries`);
const some = Object.keys(EN)[0];
ok(englishOf(some) === EN[some] && englishOf('نص غير معروف') === '' && englishOf(5) === '' && englishOf(undefined) === '', 'englishOf finds a known text and returns "" otherwise');
ok(englishOf('تغيّر السعر إلى 450 جنيه. راجع السعر الجديد ثم أكّد الطلب.').includes('450 EGP'), 'the changed-price text gets its number');
const body = {error: some};
ok(addEnglish(body).errorEn === EN[some] && addEnglish(body).error === some && body.errorEn === undefined, 'addEnglish adds errorEn and leaves the original alone');
ok(addEnglish({error: some, errorEn: 'Own'}).errorEn === 'Own', 'an answer with its own errorEn keeps it');
const plain = {ok: true};
ok(addEnglish(plain) === plain && addEnglish([1]).length === 1 && addEnglish(null) === null && addEnglish('x') === 'x', 'an answer with nothing to add is returned as it is');
ok(addEnglish({message: some}).messageEn === EN[some], 'message gets messageEn too');

console.log('-- every Arabic API text in the account server code has an English twin');
for (const f of ['customer.js', 'index.js', 'operations.js']) {
  const src = await readFile(new URL(`../server/${f}`, import.meta.url), 'utf8');
  const re = /(?:error|message)\s*:\s*(['"`])((?:(?!\1).)*[\u0600-\u06FF](?:(?!\1).)*)\1/g;
  const missing = []; let m;
  while ((m = re.exec(src))) if (!m[2].includes('${') && !Object.hasOwn(EN, m[2])) missing.push(m[2]);
  ok(missing.length === 0, `server/${f}: no Arabic error or message without an English twin (${missing.slice(0, 2).join(' | ')})`);
}

console.log('-- checkout errors, legal blocks, payment line');
const {CHECKOUT_ERRORS, openMpgsCheckout} = await import('../client/src/mpgsCheckout.js');
ok(Object.keys(CHECKOUT_ERRORS.ar).join() === Object.keys(CHECKOUT_ERRORS.en).join() && Object.values(CHECKOUT_ERRORS.en).every(v => v && !hasArabic(v) && /charged/.test(v)) && Object.values(CHECKOUT_ERRORS.ar).every(hasArabic), 'the three checkout refusals exist in both languages, and the English ones say nothing was charged');
const refusal = async lang => { try { await openMpgsCheckout({}, {}, lang); return ''; } catch (e) { return e.message; } };
ok(await refusal('en') === CHECKOUT_ERRORS.en.invalid && await refusal('ar') === CHECKOUT_ERRORS.ar.invalid && await refusal() === CHECKOUT_ERRORS.ar.invalid, 'openMpgsCheckout refuses in the language of the page, Arabic when no language is given');
const cust = await readFile(new URL('../client/src/Customer.jsx', import.meta.url), 'utf8'), portal = await readFile(new URL('../client/src/PortalExtras.jsx', import.meta.url), 'utf8');
ok(/<div className="c-card c-policy"><div \{\.\.\.legalAttrs\(\)\}>/.test(cust) && /<div className="x-card x-policy"><div \{\.\.\.legalAttrs\(\)\}>/.test(portal), 'only the Arabic legal blocks are marked lang=ar dir=rtl; the English links and choices beside them are not');
ok(!/dir="rtl">\{t\('portal\.payment_result/.test(portal) && /openMpgsCheckout\(data\.mpgs,window,getActiveLang\(\)\)/.test(cust), 'the payment result line follows the language, and checkout gets the language');

console.log('-- the switch and the legal note (the .jsx files cannot be imported in Node, so the source is read)');
resetLang();
const sw = await readFile(new URL('../client/src/i18n/LanguageSwitch.jsx', import.meta.url), 'utf8');
ok(/aria-pressed=\{lang === 'en'\}.*?>EN</.test(sw.replace(/\s+/g, ' ')) && /aria-pressed=\{lang === 'ar'\}.*?>ع</.test(sw.replace(/\s+/g, ' ')), 'the switch has an EN and an ع button, each saying whether it is on');
ok(/aria-label="English"/.test(sw) && /aria-label="العربية"/.test(sw) && /chooseLang\(next\)/.test(sw) && /applyPageMeta\(routeOf/.test(sw), 'each button is named in its own language; a click saves the choice and updates lang, dir, title and description');
const note = await readFile(new URL('../client/src/LegalNote.jsx', import.meta.url), 'utf8');
ok(/getActiveLang\(\) === 'en' \? \{lang: 'ar', dir: 'rtl'\} : \{\}/.test(note) && /className="legal-note"/.test(note) && /t\('legal\.note'\)/.test(note), 'English version: a note above the legal text and the Arabic text marked lang=ar dir=rtl; Arabic version: neither');
const arrows = await readFile(new URL('../client/src/i18n/Arrows.jsx', import.meta.url), 'utf8');
ok(/lang === 'ar' \? <ArrowLeft/.test(arrows) && /lang === 'ar' \? <ArrowUpLeft/.test(arrows), 'arrows point the way the language reads');
const css = await readFile(new URL('../client/src/marketing.css', import.meta.url), 'utf8');
ok(/\.lang-switch button\[aria-pressed="true"\]/.test(css) && /\.legal-note/.test(css) && /\.gate-ar/.test(css), 'the switch, the legal note and the Arabic gate line have styles');
ok(getChosenLang() === 'en' && getActiveLang() === 'en', 'reset goes back to English');

if (failures) { console.error(`English pages tests FAILED (${failures}).`); process.exit(1); }
console.log('English pages tests passed.');
