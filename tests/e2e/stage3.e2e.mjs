// Stage 3 learner screens in a real browser (upgrade 26): Voice Studio "Listen & type" gives a score, a Situation
// takes a typed reply and answers, the Trophy room shows the level. Needs `npm run build:app` and Chrome/Edge
// (or CHROME_PATH); skips with a message when no browser is found.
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
if (!exe) { console.log('stage3.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(process.env.CI ? 1 : 0); }
try { await access('dist/index.html'); } catch { console.error('stage3.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-s3e2e-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 's3e' + Date.now(), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const ctx = await browser.newContext({viewport: {width: 1280, height: 900}, reducedMotion: 'reduce'});
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Stage Tester', level: 'A2', assessmentDone: true})); } catch {} });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e)));

  // Voice Studio: Listen & type
  await page.goto(o + '/#voice');
  await page.getByRole('heading', {name: /Hear it/}).waitFor({timeout: 15000});
  await page.getByRole('tab', {name: /Listen & type/}).click();
  const box = page.getByRole('textbox', {name: 'What you heard'});
  await box.waitFor({timeout: 5000});
  await box.fill('Could I have a glass of water, please?');
  await box.press('Enter');
  await page.getByText(/Accuracy/).first().waitFor({timeout: 10000});
  ok(await page.getByText(/Accuracy/).first().isVisible(), 'Voice Studio: a typed answer in "Listen & type" is scored');
  ok(!(await page.locator('.arhelp').count()), 'Arabic help is off by default');
  await page.getByRole('button', {name: /مساعدة بالعربية/}).click();
  const help = page.locator('p.arhelp[lang="ar"][dir="rtl"]');
  ok(await help.isVisible() && /اختر جملة/.test(await help.innerText()) && await page.getByRole('button', {name: /مساعدة بالعربية/}).getAttribute('aria-pressed') === 'true', 'Arabic help turns on and shows right-to-left Arabic for this screen');
  await page.getByRole('button', {name: 'For you', exact: true}).click();
  ok(await page.getByRole('group', {name: 'Sentence categories'}).isVisible() && await page.getByRole('button', {name: 'For you', exact: true}).getAttribute('aria-pressed') === 'true', 'Voice Studio: the "For you" tab opens');

  // Situations: open a scene and send a typed reply
  await page.goto(o + '/#situations');
  await page.getByRole('heading', {name: /Live the moment/}).waitFor({timeout: 15000});
  await page.reload();
  await page.getByRole('heading', {name: /Live the moment/}).waitFor({timeout: 15000});
  ok(/اختر موقفًا/.test(await page.locator('p.arhelp').innerText()) && await page.evaluate(() => localStorage.getItem('usam.arhelp')) === '1', 'the Arabic help setting is remembered after a reload, on another screen');
  await page.locator('.situation-card').first().click();
  const reply = page.getByRole('textbox', {name: 'Your reply'});
  await reply.waitFor({timeout: 10000});
  await page.waitForFunction(() => !document.querySelector('[aria-label="Your reply"]')?.disabled, null, {timeout: 10000});
  const sceneText = () => page.evaluate(() => document.querySelector('main')?.innerText || '');
  const before = (await sceneText()).length;
  await reply.fill('Hello, yes please.');
  await reply.press('Enter');
  await page.getByText('Hello, yes please.').first().waitFor({timeout: 10000});
  await page.waitForFunction(() => !document.querySelector('[aria-label="Your reply"]')?.disabled, null, {timeout: 10000});
  const after = await sceneText();
  ok(after.includes('Hello, yes please.') && after.length > before + 'Hello, yes please.'.length, 'Situations: the typed reply appears and the partner answers after it');

  // Reader: the help line for the third screen, then switch it off
  await page.goto(o + '/#reader');
  await page.getByRole('heading', {name: 'Read and listen at your level'}).waitFor({timeout: 15000});
  ok(/الكلمة المسطّرة/.test(await page.locator('p.arhelp').innerText()), 'the reader shows its Arabic help too');
  await page.getByRole('button', {name: /مساعدة بالعربية/}).click();
  ok(!(await page.locator('p.arhelp').count()) && await page.getByRole('button', {name: /مساعدة بالعربية/}).getAttribute('aria-pressed') === 'false', 'Arabic help switches off again');

  // Trophy room
  await page.goto(o + '/#achievements');
  await page.getByRole('heading', {name: /Level \d+/}).waitFor({timeout: 15000});
  ok(await page.getByRole('heading', {name: 'Achievements'}).isVisible(), 'Trophy room: level and achievements show');
  ok(!errors.length, `no page errors (${errors.join(' | ').slice(0, 200)})`);
} catch (e) { ok(false, 'unexpected error ' + (e?.message || e)); }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nStage 3 E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nStage 3 E2E passed.');
process.exit(0);
