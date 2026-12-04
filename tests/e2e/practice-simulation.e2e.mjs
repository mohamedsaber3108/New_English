// FEA-12 (row 53b): Simulation inside Practice. With SCENARIO_ENGINE=true the Practice page lists the six scenes; a
// scene opens the simulation, and the guided partner answers with the scene's own next line. With the flag off the
// list is not shown. Needs `npm run build:app` and Chrome/Edge (or CHROME_PATH); skips with a message when no browser.
import {spawn} from 'node:child_process';
import {mkdtemp, mkdir, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';
import {SCENARIOS} from '../../server/scenarios/data.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('practice-simulation.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('practice-simulation.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-prsim-'));
const RUN = 'ps' + Date.now();
const baseEnv = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', OPENAI_API_KEY: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let browser;
const servers = [];
const start = async env => {
  const port = await freePort();
  const own = join(dir, 'srv' + servers.length); // each server its own embedded database
  await mkdir(own, {recursive: true});
  const server = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, CUSTOMER_DB_FILE: join(own, 'db.json'), LEADS_FILE: join(own, 'l.jsonl'), ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  servers.push(server);
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  return o;
};
try {
  browser = await chromium.launch({executablePath: exe, headless: true});
  const open = async o => {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 900}});
    await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Scene Tester', level: 'A2', assessmentDone: true})); } catch {} });
    const page = await ctx.newPage();
    await page.goto(o + '/#practice');
    await page.waitForSelector('.practice-feature', {timeout: 15000});
    return page;
  };
  const off = await open(await start({}));
  await sleep(800);
  ok(await off.locator('.practice-scenes').count() === 0, 'flag off: Practice shows no scene list');

  const page = await open(await start({SCENARIO_ENGINE: 'true'}));
  await page.waitForSelector('.practice-scenes', {timeout: 10000});
  const ids = await page.locator('.practice-scenes [data-scene]').evaluateAll(els => els.map(e => e.getAttribute('data-scene')));
  ok(ids.join() === SCENARIOS.map(s => s.id).join(), `flag on: Practice lists the six scenes (${ids.join(', ')})`);
  const arHead = page.locator('#practice-scenes-title span[lang="ar"][dir="rtl"]'), arText = page.locator('.practice-scenes p[lang="ar"][dir="rtl"]');
  ok((await page.locator('#practice-scenes-title').textContent()).startsWith('Simulations') && await arHead.textContent() === 'المحاكاة' && await arText.textContent() === 'اختر مشهدًا. يلتزم الشريك بحقائق المشهد.', 'the list has a heading and a line in English and Arabic (lang="ar", dir="rtl")');
  await page.locator('.practice-scenes [data-scene="cafe"]').click();
  await page.waitForFunction(() => location.hash.startsWith('#world'), null, {timeout: 10000});
  const cafe = SCENARIOS.find(s => s.id === 'cafe');
  await page.waitForFunction(t => document.body.innerText.includes(t), cafe.events[0].line.en, {timeout: 10000});
  ok(true, 'the cafe scene opens with its opening line');
  const box = page.getByLabel('Your reply');
  await box.fill('I would like to order a small tea, please.');
  await box.press('Enter');
  await page.waitForFunction(t => document.body.innerText.includes(t), cafe.events[1].line.en, {timeout: 10000}).then(() => ok(true, 'the guided partner answers with the scene\'s next line (no invented facts)'), () => ok(false, 'the guided partner answers with the scene\'s next line'));
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  for (const s of servers) await stopServer(s);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nPractice simulation E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nPractice simulation E2E passed.');
process.exit(0);
