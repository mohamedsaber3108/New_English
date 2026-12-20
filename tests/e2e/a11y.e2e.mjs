// Accessibility check with axe-core on the main pages (E-1b) and the signed-in admin console (ADM-5), in a real
// browser against the built app.
// Fails on any violation with impact "critical". "serious" and "moderate" are only counted and printed as a baseline
// (`a11y baseline: <page> critical=0 serious=N moderate=N minor=N`) so later work can show them going down.
// Each page is checked in its own language: the marketing pages and the admin sign-in are Arabic (rtl), the coach is English (ltr);
// no page exists in both languages today. Rule set: WCAG 2.0/2.1/2.2 A and AA tags of axe-core.
// Needs `npm run build:app`, Chrome/Edge (or CHROME_PATH) and the dev dependency axe-core; skips with a message without a browser.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex'); // generated per run, never a literal (secret scan)
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('a11y.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('a11y.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }
let axePath;
try { axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js'); } catch { console.error('a11y.e2e: axe-core is not installed — run `npm ci`.'); process.exit(1); }

// [route, name in the report, language the page must be in, what proves THIS route has rendered]
// Marketing pages set their own document title (the same strings after the U-1 change); workspace pages are recognised by
// a class that only they have; the admin page also needs its sign-in form (the admin code loads lazily).
const PAGES = [
  ['landing', 'landing', 'ar', {title: 'USAM Language | لغة تعيشها'}],
  ['pricing', 'pricing', 'ar', {title: 'الأسعار | USAM Language'}],
  ['method', 'method', 'ar', {title: 'طريقة التعلّم | USAM Language'}],
  ['groups', 'groups', 'ar', {title: 'المجموعات | USAM Language'}],
  ['contact', 'contact', 'ar', {title: 'تواصل معنا | USAM Language'}],
  ['account', 'account', 'ar', {title: 'حسابي | USAM Language'}],
  ['privacy', 'privacy', 'ar', {selector: '.x-dataflow table'}], // SHC-4: consent choices and the data-flow table
  ['home', 'home-dashboard', 'en', {selector: '.page.dashboard'}],
  ['coach', 'coach', 'en', {selector: '.coach-layout'}],
  ['admin', 'admin-signin', 'en', {title: 'Operations | USAM Language', selector: 'input[type=password]'}],
];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const dir = await mkdtemp(join(tmpdir(), 'usam-ax-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'ax' + Date.now(), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  // the owner for the console scan is created before the server opens the embedded database (one process at a time)
  const ownerEmail = `ax-owner-${Date.now()}@example.com`, PW = rnd();
  const made = await new Promise(r => { const p = spawn(process.execPath, ['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Axe Owner', '--role', 'owner'], {env: {...env, ADMIN_PASSWORD: PW}, stdio: 'ignore'}); p.on('exit', r); });
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  // bypassCSP: the app's CSP (script-src 'self') would block the injected axe script; the CSP itself is tested elsewhere.
  const ctx = await browser.newContext({viewport: {width: 1280, height: 800}, bypassCSP: true, reducedMotion: 'reduce'});
  // consent accepted, and the learner profile marked "placement done" so the onboarding overlay does not cover the workspace
  // screens (the coach and the dashboard are scanned themselves, not the overlay)
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.lang', 'ar'); localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Axe Tester', level: 'A2', assessmentDone: true})); sessionStorage.setItem('usam.language.intro', 'seen'); } catch {} }); // intro already seen: scan the landing page itself
  const page = await ctx.newPage();
  let total = {critical: 0, serious: 0, moderate: 0, minor: 0}, sawSendButton = false;
  // Runs axe on the current page, prints the baseline line, and fails on a critical violation.
  const scan = async name => {
    if (!await page.evaluate(() => typeof window.axe === 'object')) await page.addScriptTag({path: axePath});
    const found = await page.evaluate(tags => window.axe.run(document, {runOnly: {type: 'tag', values: tags}, resultTypes: ['violations']}).then(r => r.violations.map(v => ({id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, first: (v.nodes[0]?.target || []).join(' ').slice(0, 120)}))), TAGS);
    const count = impact => found.filter(v => v.impact === impact).length;
    const c = {critical: count('critical'), serious: count('serious'), moderate: count('moderate'), minor: count('minor')};
    for (const k of Object.keys(total)) total[k] += c[k];
    console.log(`a11y baseline: ${name} critical=${c.critical} serious=${c.serious} moderate=${c.moderate}${c.minor ? ' minor=' + c.minor : ''}`);
    for (const v of found.filter(x => x.impact === 'serious' || x.impact === 'critical')) console.log(`    ${v.impact}: ${v.id} (${v.nodes} element${v.nodes === 1 ? '' : 's'}) - ${v.help}; first: ${v.first}`);
    ok(c.critical === 0, `${name}: no critical accessibility violation${c.critical ? ' - ' + found.filter(v => v.impact === 'critical').map(v => v.id).join(', ') : ''}`);
  };
  for (const [route, name, lang, ready] of PAGES) {
    await page.goto(o + '/#' + route);
    // wait for THIS route to have rendered (no fixed sleep), then for fonts and one animation frame
    await page.waitForFunction(({title, selector}) => (!title || document.title === title) && (!selector || !!document.querySelector(selector)), ready, {timeout: 20000});
    await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
    ok(await page.evaluate(() => document.documentElement.lang) === lang, `${name}: page language is ${lang}`);
    if (route === 'coach') sawSendButton = await page.evaluate(() => !!document.querySelector('.send-button[aria-label="Send message"]') && !document.querySelector('.onboard-card'));
    await scan(name);
  }
  // ADM-5: the signed-in admin console (shell, grouped navigation, environment bar, overview states) is scanned too.
  const login = await fetch(o + '/api/admin/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({email: ownerEmail, password: PW})});
  const [cn, ...cv] = (login.headers.get('set-cookie') || '').split(';')[0].split('=');
  ok(made === 0 && login.ok && cn === 'usam_admin', 'an owner signs in for the console scan');
  await ctx.addCookies([{name: cn, value: cv.join('='), url: o + '/api/admin/'}]);
  await page.goto(o + '/#admin');
  await page.reload(); // the sign-in page is already open on #admin: reload so the console reads the new session
  await page.waitForFunction(() => !!document.querySelector('.ad-envbar') && !!document.querySelector('.ad-nav-group') && !document.querySelector('[data-state="loading"]'), null, {timeout: 20000});
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
  ok(await page.evaluate(() => document.documentElement.lang) === 'en', 'admin-console: page language is en (Stage 3 English admin)');
  await scan('admin-console');
  // ADM-18: the quick-search dialog open, with a query that lists results
  await page.locator('.ad-pal-open').click();
  await page.locator('.ad-pal-input').fill('سجل');
  await page.locator('.ad-pal-list [role=option]').first().waitFor({timeout: 5000});
  ok(await page.evaluate(() => document.getElementById('root').inert === true && document.activeElement?.classList.contains('ad-pal-input')), 'admin-palette: the page behind is inert and focus is in the search box');
  await scan('admin-palette');
  await page.keyboard.press('Escape');
  console.log(`a11y baseline: TOTAL critical=${total.critical} serious=${total.serious} moderate=${total.moderate} minor=${total.minor} on ${PAGES.length + 2} pages`);
  // the coach scan must have looked at the coach screen itself (with its send button), not at the onboarding overlay
  ok(PAGES.some(p => p[1] === 'coach') && sawSendButton, 'the coach screen was scanned with its send button present (no onboarding overlay on top)');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (browser) await browser.close();
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
if (failures) { console.error(`\nAccessibility e2e FAILED (${failures}).`); process.exit(1); }
console.log('\nAccessibility e2e passed.');
