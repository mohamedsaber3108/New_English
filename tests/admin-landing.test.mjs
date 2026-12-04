// ADM-23 landing page text (server/landing.js, /api/admin/landing, GET /api/landing-content). Covers: its own
// permission, plain text only (no HTML), versions, draft vs published, publish needs a step-up and the version that was
// read, a reason and an audit row for each change, and the public page reading only the published version.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {parseContent, saveDraft, publishDraft, restorePrevious, clearPublished, normalize, publicView, adminView, LIMITS, HISTORY_MAX} from '../server/landing.js';
import {pick, pickFaqs, faqList, BILLING_FAQS, billingText} from '../client/src/landingContent.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {ROLES, can, PERMISSIONS} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const bad = f => { try { f(); return null; } catch (e) { return e.status; } };

console.log('-- rules');
ok('content.write' in PERMISSIONS && Object.keys(ROLES).filter(r => can(r, 'content.write')).sort().join() === 'admin,owner', 'its own permission content.write: owner and administrator; finance, support and viewer do not have it');
{
  const c = parseContent({heroTitle: '  عنوان جديد  ', cta: 'ابدأ الآن', heroSubtitle: '', faqs: [{q: 'سؤال؟', a: 'جواب.'}, {q: '', a: ''}]});
  ok(c.heroTitle === 'عنوان جديد' && c.cta === 'ابدأ الآن' && !('heroSubtitle' in c) && c.faqs.length === 1, 'text is trimmed; an empty block and an empty question are left out');
  ok(parseContent({heroTitle: 'a\u0000b\u0007c'}).heroTitle === 'abc', 'control characters are removed');
  ok(parseContent({heroTitle: 'a < b & c > d'}).heroTitle === 'a < b & c > d', 'a plain less-than sign is fine; it is kept as text');
  ok(bad(() => parseContent({})) === 400 && bad(() => parseContent({heroTitle: ' '})) === 400 && bad(() => parseContent(null)) === 400 && bad(() => parseContent([1])) === 400, 'nothing to save -> 400');
  ok(bad(() => parseContent({heroTitel: 'x'})) === 400, 'an unknown block name (a typo) is refused, not saved silently');
  ok(bad(() => parseContent({heroTitle: '<script>alert(1)</script>'})) === 400 && bad(() => parseContent({cta: '<b>x</b>'})) === 400 && bad(() => parseContent({heroEm: '<!-- x -->'})) === 400 && bad(() => parseContent({faqs: [{q: 'a', a: '<img src=x onerror=1>'}]})) === 400, 'HTML is refused in every block, including the FAQ');
  ok(bad(() => parseContent({heroTitle: 'x'.repeat(LIMITS.heroTitle + 1)})) === 400 && parseContent({heroTitle: 'x'.repeat(LIMITS.heroTitle)}).heroTitle.length === LIMITS.heroTitle, 'the length limit is enforced exactly');
  ok(bad(() => parseContent({heroTitle: 5})) === 400 && bad(() => parseContent({heroTitle: {a: 1}})) === 400 && bad(() => parseContent({faqs: 'x'})) === 400 && bad(() => parseContent({faqs: ['x']})) === 400, 'only text is accepted (no numbers, objects or lists in a text block)');
  ok(bad(() => parseContent({faqs: [{q: 'only a question', a: ''}]})) === 400, 'a question without an answer is refused');
  ok(bad(() => parseContent({faqs: Array.from({length: LIMITS.faqs + 1}, (_, i) => ({q: 'q' + i, a: 'a'}))})) === 400 && parseContent({faqs: Array.from({length: LIMITS.faqs}, (_, i) => ({q: 'q' + i, a: 'a'}))}).faqs.length === LIMITS.faqs, `at most ${LIMITS.faqs} questions`);
}
{
  const dup = faqs => bad(() => parseContent({faqs}));
  ok(dup([{q: 'ما هو السعر؟', a: 'أ'}, {q: 'ما هو السعر؟', a: 'ب'}]) === 400 && dup([{q: 'How  much?', a: 'a'}, {q: ' how much? ', a: 'b'}]) === 400 && dup([{q: 'A', a: 'a'}, {q: 'a', a: 'b'}]) === 400, 'a repeated question is refused (same text, or the same after trimming, spaces and letter case)');
  ok(parseContent({faqs: [{q: 'one', a: 'a'}, {q: 'two', a: 'a'}]}).faqs.length === 2 && parseContent({faqs: [{q: 'q1', a: 'same'}, {q: 'q2', a: 'same'}]}).faqs.length === 2, 'different questions are fine, even with the same answer');
  let msg = ''; try { parseContent({faqs: [{q: 'x', a: 'a'}, {q: 'x', a: 'b'}]}); } catch (e) { msg = e.message; }
  ok(/repeats an earlier question/.test(msg), 'the message says which question repeats');
  const priceBad = ['السعر ٣٠٠ جنيه', 'only 300 EGP', 'egp 450', '3000ج.م', '3,000 ج.م', 'بـ 1.5 جنيه', 'جنيه 300', '٤٥٠٠ جنيه شهريًا', 'EGP300', 'ج.م 300', '۳۰۰ جنيه'];
  let missed = priceBad.filter(s => bad(() => parseContent({heroSubtitle: s})) !== 400);
  ok(missed.length === 0, `an amount next to جنيه, EGP or ج.م is refused (missed: ${missed.join(' | ') || 'none'})`);
  missed = priceBad.filter(s => bad(() => parseContent({faqs: [{q: 'q', a: s}]})) !== 400 && bad(() => parseContent({cta: s})) !== 400);
  ok(missed.length === 0, 'the price rule applies to every block, including the FAQ');
  let pmsg = ''; try { parseContent({cta: '300 EGP'}); } catch (e) { pmsg = e.message; }
  ok(/Prices are not allowed in landing text/.test(pmsg) && /pricing page/.test(pmsg) && /cta/.test(pmsg), 'the message names the block and says prices live on the pricing page');
  ok(['جنيه واحد غالي', 'ابدأ مجانًا', 'خطة 2026', '3 مستويات', 'EGP is the currency', 'في 12 شهرًا', 'نحو 5 دقائق'].every(s => parseContent({heroSubtitle: s}).heroSubtitle === s), 'text with a number but no currency, or a currency name but no amount, is fine');
  const bidi = '\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069';
  ok(parseContent({heroTitle: 'a' + bidi + 'b'}).heroTitle === 'ab', 'bidi embedding, override and isolate controls U+202A-202E and U+2066-2069 are removed');
  ok(parseContent({heroTitle: 'ا\u200eب\u200fج'}).heroTitle === 'ا\u200eب\u200fج', 'the plain direction marks U+200E and U+200F are kept');
  ok(bad(() => parseContent({heroTitle: '<' + '\u202e' + 'script>'})) === 400, 'a bidi control cannot be used to hide an HTML tag from the check');
}
console.log('-- versions (pure)');
{
  const who = {id: 'a1', name: 'Ann'};
  let s = saveDraft(null, {heroTitle: 'one'}, who, '2026-01-01T00:00:00Z');
  ok(s.draft.version === 1 && s.published === null && publicView(s).content === null, 'the first save is version 1 and a draft; visitors see nothing from it');
  s = saveDraft(s, {heroTitle: 'two'}, who, '2026-01-01T00:01:00Z');
  ok(s.draft.version === 2 && s.draft.content.heroTitle === 'two', 'a second save is version 2 and replaces the draft');
  ok(bad(() => publishDraft(s, 1, who, 'x')) === 409 && bad(() => publishDraft(s, undefined, who, 'x')) === 409 && bad(() => publishDraft(s, '2abc', who, 'x')) === 409, 'publishing a version other than the current draft -> 409');
  ok(bad(() => publishDraft({counter: 3, draft: null, published: null, history: []}, 3, who, 'x')) === 404 && bad(() => publishDraft(null, 1, who, 'x')) === 404, 'no draft -> 404');
  const p = publishDraft(s, '2', who, '2026-01-01T00:02:00Z');
  ok(p.draft === null && publicView(p).version === 2 && publicView(p).content.heroTitle === 'two', 'publish moves the draft to published (version 2); visitors see it');
  const n = saveDraft(p, {heroTitle: 'three'}, who, '2026-01-01T00:03:00Z');
  ok(n.draft.version === 3 && publicView(n).version === 2 && publicView(n).content.heroTitle === 'two', 'a new draft (version 3) does not change what visitors see (still version 2)');
  ok(p.history.map(h => h.action).join() === 'draft,draft,publish' && p.history.every(h => /^[a-f0-9]{16}$/.test(h.hash) && !('content' in h)), 'the history lists versions, actions, who and a hash (not the text)');
  let big = null;
  for (let i = 0; i < HISTORY_MAX + 5; i++) big = saveDraft(big, {cta: 'v' + i}, who, 'x');
  ok(big.history.length === HISTORY_MAX && big.counter === HISTORY_MAX + 5 && adminView(big).draft.version === HISTORY_MAX + 5, `the history keeps the last ${HISTORY_MAX} entries; version numbers keep counting`);
  {
    // the way back: previous keeps the full text; restore swaps; built-in clears the published row but keeps the text
    const pub = (st, text, at) => publishDraft(saveDraft(st, {heroTitle: text}, who, at), normalize(st).counter + 1, who, at);
    let w = pub(null, 'first', 't1');
    ok(w.previous === null && bad(() => restorePrevious(w, 1, who, 't')) === 404, 'nothing live before: there is no previous to restore (404)');
    w = pub(w, 'second', 't2');
    ok(w.previous.content.heroTitle === 'first' && w.previous.version === 1 && w.published.version === 2 && adminView(w).previous.content.heroTitle === 'first', 'publishing keeps the previous published text in full');
    ok(bad(() => restorePrevious(w, 2, who, 't')) === 409 && bad(() => restorePrevious(w, undefined, who, 't')) === 409, 'restore needs the previous version the administrator saw (409 otherwise)');
    const r = restorePrevious(w, 1, who, 't3');
    ok(publicView(r).content.heroTitle === 'first' && publicView(r).version === 3 && r.published.restoredFrom === 1 && r.previous.content.heroTitle === 'second' && r.history.at(-1).action === 'restore', 'restore puts the previous text live under a NEW version (3), and the text it replaced becomes the previous');
    ok(publicView(restorePrevious(r, 2, who, 't4')).content.heroTitle === 'second', 'a second restore undoes the first');
    const b = clearPublished(r, 3, who, 't5');
    ok(publicView(b).content === null && b.published === null && b.previous.content.heroTitle === 'first' && b.history.at(-1).action === 'builtin', 'back to the built-in text: nothing is published, the live text is kept as previous');
    ok(bad(() => clearPublished(b, 3, who, 't')) === 404 && bad(() => clearPublished(r, 9, who, 't')) === 409, 'built-in with nothing published -> 404; a wrong version -> 409');
    ok(publicView(restorePrevious(b, b.previous.version, who, 't6')).content.heroTitle === 'first', 'after going back to the built-in text, restore brings the old text back');
    const keep = publishDraft(saveDraft(b, {heroTitle: 'third'}, who, 't7'), b.counter + 1, who, 't7');
    ok(keep.previous.content.heroTitle === 'first', 'publishing while nothing is live keeps the last live text as previous');
    ok(r.draft === null && saveDraft(r, {cta: 'x'}, who, 't').draft.version === r.counter + 1 && restorePrevious(saveDraft(r, {cta: 'draft'}, who, 't'), 2, who, 't').draft.content.cta === 'draft', 'restore does not touch an unpublished draft; version numbers keep counting up');
  }
  ok(publicView(undefined).content === null && publicView({published: null}).content === null && publicView('junk').content === null, 'a missing or damaged row means "use the built-in text"');
}
console.log('-- the page (client)');
{
  ok(pick(null, 'cta', 'built-in') === 'built-in' && pick({}, 'cta', 'built-in') === 'built-in' && pick({cta: '  '}, 'cta', 'built-in') === 'built-in' && pick({cta: 5}, 'cta', 'built-in') === 'built-in' && pick({cta: 'new'}, 'cta', 'built-in') === 'new', 'a block that is missing, empty or not text keeps the built-in text');
  const fb = [['q', 'a']];
  ok(pickFaqs(null, fb).items === fb && !pickFaqs(null, fb).published && pickFaqs({faqs: []}, fb).items === fb && pickFaqs({faqs: [{q: 'x'}]}, fb).items === fb, 'no usable FAQ items keeps the built-in questions');
  ok(pickFaqs({faqs: [{q: 'x', a: 'y'}]}, fb).items[0].join() === 'x,y' && pickFaqs({faqs: [{q: 'x', a: 'y'}]}, fb).published, 'published FAQ items replace the built-in ones');
  const mk = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8'), al = await readFile(new URL('../client/src/AdminLanding.jsx', import.meta.url), 'utf8');
  ok(!/dangerouslySetInnerHTML|innerHTML/.test(mk) && !/dangerouslySetInnerHTML|innerHTML/.test(al), 'neither the public page nor the console screen inserts HTML (text only)');
  ok(/pick\(cms,'heroTitle'/.test(mk) && /pick\(cms,'heroSubtitle'/.test(mk) && /pick\(cms,'cta'/.test(mk) && /faqList\(cms,faqs,/.test(mk) && /fetch\('\/api\/landing-content'\)/.test(mk), 'the home page reads the published hero title, subtitle, button and FAQ from /api/landing-content');
  ok(/<article key=\{i\}>/.test(mk) && !/<article key=\{q\}>/.test(mk), 'FAQ items use the index as the React key (not the question text)');
  ok(/function Pricing\(\{request,cms(,prices)?\}\)/.test(mk) && /<Pricing request=\{request\} cms=\{cms\}( prices=\{prices\})?\/>/.test(mk) && !/<Faq compact\/>/.test(mk), 'the Pricing page FAQ reads the same published FAQ as the home page (cms is passed to every Faq)');
  ok(/disabled=\{act\.busy \|\| dirty\}/.test(al) && /JSON\.stringify\(form\) !== JSON\.stringify\(toForm\(draft\.content\)\)/.test(al), 'the publish button is disabled while the form differs from the saved draft');
  ok(/landing\/restore/.test(al) && /landing\/builtin/.test(al) && /reasonHint/.test(al), 'the screen has restore-previous and back-to-built-in buttons that go through the reason and password dialog');
  const ops = await readFile(new URL('../server/operations.js', import.meta.url), 'utf8');
  ok(/log\('error', 'landing content read failed', \{code: /.test(ops) && !/landing content read failed[^\n]*e\??\.message/.test(ops), 'a failed public read is logged with the error code only (no text, no message) and the page still gets {content: null}');
}

console.log('-- zero-width characters and the price check');
{
  const zw = ['\u200b', '\u200c', '\u2060', '\ufeff'];
  const splitPrices = zw.flatMap(z => [`30${z}0 EGP`, `٣${z}٠٠ جنيه`, `300${z} ج.م`, `${z}450 EGP`, `EG${z}P 300`, `3000 جن${z}يه`]);
  const missed = splitPrices.filter(s => bad(() => parseContent({heroSubtitle: s})) !== 400);
  ok(missed.length === 0, `a price split by U+200B, U+200C, U+2060 or U+FEFF is still refused (${splitPrices.length} cases; missed: ${missed.join(' | ') || 'none'})`);
  ok(zw.every(z => parseContent({heroTitle: `a${z}b${z}c`}).heroTitle === 'abc'), 'those four characters are removed from the saved text');
  ok(parseContent({heroTitle: 'ا\u200eب\u200fج'}).heroTitle === 'ا\u200eب\u200fج' && parseContent({heroTitle: 'ab\u200dcd'}).heroTitle === 'ab\u200dcd', 'U+200E and U+200F are kept (and so is the joiner U+200D)');
}

console.log('-- billing wording stays');
{
  const builtin = [['q1', 'a1'], BILLING_FAQS[0], ['q3', 'a3'], ['q4', 'a4'], ['q5', 'a5'], ['q6', 'a6'], BILLING_FAQS[1]];
  const one = {faqs: [{q: 'سؤال واحد', a: 'جواب واحد'}]};
  for (const [page, compact] of [['Home', true], ['Pricing', true], ['the FAQ page', false]]) {
    const list = faqList(one, builtin, {compact});
    ok(list.length === 3 && list[0].q === 'سؤال واحد' && !list[0].fixed && list.slice(1).every(x => x.fixed) && list[1].q === BILLING_FAQS[0][0] && list[2].q === BILLING_FAQS[1][0], `${page}: a published list of ONE item still shows the two billing items, after it`);
  }
  const many = {faqs: Array.from({length: 10}, (_, i) => ({q: 'q' + i, a: 'a' + i}))};
  const compactMany = faqList(many, builtin, {compact: true}), fullMany = faqList(many, builtin, {compact: false});
  ok(compactMany.length === 4 && compactMany.slice(-2).every(x => x.fixed) && compactMany[0].q === 'q0' && compactMany[1].q === 'q1', 'Home and Pricing show 4 items at most, and the billing items are never the ones cut off');
  ok(fullMany.length === 12 && fullMany.slice(-2).every(x => x.fixed), 'the full FAQ page shows every published item and then the billing items');
  const dup = faqList({faqs: [{q: BILLING_FAQS[1][0], a: 'my own answer about paying'}, {q: 'other', a: 'x'}]}, builtin, {compact: false});
  ok(dup.length === 3 && dup.filter(x => x.q === BILLING_FAQS[1][0]).length === 1 && dup.find(x => x.q === BILLING_FAQS[1][0]).fixed && !JSON.stringify(dup).includes('my own answer'), 'a published question that repeats a billing question is replaced by the fixed one (no second copy, no edited answer)');
  const live = faqList(one, builtin, {compact: true, preview: false}), prev = faqList(one, builtin, {compact: true, preview: true});
  ok(live[2].a.includes('نموذج التواصل لا يحصّل مبلغًا') && live[1].a.includes('الدفع الإلكتروني يظهر من صفحة حسابك عند تفعيل بوابة الدفع') && prev[2].a.includes('لا يتم تحصيل أي مبلغ من النموذج') && prev[1].a.includes('لا يوجد دفع إلكتروني فعّال داخل هذه المعاينة'), 'the fixed items say the form charges nothing and when online payment appears (live site and static preview wording)');
  ok(billingText('x', false) === 'x' && billingText(BILLING_FAQS[0][1], true) === BILLING_FAQS[0][1], 'other text is never changed by the billing rewrite');
  // ADM-14: the fixed billing answer names no amount; prices come from the price book (EN: "Prices are shown on the plans page and come from the price book.")
  ok(BILLING_FAQS[0][1].includes('تظهر الأسعار في صفحة الخطط، وتأتي من جدول الأسعار.') && !/[0-9٠-٩]/.test(BILLING_FAQS[0][1]) && !/جنيه/.test(BILLING_FAQS[0][1]), 'the billing answer says prices are on the plans page and come from the price book, with no amount');
  ok(faqList(null, builtin, {compact: true}).length === 4 && faqList(null, builtin, {compact: false}).length === 7 && faqList({faqs: []}, builtin, {compact: false}).length === 7, 'nothing published: the built-in list is shown as before (4 on Home and Pricing, all on the FAQ page)');
  const mk = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8'), al = await readFile(new URL('../client/src/AdminLanding.jsx', import.meta.url), 'utf8');
  ok((mk.match(/<Faq compact cms=\{cms\}\/>/g) || []).length >= 2 && /function Pricing\(\{request,cms(,prices)?\}\)/.test(mk) && /<Faq preview=\{preview\} cms=\{cms\}\/>/.test(mk) && /faqList\(cms,faqs,\{compact,preview\}\)/.test(mk) && !/\bfaqs\.slice\(/.test(mk), 'Home, Pricing and the FAQ page all build their list with faqList (so the billing items are always there)');
  ok(/BILLING_FAQS\[0\]/.test(mk) && /BILLING_FAQS\[1\]/.test(mk) && !/لا يتم تحصيل أي مبلغ من النموذج/.test(mk), 'the built-in list takes those two items from the same fixed constants (one copy of the wording)');
  ok(/ثابتان/.test(al) && /لا يمكن حذفهما أو تعديلهما/.test(al) && !al.includes(BILLING_FAQS[1][1]), 'the console help text says the two billing items are fixed and cannot be removed or edited, and the form does not hold them');
}

console.log('-- first save at the same time (lockMeta)');
{
  const src = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('export async function lockMeta'), src.indexOf('export async function lockMeta') + 700);
  ok(fn.indexOf('INSERT INTO meta') > 0 && /ON CONFLICT \(key\) DO NOTHING/.test(fn) && fn.indexOf('INSERT INTO meta') < fn.indexOf('FOR UPDATE'), 'lockMeta creates the row (INSERT ... ON CONFLICT DO NOTHING) BEFORE it runs SELECT ... FOR UPDATE, so the first save has a row to lock');
  const db2 = await createDb({databaseUrl: process.env.DATABASE_URL || '', dataDir: 'memory://'});
  const KEY = 'landing_race_' + Date.now(), K2 = 'winback_like_' + Date.now(), who = {id: 'a1', name: 'Ann'};
  try {
    ok(!(await db2.query('SELECT 1 FROM meta WHERE key = $1', [KEY])).rows.length, 'no row exists for the key before the first save');
    const save = (text, hold = 30) => db2.tx(async q => { const before = await repo.lockMeta(q, KEY); const next = saveDraft(before, {cta: text}, who, 't'); await repo.meta.set(q, KEY, next); await sleep(hold); return next.draft.version; });
    const two = await Promise.all([save('A'), save('B')]);
    ok(two.slice().sort().join() === '1,2', `two first saves at the same time get versions 1 and 2, never two 1s (got ${two})`);
    const three = await Promise.all([save('C'), save('D'), save('E')]);
    ok(three.slice().sort().join() === '3,4,5', `three more at once get 3, 4 and 5 (got ${three})`);
    const final = await db2.tx(q => repo.meta.get(q, KEY));
    ok(final.counter === 5 && final.draft.version === 5, 'the stored counter ends at 5: no save was lost');
    // lockMeta keeps its behaviour for the win-back draft: a missing key gives null (and makes the row), an existing one gives its value
    const first = await db2.tx(q => repo.lockMeta(q, K2)), row = (await db2.query('SELECT value FROM meta WHERE key = $1', [K2])).rows[0];
    await db2.tx(async q => { await repo.lockMeta(q, K2); await repo.meta.set(q, K2, {text: 'x', version: 1}); });
    const again = await db2.tx(q => repo.lockMeta(q, K2));
    ok(first === null && row && row.value === null && again.version === 1 && again.text === 'x', 'lockMeta still returns null for a new key (and makes its row) and the stored value for an existing one, as win-back needs');
  } finally { await db2.query('DELETE FROM meta WHERE key = ANY($1)', [[KEY, K2]]).catch(() => {}); await db2.close(); }
}

console.log('-- the public route is under the global limit');
{
  const idx = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
  const lim = idx.indexOf("app.use('/api',limiter.middleware({name:'api'"), ops = idx.indexOf("app.use('/api',operationsRouter(");
  const line = idx.slice(0, lim).split('\n').length;
  ok(lim > 0 && ops > lim, `GET /api/landing-content lives in operationsRouter, mounted after the per-IP limiter for every /api route (server/index.js line ${line}: API_RATE_LIMIT_PER_MIN, default 120 per minute)`);
  const ops2 = await readFile(new URL('../server/operations.js', import.meta.url), 'utf8');
  ok(/router\.get\('\/landing-content'/.test(ops2) && /public, max-age=30/.test(ops2) && /no-store/.test(ops2), 'the route answers with a 30 second public cache; only the failure answer is no-store');
}

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-landing-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'ld' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k];
let child;
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });

try {
  const ownerEmail = `owner-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const login = async email => (await call('/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
  const stepUp = cookie => call('/admin/auth/step-up', {method: 'POST', cookie, body: {password: PW}});
  const owner = await login(ownerEmail), s = {};
  for (const role of ['finance', 'viewer']) {
    await stepUp(owner);
    await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role}-${RUN}@example.com`, name: role + ' person', role, password: PW, reason: 'landing test account'}});
    s[role] = await login(`${role}-${RUN}@example.com`);
    await stepUp(s[role]);
  }
  const events = async name => (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === name);
  const save = (who, content, reason = 'new hero text') => call('/admin/landing/draft', {method: 'PUT', cookie: who, body: {content, reason}});
  const publish = (who, version, reason = 'go live') => call('/admin/landing/publish', {method: 'POST', cookie: who, body: {version, reason}});

  const pub0 = await call('/landing-content');
  ok(pub0.status === 200 && pub0.data.content === null && pub0.data.version === null && pub0.headers.get('cache-control') === 'public, max-age=30', 'before anything is published, visitors get {content: null} (the built-in text), with no sign-in');
  ok((await call('/admin/landing')).status === 401 && (await save(null, {cta: 'x'})).status === 401, 'no session -> 401');
  const denied = [await call('/admin/landing', {cookie: s.viewer}), await save(s.viewer, {cta: 'x'}), await save(s.finance, {cta: 'x'}), await publish(s.viewer, 1)];
  ok(denied.every(r => r.status === 403), 'viewer and finance (no content.write) get 403 on read, save and publish, even after a step-up');
  const empty = await call('/admin/landing', {cookie: owner});
  ok(empty.status === 200 && empty.data.draft === null && empty.data.published === null && empty.data.limits.heroTitle === LIMITS.heroTitle, 'owner reads the empty state with the limits');

  const noReason = await call('/admin/landing/draft', {method: 'PUT', cookie: owner, body: {content: {cta: 'x'}}});
  ok(noReason.status === 400 && noReason.data.needReason === true, 'saving without a reason -> 400 {needReason:true}');
  const html = await save(owner, {heroTitle: '<script>alert(1)</script>'});
  ok(html.status === 400 && /no HTML/.test(html.data.error), 'HTML in a block -> 400');
  ok((await events('landing_draft_saved')).length === 0, 'refused saves wrote no audit row');

  const v1 = await save(owner, {heroTitle: 'عنوان "جديد" & أفضل', heroSubtitle: 'وصف جديد', cta: 'ابدأ', faqs: [{q: 'سؤال 1؟', a: 'جواب 1'}]});
  ok(v1.status === 200 && v1.data.draft.version === 1 && v1.data.published === null, 'owner saves a draft: version 1');
  ok((await call('/landing-content')).data.content === null, 'the draft is not visible to visitors');
  const a1 = (await events('landing_draft_saved'))[0];
  ok(a1?.meta.reason === 'new hero text' && a1.meta.version === 1 && a1.meta.blocks.join() === 'heroTitle,heroSubtitle,cta,faqs' && a1.actor?.role === 'owner' && !JSON.stringify(a1).includes('وصف جديد'), 'the audit row has who, version, blocks and the reason, not the text itself');

  const fresh = await login(ownerEmail);
  const noStep = await publish(fresh, 1);
  ok(noStep.status === 403 && noStep.data.stepUp === true, 'publishing without a recent password re-entry -> 403 {stepUp:true}');
  await stepUp(owner);
  const noReasonPub = await call('/admin/landing/publish', {method: 'POST', cookie: owner, body: {version: 1}});
  ok(noReasonPub.status === 400 && noReasonPub.data.needReason === true, 'publishing without a reason -> 400');
  ok((await publish(owner, 7)).status === 409 && (await publish(owner, undefined)).status === 409, 'publishing a version that is not the current draft -> 409');
  ok((await call('/landing-content')).data.content === null && (await events('landing_published')).length === 0, 'refused publishes changed nothing and wrote no audit row');

  const pub1 = await publish(owner, 1, 'launch the new text');
  ok(pub1.status === 200 && pub1.data.published.version === 1 && pub1.data.draft === null && pub1.data.published.content.cta === 'ابدأ', 'owner publishes version 1');
  const live = await call('/landing-content');
  ok(live.data.version === 1 && live.data.content.heroTitle === 'عنوان "جديد" & أفضل' && live.data.content.faqs[0].q === 'سؤال 1؟', 'visitors now get version 1, and the text comes back exactly as written (stored as text, not changed)');
  const p1 = (await events('landing_published'))[0];
  ok(p1?.meta.reason === 'launch the new text' && p1.meta.version === 1 && p1.meta.replaced === null, 'the publish audit row has who, version and the reason');
  ok((await publish(owner, 1)).status === 404, 'publishing again with no draft -> 404');

  const v2 = await save(owner, {heroTitle: 'نسخة ثانية'});
  ok(v2.data.draft.version === 2 && (await call('/landing-content')).data.version === 1, 'a new draft is version 2 and visitors still see version 1');
  const race = await Promise.all([save(owner, {cta: 'A'}), save(owner, {cta: 'B'})]);
  ok(race.every(r => r.status === 200) && race.map(r => r.data.draft.version).sort().join() === '3,4', 'two saves at the same time get two version numbers (3 and 4), never the same one');
  ok((await events('landing_draft_saved')).length === 4, 'one audit row per saved draft (4 in total)');
  const view = await call('/admin/landing', {cookie: owner});
  ok(view.data.published.version === 1 && view.data.draft.version === 4 && view.data.history.length === 5 && view.data.history.every(h => h.hash && !h.content), 'the console view lists the published version, the draft and the history (without text)');

  // FAQ, price and bidi rules through the API: refused with 400 and no audit row
  const draftsBefore = (await events('landing_draft_saved')).length;
  const dupApi = await save(owner, {faqs: [{q: 'نفس السؤال', a: 'أ'}, {q: ' نفس  السؤال ', a: 'ب'}]});
  const priceApi = await save(owner, {heroSubtitle: 'الباقة بـ 300 جنيه فقط'});
  ok(dupApi.status === 400 && /repeats an earlier question/.test(dupApi.data.error) && priceApi.status === 400 && /pricing page/.test(priceApi.data.error) && (await events('landing_draft_saved')).length === draftsBefore, 'a repeated question and a price are refused by the API (400, a clear message) and write no audit row');

  // the way back
  const restore = (who, version, reason = 'bring the old text back') => call('/admin/landing/restore', {method: 'POST', cookie: who, body: {version, reason}});
  const builtin = (who, version, reason = 'show the built-in text') => call('/admin/landing/builtin', {method: 'POST', cookie: who, body: {version, reason}});
  await stepUp(owner);
  ok((await restore(owner, 1)).status === 404 && (await builtin(owner, 9)).status === 409, 'nothing earlier to restore -> 404; a wrong published version for the built-in switch -> 409');
  const pub4 = await publish(owner, 4, 'second go live');
  ok(pub4.status === 200 && pub4.data.published.version === 4 && pub4.data.previous.version === 1 && pub4.data.previous.content.heroTitle === 'عنوان "جديد" & أفضل' && pub4.data.previous.content.faqs[0].q === 'سؤال 1؟', 'publishing keeps the previous published text in full (version 1) for the way back');
  const liveV4 = (await call('/landing-content')).data;
  ok([await restore(s.viewer, 1), await builtin(s.viewer, 4), await restore(s.finance, 1)].every(r => r.status === 403), 'viewer and finance get 403 on restore and on back-to-built-in');
  const freshA = await login(ownerEmail);
  const noStepR = await restore(freshA, 1), noStepB = await builtin(freshA, 4);
  ok(noStepR.status === 403 && noStepR.data.stepUp === true && noStepB.status === 403 && noStepB.data.stepUp === true, 'restore and back-to-built-in need a recent password re-entry (403 {stepUp:true})');
  const noReasonR = await call('/admin/landing/restore', {method: 'POST', cookie: owner, body: {version: 1}});
  ok(noReasonR.status === 400 && noReasonR.data.needReason === true && (await restore(owner, 7)).status === 409 && (await call('/landing-content')).data.version === liveV4.version, 'no reason -> 400; a wrong previous version -> 409; the live text did not change');
  ok((await events('landing_restored')).length === 0 && (await events('landing_reverted_to_builtin')).length === 0, 'refused way-back calls wrote no audit row');

  const back = await restore(owner, 1, 'the new text had a mistake');
  const liveBack = (await call('/landing-content')).data;
  ok(back.status === 200 && back.data.published.version === 5 && back.data.published.restoredFrom === 1 && back.data.previous.version === 4 && liveBack.version === 5 && liveBack.content.heroTitle === 'عنوان "جديد" & أفضل' && liveBack.content.faqs[0].q === 'سؤال 1؟', 'restore previous: version 1 text is live again under a new version number (5), and version 4 is now the previous');
  const rAud = (await events('landing_restored'))[0];
  ok(rAud?.meta.reason === 'the new text had a mistake' && rAud.meta.restoredFrom === 1 && rAud.meta.version === 5 && rAud.meta.replaced === 4 && rAud.actor?.role === 'owner' && !JSON.stringify(rAud).includes('سؤال 1'), 'the restore is audited: who, versions and the reason, without the text');
  ok((await restore(owner, 4)).status === 200 && (await call('/landing-content')).data.content.cta === liveV4.content.cta, 'a second restore undoes the first (version 4 text is live again)');
  const nowLive = (await call('/admin/landing', {cookie: owner})).data;
  const toBuiltin = await builtin(owner, nowLive.published.version, 'go back to the built-in text for now');
  const liveBuiltin = await call('/landing-content');
  ok(toBuiltin.status === 200 && toBuiltin.data.published === null && toBuiltin.data.previous.version === nowLive.published.version && liveBuiltin.data.content === null && liveBuiltin.headers.get('cache-control') === 'public, max-age=30', 'back to the built-in text: visitors get {content: null} (cached for at most 30 seconds), and the live text is kept as previous');
  const bAud = (await events('landing_reverted_to_builtin'))[0];
  ok(bAud?.meta.reason === 'go back to the built-in text for now' && bAud.meta.replaced === nowLive.published.version && bAud.actor?.role === 'owner', 'the switch to the built-in text is audited with the reason');
  ok((await builtin(owner, nowLive.published.version)).status === 404, 'back to built-in with nothing published -> 404');
  const again = await restore(owner, toBuiltin.data.previous.version);
  ok(again.status === 200 && (await call('/landing-content')).data.content !== null && (await call('/admin/landing', {cookie: owner})).data.draft === null, 'restore after the built-in switch brings the text back (the draft was not touched)');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- docs and screen');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## Landing page text \(ADM-23\)/.test(doc), 'docs/ADMIN_OPERATIONS.md documents it');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const tabsSrc = await readFile(new URL('../client/src/adminTabs.js', import.meta.url), 'utf8'), shell = await import('../client/src/adminShell.js');
ok(/\{id: 'landing', label: [^}]*perm: 'content\.write'\}/.test(tabsSrc) && /landing: LandingIcon/.test(jsx) && /current === 'landing' \? <LandingScreen/.test(jsx), 'the console has a landing text section (content.write), listed in adminTabs.js with its icon in Admin.jsx');
ok(shell.NAV_GROUPS.find(g => g.id === 'admin').ids.includes('landing'), 'the landing section is in a navigation group (administration)');

if (failures) { console.error(`\n${failures} landing test(s) failed`); process.exit(1); }
console.log('\nLanding tests passed.');
