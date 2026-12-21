// English text of the landing page, written in the console next to the Arabic text. The server keeps both (server/landing.js),
// the page reads the one of its language (client/src/landingContent.js, Marketing.jsx), and an empty block keeps the built-in text.
import {readFile} from 'node:fs/promises';
import {parseContent, LIMITS, publicView, normalize} from '../server/landing.js';
import {readClient} from './i18n-source.mjs';
import {pick, pickFaqs, faqList, BILLING_FAQS_EN, BILLING_FAQS} from '../client/src/landingContent.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const status = fn => { try { fn(); return 0; } catch (e) { return e.status || 500; } };

console.log('-- the server keeps an English version of each block');
const c = parseContent({heroTitle: 'عنوان', heroTitleEn: '  Speak English for real  ', heroEmEn: 'Start today', heroSubtitleEn: 'Practice in real situations.', ctaEn: 'Start now'});
ok(c.heroTitle === 'عنوان' && c.heroTitleEn === 'Speak English for real' && c.heroEmEn === 'Start today' && c.ctaEn === 'Start now', 'Arabic and English blocks are saved side by side (English text is trimmed)');
ok(parseContent({heroTitleEn: 'Only English'}).heroTitleEn === 'Only English', 'an English block alone is enough to save');
ok(Object.keys(parseContent({heroTitle: 'x'})).join() === 'heroTitle', 'a draft with no English text stays as it was (nothing is added)');
ok(LIMITS.heroTitleEn === LIMITS.heroTitle && LIMITS.heroSubtitleEn === LIMITS.heroSubtitle && LIMITS.ctaEn === LIMITS.cta, 'an English block has the same length limit as its Arabic block');
ok(status(() => parseContent({heroTitleEn: 'x'.repeat(LIMITS.heroTitleEn + 1)})) === 400 && status(() => parseContent({ctaEn: 5})) === 400, 'an English block that is too long or not text is refused');
ok(status(() => parseContent({heroTitleEn: '<b>Hi</b>'})) === 400 && status(() => parseContent({heroEmEn: 'a <script>x</script>'})) === 400, 'HTML is refused in English text too');
ok(status(() => parseContent({heroSubtitleEn: 'Only 300 EGP a month'})) === 400 && status(() => parseContent({heroSubtitleEn: 'From 450 pounds'})) === 400 && status(() => parseContent({heroSubtitleEn: 'EGP 450'})) === 400, 'a price in English text is refused (prices live on the pricing page)');
ok(parseContent({heroSubtitleEn: 'Plans for every level, from beginner to advanced'}).heroSubtitleEn.length > 20, 'ordinary English text with no price is fine');
ok(status(() => parseContent({heroTitleEN: 'typo'})) === 400, 'a mistyped block name is still refused');

ok(status(() => parseContent({heroSubtitleEn: 'From 300 Egyptian pounds'})) === 400 && status(() => parseContent({heroSubtitleEn: 'Only $300 a month'})) === 400 && status(() => parseContent({heroSubtitleEn: '£300'})) === 400 && status(() => parseContent({heroSubtitleEn: 'Pay 300 E\u00adGP'})) === 400 && status(() => parseContent({heroSubtitleEn: '\uFF13\uFF10\uFF10 EGP'})) === 400 && status(() => parseContent({heroSubtitleEn: 'EG\u200dP 300'})) === 400, 'more ways to write a price are refused: "300 Egyptian pounds", $, \u00a3, a soft hyphen, a joiner, full-width digits');
ok(status(() => parseContent({heroSubtitleEn: 'Step 2. Pounding the same sound'})) === 0 && status(() => parseContent({heroSubtitleEn: 'Compound 3 words'})) === 0 && status(() => parseContent({heroSubtitleEn: 'Many pounds of effort'})) === 0 && status(() => parseContent({heroSubtitleEn: 'Join 2 free lessons'})) === 0, 'ordinary English that only contains the letters is not a price (compound 3, pounding, pounds of effort)');

console.log('-- questions: an Arabic pair, an English pair, or both');
const faq = parseContent({faqs: [{q: 'سؤال؟', a: 'جواب', qEn: 'A question?', aEn: 'An answer'}, {q: 'سؤال ٢', a: 'جواب ٢'}, {qEn: 'English only?', aEn: 'Yes'}, {q: '', a: '', qEn: '', aEn: ''}]}).faqs;
ok(faq.length === 3 && faq[0].qEn === 'A question?' && faq[1].qEn === undefined && faq[2].q === undefined && faq[2].qEn === 'English only?', 'three kinds of question are kept; an empty one is dropped; no empty keys are added');
ok(status(() => parseContent({faqs: [{qEn: 'only a question', aEn: ''}]})) === 400 && status(() => parseContent({faqs: [{q: 'سؤال', a: 'جواب', qEn: 'x', aEn: ''}]})) === 400, 'half of a pair (in either language) is refused');
ok(status(() => parseContent({faqs: [{qEn: 'Same?', aEn: 'a'}, {qEn: ' same? ', aEn: 'b'}]})) === 400, 'an English question may appear once, after trimming and lower-casing');
ok(status(() => parseContent({faqs: [{q: 'سؤال', a: 'جواب', qEn: 'Same', aEn: 'a'}, {q: 'سؤال آخر', a: 'جواب', qEn: 'Other', aEn: 'b'}]})) === 0, 'different questions in both languages are fine');
ok(status(() => parseContent({faqs: [{q: 'سؤال', a: 'جواب', qEn: 'Hello', aEn: 'it costs 100 EGP'}]})) === 400, 'a price in an English answer is refused');
const old = parseContent({heroTitle: 'عنوان', faqs: [{q: 'سؤال؟', a: 'جواب'}]});
ok(old.faqs[0].qEn === undefined && publicView({published: {version: 1, content: old}}).content.heroTitle === 'عنوان', 'text saved before the English fields existed still loads the same way');
ok(normalize(null).published === null && publicView(null).content === null, 'nothing published still means the built-in text');

