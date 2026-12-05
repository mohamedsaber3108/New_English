// FEA-15: the certificate in a real browser. With CERTIFICATES=true a signed-in learner with a placement result sees
// "My certificate" on the Progress page, gets the certificate (name shared), opens the print page (QR code, English
// and Arabic, print button) and the public check page (only the shared facts). With the flag off there is no panel.
// Needs `npm run build:app` and Chrome/Edge (or CHROME_PATH); skips with a message when none is found.
import {spawn} from 'node:child_process';
import {mkdtemp, mkdir, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';
import {CERTIFICATE_TEXT as T} from '../../client/src/certificateText.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('certificate.e2e: no Chrome/Edge found (set CHROME_PATH) - skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('certificate.e2e: dist/ missing - run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-cert-e2e-'));
const servers = [];
let browser;
const start = async env => {
  const port = await freePort(), own = join(dir, 's' + servers.length);
  await mkdir(own, {recursive: true});
  const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', RATE_LIMIT_PREFIX: 'ce' + Date.now(), AUDIT_HMAC_KEY: randomBytes(32).toString('hex'), ACCESS_ENFORCEMENT: 'open', CUSTOMER_DB_FILE: join(own, 'db.json'), LEADS_FILE: join(own, 'l.jsonl'), CERTIFICATES: '', ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  servers.push(child);
  const o = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  return o;
};
const learner = async o => {
  const r = await fetch(o + '/api/customer/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Sara Ahmed', email: `sara-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'})});
  const cookie = r.headers.get('set-cookie').split(';')[0];
  await fetch(o + '/api/assessment', {method: 'POST', headers: {'Content-Type': 'application/json', Cookie: cookie}, body: JSON.stringify({answers: {v1: 0, g1: 1, r1: 0, l1: 0, g2: 1, v2: 0}})});
  return cookie;
};
const openProgress = async (o, cookie) => {
  const [name, value] = cookie.split('=');
  const ctx = await browser.newContext({viewport: {width: 1280, height: 900}});
  await ctx.addCookies([{name, value, url: o}]);
  await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Sara Ahmed', level: 'B1', assessmentDone: true})); } catch {} });
  const page = await ctx.newPage();
  await page.goto(o + '/#progress');
  await page.waitForFunction(() => document.body.innerText.includes('See how far you'), null, {timeout: 15000});
  await sleep(1200);
  return {ctx, page};
};
try {
  browser = await chromium.launch({executablePath: exe, headless: true});
  const offO = await start({});
  const off = await openProgress(offO, await learner(offO));
  ok(await off.page.locator('.my-certificate').count() === 0, 'flag off: the Progress page has no "My certificate" panel');

  const o = await start({CERTIFICATES: 'true'});
  const {ctx, page} = await openProgress(o, await learner(o));
  await page.waitForSelector('.my-certificate', {timeout: 10000});
  ok((await page.locator('#my-certificate-title').innerText()).includes(T.myCertificate.ar) && await page.locator('.my-certificate [lang="ar"][dir="rtl"]').count() >= 5, 'flag on: "My certificate" shows on the Progress page, in English and Arabic');
  await page.locator('.my-certificate-share input').check();
  await page.locator('.my-certificate-get').click();
  await page.waitForSelector('.my-certificate-open', {timeout: 10000});
  const number = await page.locator('.my-certificate-open').getAttribute('data-number');
  const printUrl = await page.locator('.my-certificate-open').getAttribute('href');
  ok(/^USL-/.test(number) && printUrl === `/api/customer/certificates/${number}/print`, `the learner gets a certificate (${number}) with a link to its print page`);
  const print = await ctx.newPage();
  await print.goto(o + printUrl);
  const pt = await print.locator('body').innerText();
  ok(await print.locator(`svg[aria-label^="QR code: "][aria-label$="/verify/${number}"] path`).count() === 1 && pt.includes('Sara Ahmed') && pt.includes(T.title.ar) && pt.includes(number) && await print.locator('button').count() === 1 && !/cefr[\s-]*certified/i.test(pt), 'the print page: the QR code, the shared name, English and Arabic, a print button, never "CEFR certified"');
  const check = await ctx.newPage();
  await check.goto(`${o}/verify/${number}`);
  const ct = await check.locator('body').innerText();
  ok(ct.includes(T.valid.en) && ct.includes(T.valid.ar) && ct.includes('Sara Ahmed') && ct.includes('B1') && !/@example\.com/.test(ct) && !/cefr[\s-]*certified/i.test(ct), 'the public check page: valid, the shared name and level, no email');
  await check.goto(`${o}/verify/USL-AAAA-AAAA-AAAA-AAAA`);
  ok((await check.locator('body').innerText()).includes(T.notValid.ar), 'an unknown number: "not valid" in English and Arabic');
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  for (const s of servers) await stopServer(s);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nCertificate E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nCertificate E2E passed.');
process.exit(0);
