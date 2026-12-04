// SHC-4: the consent purpose list, the stored choice (old values still read), hasConsent, and the provider list kept in
// step with docs/PRIVACY_RETENTION.md and wired into the banner and the privacy page.
import {readFile, readdir} from 'node:fs/promises';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

// a tiny in-memory localStorage and event target, so the module runs as it does in the browser
const mem = new Map(), events = [];
globalThis.localStorage = {getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k)};
globalThis.dispatchEvent = e => { events.push(e.type); return true; };

const c = await import('../client/src/consent.js');

ok(c.PURPOSES.map(p => p.id).join(',') === 'necessary,analytics', 'two purposes: necessary, analytics');
ok(c.PURPOSES.find(p => p.id === 'necessary').required === true && c.PURPOSES.find(p => p.id === 'analytics').required === false, 'necessary is required, analytics is optional');
ok(c.PURPOSES.every(p => p.title && p.text), 'every purpose has a title and text');

// reading the stored value, old and new forms
ok(c.parseConsent(null) === null, 'no stored value: not chosen yet');
ok(c.parseConsent('') === null && c.parseConsent('yes') === null && c.parseConsent('{"analytics":"true"}') === null && c.parseConsent('[1]') === null, 'broken or unknown values: not chosen yet (the banner shows again)');
ok(c.parseConsent('necessary')?.analytics === false, "old string 'necessary' reads as analytics off");
ok(c.parseConsent('analytics')?.analytics === true, "old string 'analytics' reads as analytics on");
ok(c.parseConsent(JSON.stringify({necessary: true, analytics: false}))?.analytics === false, 'old {necessary, analytics} object still reads');
ok(c.parseConsent(JSON.stringify({v: 1, necessary: true, analytics: true, at: 'x'}))?.analytics === true, 'new {v: 1, ...} value reads');

// hasConsent: no choice means no
mem.clear();
ok(c.readConsent() === null && c.hasConsent('analytics') === false, 'nothing stored: hasConsent(analytics) is false');
ok(c.hasConsent('necessary') === true, 'necessary is always allowed');
ok(c.hasConsent('ads') === false, 'an unknown purpose is never allowed');

// saving
const saved = c.saveConsent(false);
const raw = JSON.parse(mem.get(c.CONSENT_KEY));
ok(raw.v === 1 && raw.necessary === true && raw.analytics === false && !Number.isNaN(Date.parse(raw.at)), 'saveConsent(false) stores {v: 1, necessary: true, analytics: false, at}');
ok(saved.analytics === false && c.hasConsent('analytics') === false, 'after "necessary only": analytics stays off');
ok(events.at(-1) === c.CONSENT_EVENT, 'saving tells the page (consent event) so the banner and the privacy page update');
c.saveConsent(true);
ok(c.hasConsent('analytics') === true, 'after "allow": analytics is on');
c.saveConsent('yes');
ok(c.hasConsent('analytics') === false, 'only a real true turns analytics on');

