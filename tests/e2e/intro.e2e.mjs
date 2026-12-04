// FE-10 landing intro in a real browser: shows once per visit, Skip ends it and focus goes to the page h1, Esc ends it,
// the page is rendered underneath while it plays, and reduced motion shows no intro at all.
// Needs `npm run build:app` and Chrome/Edge (or CHROME_PATH); skips with a message when no browser is found.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('intro.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('intro.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-intro-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'in' + Date.now(), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const newPage = async (opts = {}) => {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 800}, ...opts});
    await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); } catch {} });
    return ctx.newPage();
  };
  const intro = page => page.locator('.m-intro');

  // ---- first visit: intro over a page that is already rendered ----
  const page = await newPage();
  await page.goto(o + '/');
  await intro(page).waitFor({state: 'visible', timeout: 10000});
  ok(true, 'first visit: the intro is shown on the landing page');
  ok(await page.locator('main h1').count() === 1, 'the landing page is rendered underneath while the intro plays');
  ok(await page.locator('.m-intro-stage[aria-hidden="true"] [lang="ar"][dir="rtl"]').count() === 1 && await page.locator('.m-intro-stage [lang="en"]').count() === 1, 'Arabic bubble is lang=ar dir=rtl, English bubble lang=en, both decorative');
  const skip = page.getByRole('button', {name: 'تخطي المقدمة'});
  ok(await skip.isVisible(), 'a visible Skip button is offered');
  await page.waitForFunction(() => document.activeElement?.classList.contains('m-intro-skip'), null, {timeout: 3000}).catch(() => {});
  ok(await page.evaluate(() => document.activeElement?.classList.contains('m-intro-skip')), 'Skip has focus when the intro starts');
  ok(await page.evaluate(() => { const f = [...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled && e.offsetParent !== null); return f[0]?.classList.contains('m-intro-skip'); }), 'Skip is first in the tab order');
  await skip.click();
  await intro(page).waitFor({state: 'detached', timeout: 3000});
  ok(true, 'Skip ends the intro at once');
  await page.waitForFunction(() => document.activeElement?.matches('main h1'), null, {timeout: 3000}).catch(() => {});
  ok(await page.evaluate(() => document.activeElement?.matches('main h1')), 'after Skip, focus is on the page h1');
  await page.reload();
  await sleep(800);
  ok(await intro(page).count() === 0, 'same visit (reload): the intro does not show again');

  // ---- Esc, and the automatic end after about 5 s ----
  const p2 = await newPage();
  await p2.goto(o + '/');
  await intro(p2).waitFor({state: 'visible', timeout: 10000});
  await p2.keyboard.press('Escape');
  await intro(p2).waitFor({state: 'detached', timeout: 3000});
  ok(true, 'Esc ends the intro');
  const p3 = await newPage();
  const t0 = Date.now();
  await p3.goto(o + '/');
  await intro(p3).waitFor({state: 'visible', timeout: 10000});
  await intro(p3).waitFor({state: 'detached', timeout: 9000});
  const took = Date.now() - t0;
  ok(took >= 4500 && took < 9000, `without input the intro ends by itself after about 5 s (${took} ms)`);
  // UX review: when the timer ends and focus is no longer on Skip, focus stays where the visitor put it.
  const p3b = await newPage();
  await p3b.goto(o + '/');
  await intro(p3b).waitFor({state: 'visible', timeout: 10000});
  await p3b.evaluate(() => { const a = document.querySelector('main a[href]'); a?.focus(); window.__keep = a; });
  await intro(p3b).waitFor({state: 'detached', timeout: 9000});
  await sleep(300);
  ok(await p3b.evaluate(() => !!window.__keep && document.activeElement === window.__keep), 'timer end does not pull focus away when it is not on Skip');

  // ---- reduced motion: never ----
  const p4 = await newPage({reducedMotion: 'reduce'});
  await p4.goto(o + '/');
  await p4.locator('main h1').waitFor({timeout: 10000});
  await sleep(800);
  ok(await intro(p4).count() === 0, 'reduced motion: no intro at all');

  // ---- other pages: never ----
  const p5 = await newPage();
  await p5.goto(o + '/#pricing');
  await p5.locator('main h1').waitFor({timeout: 10000});
  await sleep(500);
  ok(await intro(p5).count() === 0, 'a first visit that starts on another page (pricing) shows no intro');
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nIntro E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nIntro E2E passed.');
process.exit(0);
