// Steps 0.3 and 0.5 in a real browser: no learner page is wider than a 360, 375 or 1280 px screen, and a new account
// sees its own name, no invented number, no Classes entry and the same XP numbers as Achievements.
// Needs `npm run build:app` and Chrome (CHROME_PATH); skips with a message when no browser is found.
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
let exe = null; for (const p of [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean)) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('learner-width.e2e: no Chrome found (set CHROME_PATH), skipping.'); process.exit(0); }

const PAGES = ['home', 'course', 'lesson/greetings', 'library', 'situations', 'voice', 'path', 'coach', 'practice', 'world', 'review', 'friends', 'classes', 'achievements', 'progress', 'pronunciation', 'writing', 'story', 'reader', 'group', 'engines', 'settings', 'landing', 'account', 'pricing', 'placement'];
const SHOTS = process.env.SHOT_DIR || '';
const dir = await mkdtemp(join(tmpdir(), 'usam-width-')), rnd = () => randomBytes(32).toString('hex');
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), AUDIT_HMAC_KEY: rnd(), ACCESS_ENFORCEMENT: 'open', API_RATE_LIMIT_PER_MIN: '100000', OPENAI_API_KEY: '', TEACHER_MODE: ''};
let server, browser;
try {
  const port = await freePort(), o = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true, args: ['--no-sandbox']});
  const ctx = await browser.newContext({viewport: {width: 375, height: 800}, reducedMotion: 'reduce'});
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); sessionStorage.setItem('usam.language.intro', 'seen'); } catch {} });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(o + '/#landing');
  const reg = await page.evaluate(async () => (await fetch('/api/customer/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Mariam Adel', email: 'mariam.width@example.com', password: 'Long-Pass-9471!', acceptTerms: true, acceptedTerms: true, terms: true})})).status);
  ok(reg === 201 || reg === 200, `the account was made (${reg})`);

  console.log('A new account');
  await page.goto(o + '/#home'); await page.reload();
  const nameBox = page.locator('.onboarding input').first(); await nameBox.waitFor();
  await page.waitForFunction(() => document.querySelector('.onboarding input')?.value === 'Mariam', null, {timeout: 5000}).catch(() => {});
  ok(await nameBox.inputValue() === 'Mariam', 'the first screen already has the account name');
  await page.locator('.onboard-body .btn').click();
  for (let i = 0; i < 6; i++) { await page.locator('.answer-options button').first().click(); await page.locator('.onboard-bottom .btn').click(); }
  await page.locator('.result-body .btn').click();
  await page.locator('.dashboard').waitFor();
  ok(/Good to see you, Mariam/.test(await page.locator('.dashboard h1').innerText()) && await page.locator('.avatar').innerText() === 'M', 'Today greets by name and the picture shows the first letter');
  ok(await page.locator('[data-nav="classes"]').count() === 0, 'no Classes entry while teacher mode is off');
  await sleep(1500);
  await page.goto(o + '/#progress'); await page.reload(); await page.locator('.skills-list').waitFor();
  const rows = Object.fromEntries((await page.locator('.skill-row').allInnerTexts()).map(x => x.split('\n').map(y => y.trim())).map(([n, ...v]) => [n, v.join(' ')]));
  ok(Object.keys(rows).length === 8 && ['Speaking', 'Writing', 'Pronunciation', 'Fluency'].every(k => /^Not measured yet/.test(rows[k])) && ['Grammar', 'Vocabulary', 'Reading', 'Listening'].every(k => rows[k] === 'First estimate'), `no invented skill number: ${JSON.stringify(rows)}`);
  const side = await page.locator('.mini-goal small').textContent();
  await page.goto(o + '/#achievements'); await sleep(800);
  ok(/0 of 120 XP to level 2/.test(side) && /120/.test(await page.locator('main').innerText()), `the sidebar and Achievements use one level system (${side})`);
  await page.goto(o + '/#path'); await page.locator('.unit-foot').first().waitFor();
  const units = await page.locator('.unit-foot span').allInnerTexts();
  ok(units.length === 5 && units.every(x => /^\d+ lessons/.test(x.trim())) && !units.some(x => /mission/.test(x)), `My path shows real counts: ${units.join(' | ')}`);
  await page.goto(o + '/#coach'); await page.locator('.coach-offline').waitFor();
  ok(!/API|server/.test(await page.locator('.coach-offline').innerText()), 'the coach says it is not open yet, without technical words');

  console.log('No page is wider than the screen');
  for (const width of [360, 375, 1280]) {
    await page.setViewportSize({width, height: 800});
    const wide = [];
    for (const p of PAGES) {
      await page.goto(`${o}/#${p}`); await sleep(350);
      const r = await page.evaluate(() => {
        const w = document.documentElement.clientWidth, clipped = e => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).overflowX !== 'visible') return true; return false; };
        const out = [...document.querySelectorAll('main *, header *, .marketing *')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > w + 1 && getComputedStyle(e).position !== 'fixed' && !clipped(e); }).map(e => e.tagName.toLowerCase() + '.' + String(e.className?.baseVal ?? e.className).split(' ').join('.') + ' ' + Math.round(e.getBoundingClientRect().right));
        return {over: document.documentElement.scrollWidth - w, out: out.slice(0, 3)};
      });
      // a header button cut off by a clipping parent does not widen the page, so it is checked by itself
      const cut = await page.evaluate(() => [...document.querySelectorAll('header button, header a, main .btn, main .cx-btn')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.left < innerWidth && b.right > document.documentElement.clientWidth + 1 && !e.closest('[class*="scroll"],[class*="track"],[class*="marquee"],[class*="chips"],[class*="tabs"]'); }).map(e => 'cut: ' + (e.innerText || e.className).slice(0, 30)).slice(0, 3));
      if (r.over > 0 || r.out.length || cut.length) wide.push(`${p} +${r.over}px ${[...r.out, ...cut].join(', ')}`);
      if (SHOTS && width !== 360) await page.screenshot({path: join(SHOTS, `${width}-${p.replace('/', '-')}.png`)});
    }
    ok(!wide.length, `${width} px: ${PAGES.length} pages fit${wide.length ? '\n    ' + wide.join('\n    ') : ''}`);
  }
  ok(!errors.length, `no page errors ${errors.slice(0, 3).join(' | ')}`);
} finally { await browser?.close(); await stopServer(server); await rm(dir, {recursive: true, force: true}); }
console.log(failures ? `\n${failures} learner-width check(s) failed.` : '\nLearner-width checks passed.');
process.exit(failures ? 1 : 0);
