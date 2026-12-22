// English marketing, account and trust pages in a real browser: a new visitor gets English left-to-right, the pages have no
// Arabic outside the marked Arabic blocks, the EN | ع switch moves the whole page (lang, dir, text) and keeps the choice, and
// the sign-up form works in English.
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
const RUN = Date.now().toString(36);
const rnd = () => randomBytes(32).toString('hex');
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('english-pages.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('english-pages.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-english-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'en' + Date.now(), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const ctx = await browser.newContext({viewport: {width: 1280, height: 800}});
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); sessionStorage.setItem('usam.language.intro', 'seen'); } catch {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/40[1-4]|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const AR = /[\u0600-\u06FF]/;
  // visible text with the marked Arabic blocks and the switch removed
  const englishText = () => page.evaluate(() => {
    const root = document.querySelector('.marketing') || document.body; const clone = root.cloneNode(true);
    clone.querySelectorAll('[lang="ar"], .lang-switch, script, style').forEach(e => e.remove());
    return clone.innerText || '';
  });

  // ---- 1. every public page: English, left-to-right, a heading, no Arabic outside the marked blocks ----
  for (const route of ['landing', 'languages', 'method', 'pricing', 'groups', 'contact', 'faq', 'about', 'account', 'support', 'privacy', 'terms', 'resources', 'placement']) {
    await page.goto(o + '/#' + route);
    await page.locator('h1').first().waitFor({timeout: 15000});
    const s = await page.evaluate(() => ({lang: document.documentElement.lang, dir: document.documentElement.dir, h1: document.querySelector('h1')?.innerText || ''}));
    const text = await englishText();
    ok(s.lang === 'en' && s.dir === 'ltr' && s.h1.length > 0 && !AR.test(text), `/#${route}: English, left-to-right, a heading, no unmarked Arabic${AR.test(text) ? ' (' + (text.match(/.{0,30}[\u0600-\u06FF]+.{0,30}/)?.[0] || '').replace(/\s+/g, ' ') + ')' : ''}`);
  }
  await page.goto(o + '/#privacy');
  await page.locator('.legal-note').waitFor({timeout: 10000});
  ok(await page.locator('.legal-note').getAttribute('lang') === 'en' && await page.locator('[lang="ar"][dir="rtl"]').count() > 0, 'the privacy page says in English that the legal text is Arabic, and marks the Arabic text lang=ar dir=rtl');

  // ---- 2. the switch moves the whole page and the choice stays ----
  await page.goto(o + '/#pricing');
  await page.locator('h1').first().waitFor({timeout: 15000});
  const enHeading = await page.locator('h1').first().innerText();
  await page.getByRole('button', {name: 'العربية'}).click();
  await page.waitForFunction(() => document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl', null, {timeout: 10000});
  const arHeading = await page.locator('h1').first().innerText();
  ok(AR.test(arHeading) && !AR.test(enHeading) && arHeading !== enHeading, `the ع button turns the page Arabic right-to-left (${enHeading} -> ${arHeading})`);
  ok(await page.getByRole('button', {name: 'العربية'}).getAttribute('aria-pressed') === 'true' && await page.getByRole('button', {name: 'English'}).getAttribute('aria-pressed') === 'false', 'the switch says which language is on');
  await page.goto(o + '/#faq');
  await page.reload();
  await page.locator('h1').first().waitFor({timeout: 15000});
  ok(await page.evaluate(() => document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl'), 'the Arabic choice is kept for the next page and after a reload');
  await page.getByRole('button', {name: 'English'}).click();
  await page.waitForFunction(() => document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr', null, {timeout: 10000});
  ok(true, 'the EN button brings the English page back');

  // ---- 3. the account page in English: a refused sign-in shows its reason in English, then sign-up and the signed-in page ----
  await page.goto(o + '/#account');
  const form = page.locator('.c-auth form');
  await form.locator('input[type=email]').fill(`nobody-${RUN}@example.com`);
  await form.locator('input[type=password]').fill('a-wrong-password-1');
  await form.locator('button[type=submit]').click();
  const err = page.locator('.c-auth .c-message').first();
  await err.waitFor({timeout: 10000});
  const errText = await err.innerText();
  ok(/not correct/i.test(errText) && !AR.test(errText), `a refused sign-in shows its reason in English (${errText.slice(0, 80)})`);
  await page.getByRole('button', {name: 'New account'}).click();
  await form.locator('input[autocomplete=name]').fill('Eve English');
  await form.locator('input[type=tel]').fill('01000000001');
  await form.locator('input[type=email]').fill(`eve-${RUN}@example.com`);
  await form.locator('input[type=password]').fill('correct-horse-battery-1');
  await form.locator('button[type=submit]').click();
  // 2026-12: sign-up opens the learning space; the account page still greets the learner when opened again
  await page.waitForFunction(() => location.hash.startsWith('#home'), null, {timeout: 15000});
  await page.goto(page.url().replace(/#.*$/, '#account'));
  await page.locator('.c-welcome').waitFor({timeout: 15000});
  const welcome = await englishText();
  ok(!AR.test(welcome) && /Eve/.test(welcome), `after sign-up the account page is English and greets the learner by name (${AR.test(welcome) ? (welcome.match(/.{0,30}[\u0600-\u06FF]+.{0,30}/)?.[0] || '') : welcome.slice(0, 80)})`.replace(/\s+/g, ' '));
  ok(errors.length === 0, `no page error or console error (${errors.slice(0, 2).join(' | ')})`);
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nEnglish pages E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nEnglish pages E2E passed.');
process.exit(0);
