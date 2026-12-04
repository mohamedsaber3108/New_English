// SHC-4: the consent purpose list, the stored choice (old values still read), hasConsent, and the provider list kept in
// step with docs/PRIVACY_RETENTION.md and wired into the banner and the privacy page.
import {readFile} from 'node:fs/promises';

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

// wiring: the banner and the privacy page read the lists, and nothing else writes the key by hand
const extras = await readFile(new URL('../client/src/PortalExtras.jsx', import.meta.url), 'utf8');
const marketing = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8');
ok(/PURPOSES\.map/.test(extras) && /PROVIDERS\.map/.test(extras), 'the banner and the privacy page render the two lists');
ok(!/localStorage\.setItem\('usam\.language\.consent'/.test(extras), 'the banner saves through saveConsent, not a raw localStorage write');
ok(/<ConsentChoices\/>/.test(marketing) && /<DataFlowNotice\/>/.test(marketing) && /<ConsentBanner\/>/.test(marketing), 'the privacy page shows the choices and the data-flow table; the banner stays mounted');

if (failures) { console.error(`\nconsent tests FAILED (${failures}).`); process.exit(1); }
console.log('\nconsent tests passed.');
