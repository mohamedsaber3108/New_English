// ENL-UI-01: browser Back with hash routing. landing -> pricing -> account -> Back -> Back.
// Each navigation must add a history entry; Back returns to the previous page (not out of the site); lang, dir and
// title follow pageMeta; focus moves to the page heading. Needs `npm run build:app` and Chrome/Edge (or CHROME_PATH);
// skips with a message when no browser is found.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';
import {pageMeta} from '../../client/src/pageMeta.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('back.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('back.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-back-'));
const RUN = 'bk' + Date.now();
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open'};
let server, browser;
try {
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const ctx = await browser.newContext({viewport: {width: 1280, height: 800}});
  // consent accepted and placement marked done, so the onboarding overlay does not cover the workspace (coach) page
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.lang', 'ar'); localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Back Tester', level: 'A2', assessmentDone: true})); } catch {} });
  const page = await ctx.newPage();
  const state = () => page.evaluate(() => ({hash: location.hash, origin: location.origin, lang: document.documentElement.lang, dir: document.documentElement.dir, title: document.title, len: history.length, focus: document.activeElement?.tagName, inMain: !!document.activeElement?.closest('main')}));
  const waitTitle = route => page.waitForFunction(t => document.title === t, pageMeta(route, 'ar').title, {timeout: 10000});
  // Navigate the way the site does (a hash link / location.hash), which must add a history entry.
  const go = async route => { await page.evaluate(r => { location.hash = r; }, route); await waitTitle(route); };
  // heading: 'H1' on marketing/account pages; workspace pages only have the SectionTitle h2 inside <main>.
  const expectPage = async (route, label, heading = 'H1') => {
    await waitTitle(route);
    await page.waitForFunction(t => document.activeElement?.tagName === t, heading, {timeout: 5000}).catch(() => {});
    const s = await state(), m = pageMeta(route, 'ar');
    ok(s.origin === o && (s.hash === '#' + route || (route === 'landing' && (s.hash === '' || s.hash === '#landing'))), `${label}: still on the site, at ${route} (${s.hash || '(no hash)'})`);
    ok(s.lang === m.lang && s.dir === m.dir && s.title === m.title, `${label}: lang=${s.lang} dir=${s.dir} title follow pageMeta`);
    ok(s.focus === heading && (heading === 'H1' || s.inMain), `${label}: focus is on the page heading ${heading}${heading === 'H1' ? '' : ' inside main'} (got ${s.focus})`);
    return s;
  };

  await page.goto(o + '/');
  await waitTitle('landing');
  const start = (await state()).len;
  await go('pricing');
  await expectPage('pricing', 'link to pricing');
  await go('account');
  const atAccount = await expectPage('account', 'link to account');
  ok(atAccount.len === start + 2, `each navigation added a history entry (${start} -> ${atAccount.len})`);
  await page.goBack();
  await expectPage('pricing', 'Back #1');
  await page.goBack();
  await expectPage('landing', 'Back #2');
  await page.goForward();
  await expectPage('pricing', 'Forward');
  // workspace route: no h1, focus lands on the SectionTitle h2; tabindex is only there while it has focus
  await go('coach');
  await expectPage('coach', 'link to coach', 'H2');
  ok(await page.evaluate(() => document.activeElement.getAttribute('tabindex') === '-1'), 'coach heading is focusable (tabindex=-1) while focused');
  await page.keyboard.press('Tab');
  ok(await page.evaluate(() => !document.querySelector('main h2[tabindex]')), 'tabindex is removed from the heading once focus leaves it');
  await page.goBack();
  await expectPage('pricing', 'Back from coach');
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nBack-navigation E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nBack-navigation E2E passed.');
process.exit(0);
