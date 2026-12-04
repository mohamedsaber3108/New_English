// UI-01 logo in a real browser: the official navigation logo loads (naturalWidth > 0) on landing, pricing and the
// workspace, with width/height/alt set; on the dark theme it sits on a light chip, on the light theme it is plain.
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
  const navLogo = page => page.evaluate(() => {
    const img = document.querySelector('img[src="/brand/usam-navigation-logo.png"]');
    if (!img) return null;
    const chip = getComputedStyle(img.parentElement).backgroundColor;
    return {loaded: img.complete && img.naturalWidth > 0, natural: img.naturalWidth, width: img.getAttribute('width'), height: img.getAttribute('height'), alt: img.alt, chip, filter: getComputedStyle(img).filter};
  });

  const page = await newPage('dark');
  for (const route of ['landing', 'pricing', 'home']) {
    await page.goto(o + '/#' + route);
    await page.waitForFunction(() => { const i = document.querySelector('img[src="/brand/usam-navigation-logo.png"]'); return i && i.complete; }, null, {timeout: 10000}).catch(() => {});
    const l = await navLogo(page);
    ok(l && l.loaded, `${route}: the navigation logo image loads (naturalWidth ${l?.natural})`);
    ok(l && l.width === '1000' && l.height === '559' && l.alt === 'USAM', `${route}: width, height and alt are set`);
    ok(l && l.chip === 'rgb(255, 255, 255)' && l.filter === 'none', `${route}, dark theme: logo on a white chip, no colour filter (${l?.chip}, ${l?.filter})`);
  }
  const light = await newPage('light');
  await light.goto(o + '/#pricing');
  await light.waitForFunction(() => { const i = document.querySelector('img[src="/brand/usam-navigation-logo.png"]'); return i && i.complete; }, null, {timeout: 10000}).catch(() => {});
  const l = await navLogo(light);
  ok(l && l.loaded && l.chip === 'rgba(0, 0, 0, 0)', `light theme: the logo is shown plain, no chip (${l?.chip})`);
  // light theme, workspace: the sidebar stays dark (var(--deep)), so the logo keeps its white chip there
  await light.goto(o + '/#home');
  await light.waitForFunction(() => { const i = document.querySelector('.sidebar img[src="/brand/usam-navigation-logo.png"]'); return i && i.complete; }, null, {timeout: 10000}).catch(() => {});
  const side = await light.evaluate(() => {
    const img = document.querySelector('.sidebar img[src="/brand/usam-navigation-logo.png"]');
    if (!img) return null;
    const r = img.getBoundingClientRect(), chip = img.parentElement, brand = chip.closest('.brand'), cr = chip.getBoundingClientRect(), br = brand.getBoundingClientRect();
    return {loaded: img.complete && img.naturalWidth > 0, visible: r.width > 0 && r.height > 0 && getComputedStyle(img).visibility === 'visible', chip: getComputedStyle(chip).backgroundColor, filter: getComputedStyle(img).filter, fits: cr.top >= br.top - 0.5 && cr.bottom <= br.bottom + 0.5};
  });
  ok(side && side.loaded && side.visible, `light theme, #home sidebar: the logo loads and is visible`);
  ok(side && side.chip === 'rgb(255, 255, 255)' && side.filter === 'none', `light theme, #home sidebar: white chip, no colour filter (${side?.chip}, ${side?.filter})`);
  ok(side && side.fits, 'the logo chip fits inside the sidebar brand row (no overflow)');
  ok(await light.evaluate(() => !document.querySelector('img[src*="usam-wordmark"]')), 'the old wordmark image is no longer used');
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nLogo E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nLogo E2E passed.');
process.exit(0);