console.log('-- the page reads the text of its language');
const cms = {heroTitle: 'عنوان', heroTitleEn: 'English title', heroEm: 'ثانية', faqs: [{q: 'س؟', a: 'ج'}, {qEn: 'Q en?', aEn: 'A en'}, {q: 'س٢', a: 'ج٢', qEn: 'Q2 en?', aEn: 'A2 en'}]};
ok(pick(cms, 'heroTitle', 'built-in') === 'عنوان' && pick(cms, 'heroTitle', 'built-in', 'ar') === 'عنوان', 'the Arabic page reads the Arabic block (as before)');
ok(pick(cms, 'heroTitle', 'built-in', 'en') === 'English title', 'the English page reads the English block');
ok(pick(cms, 'heroEm', 'built-in', 'en') === 'built-in' && pick(cms, 'cta', 'built-in', 'ar') === 'built-in' && pick(null, 'cta', 'x', 'en') === 'x' && pick({ctaEn: '  '}, 'cta', 'x', 'en') === 'x', 'an empty or missing block keeps the built-in text, in either language');
ok(pickFaqs(cms, [['b', 'b']], 'ar').items.map(x => x[0]).join('|') === 'س؟|س٢' && pickFaqs(cms, [['b', 'b']], 'en').items.map(x => x[0]).join('|') === 'Q en?|Q2 en?', 'each page lists the questions that have a pair in its language');
ok(pickFaqs({faqs: [{q: 'س؟', a: 'ج'}]}, [['b', 'b']], 'en').published === false && pickFaqs({faqs: [{qEn: 'Q?', aEn: 'A'}]}, [['b', 'b']], 'ar').published === false, 'a language with no questions of its own keeps the built-in list');
const en = faqList(cms, [['built-in?', 'a']], {lang: 'en'});
ok(en.length === 4 && en[0].q === 'Q en?' && en.slice(2).every(x => x.fixed) && en[2].q === BILLING_FAQS_EN[0][0], 'English page: its own questions, then the two fixed billing answers in English');
const ar = faqList(cms, [['built-in?', 'a']], {lang: 'ar'});
ok(ar.length === 4 && ar[0].q === 'س؟' && ar[2].q === BILLING_FAQS[0][0], 'Arabic page: its own questions, then the fixed billing answers in Arabic');
ok(faqList({}, [['built-in?', 'a']], {lang: 'en'})[0].q === 'built-in?', 'nothing published: the built-in list');

const dupe = faqList({faqs: [{qEn: 'is there a free VERSION', aEn: 'mine'}, {qEn: 'My own?', aEn: 'x'}]}, [['b', 'b']], {lang: 'en'});
ok(dupe.filter(x => x.q.toLowerCase().startsWith('is there a free')).length === 1 && dupe.find(x => /free version/i.test(x.q)).fixed === true, 'a published question that only differs in case or the end mark is replaced by the fixed billing question');

console.log('-- the marketing page');
const mk = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8');
ok(/const cmsFor=cms;/.test(mk) && !/getActiveLang\(\)==='ar'\?cms:null/.test(mk), 'the English pages no longer ignore the published text');
ok(['heroTitle', 'heroEm', 'heroSubtitle', 'cta'].every(k => new RegExp(`pick\\(cms,'${k}',[^)]*\\),?getActiveLang\\(\\)\\)|pick\\(cms,'${k}',t\\('[a-z0-9_.]+'\\),getActiveLang\\(\\)\\)`).test(mk)), 'the four hero blocks are read in the language of the page');

console.log('-- the console form');
const form = await readClient('AdminLanding.jsx', 'en');
ok(['heroTitleEn', 'heroEmEn', 'heroSubtitleEn', 'ctaEn'].every(k => form.includes(`key: '${k}'`)) && form.indexOf("key: 'heroTitleEn'") < form.indexOf("key: 'heroTitle',"), 'the form has an English field for each block, listed before the Arabic one');
ok(/lang=\{f\.lang\} dir=\{f\.lang === 'ar' \? 'rtl' : 'ltr'\}/.test(form) && /lang="ar" dir="rtl"[^>]*value=\{x\.q\}/.test(form) && /lang="en" dir="ltr"[^>]*value=\{x\.qEn\}/.test(form), 'Arabic boxes are right-to-left, English boxes left-to-right');
ok(/faqs: \[\.\.\.f\.faqs, \{q: '', a: '', qEn: '', aEn: ''\}\]/.test(form) && /qEn: x\.qEn \|\| ''/.test(form), 'a new question has all four boxes, and old saved questions load with empty English boxes');
ok(/Question \(English\)/.test(form) && /Question \(Arabic\)/.test(form) && /keeps its original text on its page/.test(form), 'the form says which box is which language and that an empty language keeps the original text');

if (failures) { console.error(`Landing English tests FAILED (${failures}).`); process.exit(1); }
console.log('Landing English tests passed.');
