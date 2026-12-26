// Steps 1.2, 1.3 and 1.6 in a real browser: the owner changes a number in Prices & plans, the pricing page follows with no
// restart, an old version comes back, and the learner sees dollars and coach messages.
import {spawn, spawnSync} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {freePort} from '../helpers.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const exe = process.env.CHROME_PATH || '/usr/bin/google-chrome';
try { await access(exe); } catch { console.log('plans.e2e: no Chrome found (set CHROME_PATH), skipped.'); process.exit(0); }
const dir = await mkdtemp(join(tmpdir(), 'usam-plans-')), PW = 'correct-horse-battery-staple', port = await freePort(), origin = `http://127.0.0.1:${port}`;
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'pl' + Date.now(), AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: 'k'.repeat(48), PORT: String(port),
  PLAN_CATALOG: 'on', MULTI_CURRENCY: 'on', COACH_ALLOWANCE: 'on', COACH_TOPUP: 'on', FREE_TIER: 'on', ACCESS_ENFORCEMENT: 'enforced'};
ok(spawnSync(process.execPath, ['scripts/create-admin.mjs', '--email', 'o@example.com', '--name', 'Omar Owner', '--role', 'owner'], {env: {...env, ADMIN_PASSWORD: PW}}).status === 0, 'owner created');
const server = spawn(process.execPath, ['server/index.js'], {env, stdio: 'ignore'}); let browser;
try {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(origin + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  browser = await chromium.launch({executablePath: exe});
  const errors = [], open = async (width, locale, timezoneId) => { const c = await browser.newContext({viewport: {width, height: 900}, locale, timezoneId, reducedMotion: 'reduce'}); await c.addInitScript(() => { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); sessionStorage.setItem('usam.language.intro', 'seen'); }); const p = await c.newPage(); p.on('pageerror', e => errors.push(String(e))); return p; };
  const page = await open(1366, 'en-US', 'Africa/Cairo');
  await page.goto(origin + '/#admin'); await page.locator('form.ad-login input[type=email]').fill('o@example.com'); await page.locator('form.ad-login input[type=password]').fill(PW); await page.locator('form.ad-login button[type=submit]').click();
  await page.locator('.ad-tabs button', {hasText: 'rices'}).click(); await page.getByRole('heading', {name: 'What each plan includes'}).waitFor();
  // the step-up dialog: a reason, and the password the first time
  const confirm = async () => { const box = page.getByRole('dialog'); await box.waitFor(); const pw = box.locator('input[type=password]'); if (await pw.count()) await pw.fill(PW); const why = box.locator('textarea, input:not([type=password])').first(); if (await why.count()) await why.fill('Test of the plans screen'); await box.locator('button[type=submit], .ad-btn.primary').first().click(); await box.waitFor({state: 'detached'}); };
  await page.getByRole('button', {name: 'Use the 2026 prices'}).click(); await confirm(); await page.getByText('$5.99').first().waitFor();
  ok(true, 'the 2026 prices are added with one button');
  const cell = page.getByLabel('plus:  scenes from your own work a month'); await cell.fill('4'); await page.getByLabel('plus: Badge (English)').fill('For work');
  await page.getByRole('button', {name: 'Preview the page in Arabic and English'}).click();
  ok(await page.locator('.pl-preview [lang=ar] .pc-card').count() === 3 && await page.locator('.pl-preview').getByText('For work').isVisible() && await page.locator('.pl-preview').getByText(/Coming/).count() === 1, 'the preview shows both languages and the change before saving, and only the second language as "coming"');
  await page.screenshot({path: join(process.env.SHOTS || dir, 'admin-plans.png'), fullPage: true});
  await page.getByRole('button', {name: 'Save the plans'}).click(); await confirm(); await page.getByText('Version 1', {exact: true}).waitFor();
  const line = async () => (await (await fetch(origin + '/api/customer/catalog')).json()).plans.find(p => p.id === 'plus').features.find(f => f.key === 'situations.custom_monthly').value;
  ok(await line() === 4, 'the public catalog follows with no restart');
  await page.getByRole('button', {name: 'Go back to this one'}).last().click(); await confirm(); await page.getByText('Version 2', {exact: true}).waitFor();
  ok(await line() === 10, 'going back brings the old number back');

  for (const width of [360, 1280]) {
    const p = await open(width, 'ar-EG', 'Africa/Cairo'); await p.goto(origin + '/#pricing'); await p.locator('.pc-price b').nth(1).waitFor();
    ok(/299/.test(await p.locator('.pc-card').nth(1).innerText()) && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px, Egypt: EGP 299 and no sideways scroll`);
    await p.locator('.pc-board').screenshot({path: join(process.env.SHOTS || dir, `pricing-ar-${width}.png`)});
    await p.locator('.pc-country select').selectOption('IN'); await p.getByText('$5.99').first().waitFor();
    ok(true, `${width}px, another country: dollars`); await p.context().close();
  }
  const l = await open(390, 'en-US', 'Asia/Kolkata'); await l.goto(origin + '/#account');
  await l.evaluate(async pw => { await fetch('/api/customer/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Laila Learner', email: 'l@example.com', phone: '01000000000', password: pw})}); }, PW);
  await l.reload(); await l.locator('.pc-card').first().waitFor(); await l.locator('.pc-card .m-action').first().click();
  ok(await l.locator('.pc-confirm').getByText('5.99').isVisible(), 'the exact charge is shown again before the learner confirms');
  await l.locator('.pc-confirm .m-action').click(); await l.locator('.c-order').first().waitFor();
  const orders = await l.evaluate(() => fetch('/api/customer/orders').then(r => r.json())); ok(orders.orders[0].currency === 'USD' && orders.orders[0].amountMinor === 599, 'the order is USD 5.99');
  const a = await l.evaluate(() => fetch('/api/customer/coach/allowance').then(r => r.json())); ok(a.left === 60, 'a free learner has 60 coach messages');
  await l.screenshot({path: join(process.env.SHOTS || dir, 'account-en-390.png'), fullPage: true});
  ok(!errors.length, `no page errors (${errors.slice(0, 2).join(' | ')})`);
} catch (e) { ok(false, 'stopped: ' + String(e).slice(0, 400)); } finally { await browser?.close(); server.kill(); await rm(dir, {recursive: true, force: true}); }
if (failures) { console.error(failures, 'failure(s)'); process.exit(1); }
console.log('plans e2e: all passed');