// providers: complete rows, and the same providers as the operator doc
const FIELDS = ['id', 'name', 'when', 'sent', 'notSent', 'logs', 'off'];
ok(c.PROVIDERS.length >= 4 && c.PROVIDERS.every(p => FIELDS.every(f => typeof p[f] === 'string' && p[f].trim())), 'every provider says when, what is sent, what is not, our logs, and when it is off');
ok(new Set(c.PROVIDERS.map(p => p.id)).size === c.PROVIDERS.length, 'provider ids are unique');
const doc = await readFile(new URL('../docs/PRIVACY_RETENTION.md', import.meta.url), 'utf8');
const section = doc.slice(doc.indexOf('## Providers'));
const rows = section.split('\n').filter(l => /^\| (?!Provider|---)/.test(l)).map(l => l.split('|')[1].trim());
const DOC_NAME = {openai: /^OpenAI/, paymob: /^Paymob/, resend: /^Resend/, speech: /speech service/};
ok(rows.length === c.PROVIDERS.length, `docs/PRIVACY_RETENTION.md lists as many providers as consent.js (${rows.length} vs ${c.PROVIDERS.length})`);
ok(c.PROVIDERS.every(p => DOC_NAME[p.id] && rows.some(r => DOC_NAME[p.id].test(r))), 'each provider in consent.js has its row in the doc');
ok(/## Consent purposes/.test(doc) && /hasConsent\('analytics'\)/.test(doc), 'the doc describes the purposes and the hasConsent rule');

// content, not only names: the doc's "Our logs" and "Off when" cells equal this English text. It lives here, not in
// consent.js, because consent.js ships to every visitor and must not carry table, column or setting names.
const DOC_CELLS = {
  openai: {logs: 'counts only (requests, tokens, cost) in the metrics and `ai_usage`; no message text', off: 'without `OPENAI_API_KEY`, or when an administrator turns live AI off (ADM-13 switch)'},
  paymob: {logs: "the provider reply as received (`payment_events.raw_body`, it includes the billing data); replies linked to the learner's orders are deleted with the account (a reply that matched no order stays); payment log lines carry event and order ids, not the reply", off: 'until all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set'},
  resend: {logs: 'no message text and no address in the logs', off: 'without `RESEND_API_KEY` and `EMAIL_FROM`'},
  speech: {logs: 'nothing (this server never receives audio)', off: 'until the learner presses a voice button'},
};
ok(c.PROVIDERS.every(p => !('doc' in p)) && Object.keys(DOC_CELLS).join() === c.PROVIDERS.map(p => p.id).join(), 'the English doc cells are kept in this test, one per provider, and not in consent.js');
const cells = Object.fromEntries(section.split('\n').filter(l => /^\| (?!Provider|---)/.test(l)).map(l => { const c = l.split('|').slice(1, -1).map(s => s.trim()); return [c[0], c]; }));
const header = section.split('\n').find(l => /^\| Provider/.test(l)).split('|').slice(1, -1).map(s => s.trim());
ok(header.join(',') === 'Provider,When,What is sent,Not sent,Our logs,Off when', `the doc table has the "Our logs" and "Off when" columns (${header.join(', ')})`);
for (const p of c.PROVIDERS) {
  const row = Object.entries(cells).find(([name]) => DOC_NAME[p.id].test(name))?.[1] || [];
  ok(row[4] === DOC_CELLS[p.id].logs && row[5] === DOC_CELLS[p.id].off, `${p.id}: the doc's "Our logs" and "Off when" cells match`);
}
// the Arabic cells carry the same key facts
const FACTS = {
  openai: {logs: [/أعدادًا فقط/, /وحدات النص/, /بدون نص/], off: [/مفتاح/, /مشرف/]},
  paymob: {logs: [/رد البوابة كما وصل/, /اسمك وبريدك وهاتفك/, /المرتبطة بطلباتك تُحذف مع حسابك/, /أرقام العملية والطلب فقط/], off: [/مفاتيح البوابة/, /رابط آمن/]},
  resend: {logs: [/لا تحفظ نص الرسالة/], off: [/مفتاح/, /المرسل/]},
  speech: {logs: [/لا شيء/], off: [/زر الصوت/]},
};
ok(c.PROVIDERS.every(p => FACTS[p.id] && FACTS[p.id].logs.every(r => r.test(p.logs)) && FACTS[p.id].off.every(r => r.test(p.off))), 'the Arabic "our logs" and "when off" text states the same facts as the doc');
// the code counts tokens, not words: the Arabic must not say "words"
ok(!/كلمات|الكلمات/.test(c.PROVIDERS.find(p => p.id === 'openai').logs) && /tokensIn, tokensOut/.test(await readFile(new URL('../server/ai.js', import.meta.url), 'utf8')), 'OpenAI: the Arabic says text units (tokens), not words, as server/ai.js counts');
ok(!/متوقف اليوم/.test(c.PROVIDERS.find(p => p.id === 'paymob').when), 'Paymob is described as "when turned on", not "off today"');

// and the code still does what the claims say
const src = async f => readFile(new URL('../' + f, import.meta.url), 'utf8');
const ai = await src('server/ai.js'), ops = await src('server/operations.js'), mig = await src('server/db/migrations/003_money_hardening.sql'), adminJs = await src('server/admin.js'), indexJs = await src('server/index.js'), cust = await src('server/customer.js');
const logCalls = t => [...t.matchAll(/\blog\(\s*'(?:info|warn|error)'[^;]*/g)].map(m => m[0]);
ok(logCalls(ai).every(l => !/messages|text|content|body/.test(l)) && /usageSink\(\{userId, route: feature, tokensIn, tokensOut, costMicro\}\)/.test(ai), 'OpenAI: server/ai.js logs no message text and records only counts (tokens, cost)');
ok(/aiSwitch\.set\(/.test(adminJs) && /aiSwitch\.isOff\(\)/.test(indexJs) && /setLiveOffCheck/.test(ai), 'OpenAI: an administrator can turn live AI off (the ADM-13 switch is checked on the AI routes)');
ok(/raw_body\s+text NOT NULL/.test(mig) && /includes the customer's billing data/.test(mig), 'Paymob: payment_events keeps the provider reply as received (raw_body, with billing data)');
ok(/if \(!process\.env\.RESEND_API_KEY \|\| !process\.env\.EMAIL_FROM\) return \{sent: false\}/.test(ops) && logCalls(ops).every(l => !/email|to\b|body|subject/.test(l)), 'Resend: off without RESEND_API_KEY and EMAIL_FROM, and operations.js logs no address or message');
// Resend: the one function that really sends, and what it does on failure
const serverFiles = (await readdir(new URL('../server/', import.meta.url), {recursive: true})).filter(f => /\.js$/.test(f));
const senders = []; for (const f of serverFiles) if ((await src('server/' + f.split('\\').join('/'))).includes('api.resend.com')) senders.push(f);
const sendFn = ops.slice(ops.indexOf('async function sendEmail'), ops.indexOf('export function operationsRouter'));
ok(senders.join() === 'operations.js' && /fetch\('https:\/\/api\.resend\.com\/emails'/.test(sendFn) && !/\blog\(|console\./.test(sendFn) && /throw Error\('email_provider'\)/.test(sendFn), `Resend: only operations.js sendEmail() calls the API; it logs nothing and fails with a fixed code, no address or text (${senders.join(', ')})`);
const sendCalls = [...ops.matchAll(/await sendEmail\(/g)].length, sendCatches = [...ops.matchAll(/await sendEmail\([^]*?catch\s*(\([^)]*\))?\s*\{([^}]*)\}/g)].map(m => m[2]);
ok(sendCalls >= 2 && sendCatches.length === sendCalls && sendCatches.every(b => !/\blog\(|console\./.test(b)), `Resend: every caller catches a send failure without logging it (${sendCalls} callers)`);
// Paymob: log lines carry ids only, and the deletion path removes the replies linked to the learner's orders
const payLogs = logCalls(cust).filter(l => /payment|webhook|paymob/i.test(l));
ok(payLogs.length >= 1 && payLogs.every(l => { const fields = (/\{([^}]*)\}/.exec(l)?.[1] || '').split(',').map(s => s.split(':')[0].trim()).filter(Boolean); return fields.every(f => ['eventId', 'order', 'appliedTo', 'constraint', 'requestId'].includes(f)); }), `Paymob: payment log lines carry only event and order ids (${payLogs.length} lines)`);
ok(!logCalls(cust).some(l => /rawBody|raw_body|req\.body|billing/.test(l)), 'Paymob: no log line in customer.js carries the provider reply or billing data');
const repoJs = await src('server/db/repo.js');
ok(/removeForUser\(q, userId\) \{ await q\.query\('DELETE FROM payment_events WHERE order_ref IN \(SELECT reference FROM orders WHERE user_id = \$1\)/.test(repoJs) && /await repo\.paymentEvents\.removeForUser\(q, req\.customer\.id\)/.test(cust), 'Paymob: account deletion removes the replies whose order belongs to the learner (unmatched replies stay, as the doc says)');

// one number for "180 days": consent.js, the server default and the privacy page agree
const serverDefault = Number(/ANALYTICS_RETENTION_DAYS \|\| (\d+)/.exec(cust)?.[1]);
const page = await src('client/src/Customer.jsx');
const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
ok(c.ANALYTICS_RETENTION_DAYS === serverDefault, `consent.js ANALYTICS_RETENTION_DAYS (${c.ANALYTICS_RETENTION_DAYS}) equals the server default (${serverDefault})`);
ok(c.PURPOSES.find(p => p.id === 'analytics').text.includes(toAr(serverDefault) + ' يومًا') && page.includes('سجل استخدام الصفحات: ' + toAr(serverDefault) + ' يومًا'), 'the banner text and the privacy page state the same number of days');
ok(doc.includes('deleted after 180 days') && /client\/src\/consent\.js/.test(doc.slice(doc.indexOf('deleted after 180 days'), doc.indexOf('deleted after 180 days') + 200)), 'the doc sentence about 180 days names consent.js');
ok(/لا يشمل المدرب والدفع والبريد/.test(c.FEATURES_NOTE) && /Default taken, owner may change/.test(doc), 'the analytics choice is said not to cover the coach, checkout and email (default taken, owner may change)');

// wiring: the banner and the privacy page read the lists, and nothing else writes the key by hand
const extras = await readFile(new URL('../client/src/PortalExtras.jsx', import.meta.url), 'utf8');
const marketing = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8');
ok(/PURPOSES\.map/.test(extras) && /PROVIDERS\.map/.test(extras), 'the banner and the privacy page render the two lists');
ok(/addEventListener\('storage'/.test(extras) && /e\.key===CONSENT_KEY/.test(extras), 'a choice made in another tab is picked up (storage event)');
const bannerSrc = extras.slice(extras.indexOf('export function ConsentBanner'), extras.indexOf('export function ConsentChoices'));
const bannerButtons = [...bannerSrc.matchAll(/<button([^]*?)>(?:الضروري فقط|السماح بالقياس)<\/button>/g)].map(m => m[1].replace(/\s*onClick=\{\(\)=>saveConsent\((true|false)\)\}/, '').trim());
ok(bannerButtons.length === 2 && bannerButtons[0] === bannerButtons[1], `the two banner buttons have equal weight (same attributes: ${bannerButtons.join(' | ')})`);
ok(!/localStorage\.setItem\('usam\.language\.consent'/.test(extras), 'the banner saves through saveConsent, not a raw localStorage write');
ok(/<ConsentChoices\/>/.test(marketing) && /<DataFlowNotice\/>/.test(marketing) && /<ConsentBanner\/>/.test(marketing), 'the privacy page shows the choices and the data-flow table; the banner stays mounted');

// internal names never reach the browser: not in the client sources, and not in the built bundle (dist/, from the last
// build; npm test builds it when missing, the e2e jobs build it fresh)
const INTERNAL = ['payment_events', 'raw_body', 'ai_usage', 'PAYMOB_', 'RESEND_API_KEY', 'EMAIL_FROM', 'OPENAI_API_KEY'];
const clientFiles = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|css)$/.test(f));
const inClient = []; for (const f of clientFiles) { const t = await readFile(new URL('../client/src/' + f.split('\\').join('/'), import.meta.url), 'utf8'); for (const n of INTERNAL) if (t.includes(n)) inClient.push(`${f}: ${n}`); }
ok(inClient.length === 0, `no client source holds an internal table, column or setting name (${inClient.join(', ') || 'none'})`);
const distAssets = await readdir(new URL('../dist/assets/', import.meta.url)).catch(() => null);
if (!distAssets) ok(false, 'dist/assets exists to check the built bundle (run npm run build:app)');
else {
  const inDist = []; for (const f of distAssets.filter(x => /\.(js|css|html)$/.test(x))) { const t = await readFile(new URL('../dist/assets/' + f, import.meta.url), 'utf8'); for (const n of INTERNAL) if (t.includes(n)) inDist.push(`${f}: ${n}`); }
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  ok(inDist.length === 0 && !INTERNAL.some(n => html.includes(n)), `the built bundle holds none of ${INTERNAL.join(', ')} (${inDist.join(', ') || 'none found'})`);
}

if (failures) { console.error(`\nconsent tests FAILED (${failures}).`); process.exit(1); }
console.log('\nconsent tests passed.');
