// Logo in a real browser: the SVG mark and the USAM wordmark show on landing, pricing and the workspace, with one
// accessible name; the wordmark is light on dark backgrounds and dark on the light header, with no chip or filter.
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
if (!exe) { console.log('logo.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('logo.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-logo-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'lg' + Date.now(), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const newPage = async theme => {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 800}});
    await ctx.addInitScript(t => { try {
      localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false}));
      localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Logo Tester', level: 'A2', assessmentDone: true}));
      localStorage.setItem('usam.language.theme', t);
      sessionStorage.setItem('usam.language.intro', 'seen');
    } catch {} }, theme);
    return ctx.newPage();
  };
  // The logo is an inline SVG mark plus the USAM wordmark in live text (2026-12 redesign).
  const logoAt = (page, sel) => page.evaluate(sel => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const svg = el.querySelector('svg.usam-mark'), word = el.querySelector('.usam-word'), r = svg?.getBoundingClientRect();
    const brand = el.closest('.brand'), br = brand?.getBoundingClientRect(), er = el.getBoundingClientRect();
    return {label: el.getAttribute('aria-label'), role: el.getAttribute('role'), svg: !!svg && r.width >= 30 && r.height >= 30, word: word?.textContent, wordColor: word && getComputedStyle(word).color, bg: getComputedStyle(el).backgroundColor, filter: svg && getComputedStyle(svg).filter, fits: !brand || (er.top >= br.top - 0.5 && er.bottom <= br.bottom + 0.5)};
  }, sel);
  const lum = c => { const m = (c || '').match(/\d+(\.\d+)?/g) || []; return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255; };

  const page = await newPage('dark');
  for (const route of ['landing', 'pricing', 'home']) {
    await page.goto(o + '/#' + route);
    await page.waitForSelector('.usam-logo svg.usam-mark', {timeout: 10000}).catch(() => {});
    const l = await logoAt(page, route === 'home' ? '.sidebar .usam-logo' : '.usam-logo');
    ok(l && l.svg && l.word === 'USAM', `${route}: the logo mark and the USAM wordmark are drawn`);
    ok(l && l.role === 'img' && l.label === 'USAM', `${route}: the logo has the accessible name USAM`);
    ok(l && l.bg === 'rgba(0, 0, 0, 0)' && !/invert|brightness|grayscale/.test(l.filter), `${route}, dark theme: no chip and no colour-changing filter (${l?.bg}, ${l?.filter})`);
    ok(l && lum(l.wordColor) > 0.6, `${route}, dark theme: the wordmark is light (${l?.wordColor})`);
  }
  const light = await newPage('light');
  await light.goto(o + '/#pricing');
  await light.waitForSelector('.usam-logo svg.usam-mark', {timeout: 10000}).catch(() => {});
  const l = await logoAt(light, '.usam-logo');
  ok(l && l.svg && lum(l.wordColor) < 0.4, `light theme: the wordmark is dark on the light header (${l?.wordColor})`);
  // light theme, workspace: the sidebar stays dark, so the wordmark stays light there
  await light.goto(o + '/#home');
  await light.waitForSelector('.sidebar .usam-logo svg.usam-mark', {timeout: 10000}).catch(() => {});
  const side = await logoAt(light, '.sidebar .usam-logo');
  ok(side && side.svg && lum(side.wordColor) > 0.6, `light theme, #home sidebar: the logo is visible and light (${side?.wordColor})`);
  ok(side && side.fits, 'the logo fits inside the sidebar brand row (no overflow)');
  ok(await light.evaluate(() => !document.querySelector('img[src*="/brand/usam-"]')), 'no old logo image is shown');
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nLogo E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nLogo E2E passed.');
process.exit(0);
