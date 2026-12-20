// SHC-4 consent in a real browser: before any choice, nothing leaves the site's own origin (no third-party request, no
// usage event, no speech-service call); the banner lists the purposes; the privacy page shows the choices and the
// data-flow table; a choice made in the banner or on the privacy page is stored, survives a reload, and can be changed.
// Needs `npm run build:app` and Chrome/Edge (or CHROME_PATH); skips with a message when no browser is found.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';
import {POLICY_VERSION} from '../../client/src/consent.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('consent.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('consent.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const KEY = 'usam.language.consent';
const dir = await mkdtemp(join(tmpdir(), 'usam-consent-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'cs' + Date.now(), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});

  // A context that records every request and counts speech-service and beacon calls made by the page.
  const open = async (stored, lang = 'ar') => {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 800}});
    await ctx.addInitScript(([key, value, lang]) => {
      try { localStorage.setItem('usam.lang', lang); sessionStorage.setItem('usam.language.intro', 'seen'); if (value !== null && !localStorage.getItem('e2e.seeded')) { localStorage.setItem(key, value); localStorage.setItem('e2e.seeded', '1'); } } catch {}
      const calls = window.__outside = {speak: 0, recognition: 0, beacon: 0};
      try { if (window.speechSynthesis) { const s = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = u => { calls.speak++; return s(u); }; } } catch {}
      for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
        const R = window[name]; if (!R) continue;
        window[name] = class extends R { constructor(...a) { super(...a); calls.recognition++; } };
      }
      try { const b = navigator.sendBeacon?.bind(navigator); if (b) navigator.sendBeacon = (...a) => { calls.beacon++; return b(...a); }; } catch {}
    }, [KEY, stored, lang]);
    const seen = [];
    ctx.on('request', r => seen.push(r.url())); // on the context, so service-worker requests count too
    const page = await ctx.newPage();
    return {ctx, page, seen};
  };
  const outside = seen => seen.filter(u => !u.startsWith(o + '/') && !/^(data|blob|about):/.test(u));
  const events = seen => seen.filter(u => u.startsWith(o + '/api/events'));
  const counts = page => page.evaluate(() => window.__outside);
  const stored = page => page.evaluate(k => localStorage.getItem(k), KEY);
  const banner = page => page.getByRole('dialog', {name: 'إعدادات الخصوصية'});
  const settle = async page => { await page.waitForLoadState('networkidle').catch(() => {}); await sleep(300); };

  // ---- 1. no choice yet: walk the public pages ----
  const a = await open(null);
  for (const route of ['', '#pricing', '#resources', '#privacy']) {
    await a.page.goto(o + '/' + route);
    await settle(a.page);
    ok(await banner(a.page).isVisible(), `no choice yet, ${route || 'landing'}: the consent banner shows`);
  }
  // the workspace and the coach load too (no banner there: it belongs to the public pages), still with no choice made
  for (const route of ['#home', '#coach']) {
    await a.page.goto(o + '/' + route);
    await settle(a.page);
    ok(await a.page.evaluate(() => document.body.innerText.trim().length > 0), `no choice yet, ${route}: the screen loads`);
  }
  await a.page.goto(o + '/#privacy');
  await settle(a.page);
  ok(outside(a.seen).length === 0, `no choice yet: no request leaves the site's own origin (${a.seen.length} requests; outside: ${outside(a.seen).join(', ') || 'none'})`);
  ok(events(a.seen).length === 0, 'no choice yet: no usage event is sent (/api/events)');
  const c0 = await counts(a.page);
  ok(c0.speak === 0 && c0.recognition === 0 && c0.beacon === 0, `no choice yet: no speech-service call and no beacon (speak ${c0.speak}, recognition ${c0.recognition}, beacon ${c0.beacon})`);
  ok(await stored(a.page) === null, 'nothing is stored before a choice');

  // the banner lists the two purposes; the privacy page shows the choices and the provider table
  const bannerText = await banner(a.page).innerText();
  ok(/الضروري/.test(bannerText) && /القياس/.test(bannerText) && /دائمًا/.test(bannerText), 'the banner names both purposes and says necessary is always on');
  const providers = await a.page.locator('.x-dataflow tbody tr').evaluateAll(rows => rows.map(r => r.dataset.provider));
  ok(providers.join(',') === 'openai,paymob,resend,speech', `privacy page: the data-flow table lists each outside provider (${providers.join(', ')})`);
  ok(await a.page.locator('.x-dataflow thead th').count() === 6, 'privacy page: the table has its six columns (provider, when, sent, not sent, our logs, when off)');
  const choices = a.page.locator('.x-consent-choices');
  ok(/لم تختر بعد/.test(await choices.innerText()), 'privacy page: analytics shows "not chosen yet"');

  // ---- 2. choose "necessary only" in the banner ----
  await banner(a.page).getByRole('button', {name: 'الضروري فقط'}).click();
  await banner(a.page).waitFor({state: 'detached', timeout: 5000}).catch(() => {});
  ok(!(await banner(a.page).isVisible()), 'after "necessary only": the banner closes');
  const v1 = JSON.parse(await stored(a.page) || 'null');
  ok(v1 && v1.v === 1 && v1.necessary === true && v1.analytics === false && v1.at, `the choice is stored as {v: 1, necessary: true, analytics: false, at} (${JSON.stringify(v1)})`);
  ok(/غير مسموح/.test(await choices.innerText()) && await choices.getByRole('button', {name: 'الضروري فقط'}).getAttribute('aria-pressed') === 'true', 'the privacy page updates at once: analytics not allowed, that button pressed');

  // ---- 3. change it on the privacy page, then reload ----
  await choices.getByRole('button', {name: 'السماح بالقياس'}).click();
  ok(JSON.parse(await stored(a.page)).analytics === true && await choices.getByRole('button', {name: 'السماح بالقياس'}).getAttribute('aria-pressed') === 'true', 'on the privacy page the learner can change the choice (analytics now allowed)');
  await a.page.reload();
  await settle(a.page);
  ok(!(await banner(a.page).isVisible()) && await a.page.locator('.x-consent-choices').getByRole('button', {name: 'السماح بالقياس'}).getAttribute('aria-pressed') === 'true', 'after a reload the choice is kept and the banner stays closed');
  await a.page.locator('.x-consent-choices').getByRole('button', {name: 'الضروري فقط'}).click();
  ok(JSON.parse(await stored(a.page)).analytics === false, 'and it can be withdrawn again');
  ok(outside(a.seen).length === 0, `still nothing outside the site's origin after the choices (outside: ${outside(a.seen).join(', ') || 'none'})`);
  const c1 = await counts(a.page);
  ok(c1.speak === 0 && c1.recognition === 0, 'still no speech-service call: it only starts when a voice button is pressed');
  await a.ctx.close();

  // ---- 4. a choice made under another policy version (or none) asks again; the current version does not ----
  for (const old of ['necessary', 'analytics', JSON.stringify({necessary: true, analytics: false}), JSON.stringify({v: 1, policy: '2000-01-01', necessary: true, analytics: true})]) {
    const b = await open(old);
    await b.page.goto(o + '/#pricing');
    await settle(b.page);
    ok(await banner(b.page).isVisible(), `a stored value without the current policy (${old}) asks again: the banner shows`);
    await b.ctx.close();
  }
  const cur = await open(JSON.stringify({v: 1, policy: POLICY_VERSION, necessary: true, analytics: false}));
  await cur.page.goto(o + '/#pricing');
  await settle(cur.page);
  ok(!(await banner(cur.page).isVisible()), 'a choice under the current policy version counts: no banner');
  await cur.ctx.close();

  // ---- 4b. speech starts only from the learner's own click, never later on its own ----
  // A click gives the page "transient user activation" for about 5 seconds (Chrome). fromUserGesture() reads it, so a
  // speak call that runs after an await (a slow reply) or a scripted click outside that window does not start.
  const v = await open(JSON.stringify({v: 1, policy: POLICY_VERSION, necessary: true, analytics: false}));
  await v.page.goto(o + '/#landing');
  await settle(v.page);
  const playBtn = v.page.getByRole('button', {name: /اسمع مثالًا|بيشغّل الجملة/});
  await playBtn.waitFor({timeout: 10000});
  ok((await counts(v.page)).speak === 0, 'speech: nothing speaks when the page loads');
  await playBtn.click(); // a real click (Playwright input): the learner's own gesture
  const afterClick = (await counts(v.page)).speak;
  ok(afterClick === 1, `speech: the learner's click on the voice button starts it (${afterClick})`);
  // the same handler, run after an await long enough for the click's activation to expire (a slow reply)
  const late = await v.page.evaluate(() => new Promise(r => setTimeout(() => { const b = [...document.querySelectorAll('.m-demo button')].find(x => /اسمع مثالًا|بيشغّل الجملة/.test(x.textContent)); b?.click(); r({clicked: !!b, active: navigator.userActivation?.isActive}); }, 5600)));
  const afterLate = (await counts(v.page)).speak;
  ok(late.clicked && late.active === false && afterLate === 1, `speech: 5.6 s later, a scripted click (no user activation) does not start it (${afterLate}; activation ${late.active})`);
  await sleep(500);
  ok((await counts(v.page)).speak === 1, 'speech: and nothing starts later on its own');
  await v.ctx.close();

  // ---- 5. positive controls: the counters and the outside() filter really see a call when one is made ----
  const p = await open(null);
  await p.page.goto(o + '/#pricing');
  await settle(p.page);
  const before = await counts(p.page);
  const made = await p.page.evaluate(() => {
    const has = {speak: !!window.speechSynthesis, recognition: !!(window.webkitSpeechRecognition || window.SpeechRecognition), beacon: !!navigator.sendBeacon};
    try { speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch {}
    try { new (window.webkitSpeechRecognition || window.SpeechRecognition)(); } catch {}
    try { navigator.sendBeacon('/api/health', ''); } catch {}
    return has;
  });
  const after = await counts(p.page);
  ok(before.speak === 0 && after.speak === 1, `control: speechSynthesis.speak is counted (${before.speak} -> ${after.speak}; API present: ${made.speak})`);
  ok(before.recognition === 0 && after.recognition === 1, `control: new webkitSpeechRecognition() is counted (${before.recognition} -> ${after.recognition}; API present: ${made.recognition})`);
  ok(before.beacon === 0 && after.beacon === 1, `control: navigator.sendBeacon is counted (${before.beacon} -> ${after.beacon})`);
  const other = o.replace('127.0.0.1', 'localhost'); // same server, another origin
  // A fetch() to another origin never reaches the network: the CSP (connect-src 'self') stops it first, a second layer.
  // So the control is a top-level visit to the other origin, which the context listener must record.
  const blocked = await p.page.evaluate(u => fetch(u + '/api/health', {mode: 'no-cors'}).then(() => false, () => true), other);
  ok(blocked, 'a fetch() to another origin is refused by the page CSP (connect-src self)');
  const outBefore = outside(p.seen).length;
  await p.page.goto(other + '/api/health');
  const outAfter = outside(p.seen).length;
  ok(outBefore === 0 && outAfter === 1, `control: outside() counts ${outBefore} before and ${outAfter} after the visit to ${other}, so the visit (not the refused fetch) is what it recorded`);
  ok(outside(p.seen).some(u => u.startsWith(other + '/')), `control: a request to another origin is seen by the check (${outside(p.seen).join(', ') || 'none'})`);
  await p.ctx.close();

  // ---- English version (the default): the same banner and choices in English, nothing leaves the site before a choice ----
  const en = await open(null, 'en');
  await en.page.goto(o + '/#pricing');
  await settle(en.page);
  const enBanner = en.page.getByRole('dialog', {name: 'Privacy settings'});
  ok(await enBanner.isVisible(), 'English version: the consent banner shows, named in English');
  const enText = await enBanner.innerText();
  ok(!/[\u0600-\u06FF]/.test(enText) && /Necessary/i.test(enText) && /measurement|analytics/i.test(enText), 'English version: the banner names both purposes in English only');
  ok(outside(en.seen).length === 0 && events(en.seen).length === 0 && await stored(en.page) === null, 'English version: no request leaves the site, no usage event and nothing stored before a choice');
  await enBanner.getByRole('button', {name: /Necessary only/i}).click();
  ok(JSON.parse(await stored(en.page)).analytics === false && !(await enBanner.isVisible()), 'English version: "Necessary only" is saved as no measurement and closes the banner');
  await en.ctx.close();
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nConsent E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nConsent E2E passed.');
process.exit(0);
