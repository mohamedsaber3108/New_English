// Graded reader in a real browser: open from the practice studio route, pick a level, open a text, tap a word with the
// keyboard, save it, close the card with Escape (focus returns to the word), answer the questions and finish.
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
if (!exe) { console.log('reader.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('reader.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-reader-'));
const RUN = 'rd' + Date.now();
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const ctx = await browser.newContext({viewport: {width: 1280, height: 800}});
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Reader Tester', level: 'A2', assessmentDone: true})); } catch {} });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(o + '/#reader');
  await page.getByRole('heading', {name: 'Read and listen at your level'}).waitFor({timeout: 15000});
  ok(await page.title() === 'Graded reader | USAM Language' || /Graded reader/.test(await page.title()), `the page title names the reader (${await page.title()})`);
  await page.getByRole('button', {name: 'A2', exact: true}).click();
  ok(await page.getByRole('button', {name: 'A2', exact: true}).getAttribute('aria-pressed') === 'true', 'the level buttons say which level is chosen');
  await page.getByRole('button', {name: /A new job/}).click();
  await page.getByRole('heading', {name: /A new job/}).waitFor({timeout: 5000});
  const word = page.getByRole('button', {name: 'nervous', exact: true});
  await word.focus(); await page.keyboard.press('Enter');
  const card = page.getByRole('dialog', {name: 'nervous'});
  await card.waitFor({timeout: 3000});
  ok(/a little afraid/.test(await card.innerText()) && /متوترة/.test(await card.innerText()), 'Enter on a word opens its meaning in English and Arabic');
  await card.getByRole('button', {name: 'Save for review'}).click();
  ok(await card.getByRole('button', {name: 'Saved for review'}).getAttribute('aria-pressed') === 'true', 'the word can be saved for review');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  ok(!(await card.count()) && await word.evaluate(el => el === document.activeElement), 'Escape closes the card and focus returns to the word');
  ok(await page.getByRole('button', {name: 'Listen to sentence 1'}).isVisible() && await page.getByRole('button', {name: /Listen to all|Stop/}).isVisible(), 'every sentence has its own listen button, plus "listen to all"');
  await page.getByRole('radio', {name: 'At a hotel'}).check();
  await page.getByRole('radio', {name: 'Confident'}).check();
  await page.getByRole('button', {name: 'Finish'}).click();
  const status = page.getByRole('status').filter({hasText: /of 2 right/});
  await status.waitFor({timeout: 3000});
  ok(/^2 of 2 right/.test(await status.innerText()) && /1 saved word will come back in Review/.test(await status.innerText()), 'finishing shows the score and the saved words');
  ok(!errors.length, `no page errors (${errors.join(' | ').slice(0, 200)})`);
} catch (e) { ok(false, 'unexpected error ' + (e?.message || e)); }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nReader E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nReader E2E passed.');
process.exit(0);
