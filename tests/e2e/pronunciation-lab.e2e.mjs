// FEA-13: the pronunciation lab in a real browser (harness page built from tests/e2e/pronunciation-lab-harness/):
// slow playback, record with a fake microphone, the waveform is drawn, play back; a denied microphone shows the
// listen-and-repeat fallback; speech recognition starts only after the press and shows word lists, no number.
// Needs Chrome/Edge (or CHROME_PATH); skips with a message when none is found.
import {mkdtemp, rm, access, readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join, extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from 'playwright-core';
import {TEXT, SLOW_RATE} from '../../client/src/pronunciationLab.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('pronunciation-lab.e2e: no Chrome/Edge found (set CHROME_PATH) - skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }

// stubs: the speech voice records the rate it was asked for; speech recognition records when it is created
const STUBS = () => {
  window.__spoken = [];
  window.speechSynthesis.speak = u => window.__spoken.push({text: u.text, rate: u.rate});
  window.speechSynthesis.cancel = () => {};
  window.__recogMade = 0;
  // window.__recogMode: 'result' (default), 'not-allowed' or 'network' (an error), set by a test before the press
  window.__aborted = 0;
  window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor() { window.__recogMade++; } abort() { window.__aborted++; clearTimeout(this.t); setTimeout(() => { this.onerror?.({error: 'aborted'}); this.onend?.(); }, 10); } start() { this.t = setTimeout(() => { const m = window.__recogMode || 'result'; if (m === 'result') this.onresult?.({results: [[{transcript: 'i think the tree is late'}]]}); else this.onerror?.({error: m}); this.onend?.(); }, 400); } };
};
// a file under `root`, or null for a path that leaves it ("..", encoded or not)
const safeFile = (root, urlPath) => {
  let p; try { p = decodeURIComponent(urlPath); } catch { return null; }
  const full = resolve(root, '.' + (p === '/' ? '/index.html' : p));
  return full === root || full.startsWith(root + sep) ? full : null;
};
const out = await mkdtemp(join(tmpdir(), 'usam-pron-lab-'));
const extraDirs = [], extraServers = [];
let server, browser;
try {
  await build({configFile: false, root: fileURLToPath(new URL('./pronunciation-lab-harness/', import.meta.url)), base: './', plugins: [react()], logLevel: 'silent', build: {outDir: out, emptyOutDir: true}});
  const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
  server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const file = safeFile(out, path);
    if (!file) { res.writeHead(404); res.end(); return; }
    try { const body = await readFile(file); res.writeHead(200, {'Content-Type': TYPES[extname(file)] || 'application/octet-stream'}); res.end(body); } catch { res.writeHead(404); res.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({executablePath: exe, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']});
  const open = async extra => {
    const ctx = await browser.newContext({viewport: {width: 1000, height: 900}});
    await ctx.addInitScript(STUBS);
    if (extra) await ctx.addInitScript(extra);
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url);
    await page.waitForSelector('.pron-lab');
    return {page, errors};
  };
  const noNumbers = page => page.evaluate(() => !/[0-9\u0660-\u0669\u06F0-\u06F9%]/.test(document.body.innerText));

  console.log('-- listen, record, waveform');
  const {page, errors} = await open();
  ok(await page.locator('.pron-lab [lang="ar"][dir="rtl"]').count() > 10 && (await page.locator('#pron-lab-title').innerText()).includes(TEXT.title.ar), 'the lab shows English and Arabic text (lang="ar", dir="rtl")');
  await page.locator('button[data-rate="slow"]').click();
  const spoken = await page.evaluate(() => window.__spoken.at(-1));
  ok(Math.abs((spoken?.rate ?? 0) - SLOW_RATE) < 1e-6 && spoken?.text === 'I think the train is late.', `Listen slowly reads the target sentence at 0.6 (rate ${spoken?.rate})`);
  ok(await page.evaluate(() => window.__recogMade === 0), 'speech recognition is not started before the press');
  ok((await fetch(url + '..%2f..%2fpackage.json')).status === 404 && (await fetch(url + '%2e%2e/%2e%2e/package.json')).status === 404, 'the test server refuses paths that leave its folder');
  await page.locator('.pron-lab-record').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.pron-lab-record[data-state="recording"]', {timeout: 5000});
  ok(await page.evaluate(() => document.activeElement?.classList.contains('pron-lab-record')), 'Record turns into Stop on the same button, and keyboard focus stays on it');
  await sleep(1200);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.pron-lab-play', {timeout: 8000});
  await page.waitForFunction(() => document.querySelector('.pron-lab-wave canvas')?.dataset.drawn === 'true', null, {timeout: 8000}).then(() => ok(true, 'after recording, the waveform is drawn and "Play my recording" appears'), () => ok(false, 'after recording, the waveform is drawn'));
  ok(await noNumbers(page), 'no number or % sign anywhere on the page');

  console.log('-- speech recognition after the notice and a press');
  await page.locator('.pron-lab-recognition button').click();
  await page.waitForSelector('dialog.data-consent[open]', {timeout: 5000});
  ok(await page.evaluate(() => window.__recogMade) === 0, 'the first press asks for consent (step 0.6); the speech service is not started');
  await page.locator('dialog.data-consent input[type=checkbox]').check();
  await page.locator('dialog.data-consent .btn.primary').click();
  await page.locator('.pron-lab-recognition button').click();
  await page.waitForSelector('.pron-lab-result', {timeout: 5000});
  const heard = await page.locator('.pron-lab-result ul').first().innerText(), again = await page.locator('.pron-lab-result ul').last().innerText();
  const made = await page.evaluate(() => window.__recogMade), resultText = await page.locator('.pron-lab-result').innerText();
  ok(made === 1 && heard.includes('think') && again.trim() === 'train' && resultText.includes(TEXT.disclaimer.en), `after the press: word lists (heard; try again: "train") and the "not a mark" line (made ${made}; heard ${JSON.stringify(heard)}; again ${JSON.stringify(again)})`);
  ok(await noNumbers(page) && errors.length === 0, `still no number on the page, and no page errors (${errors.join('; ') || 'none'})`);
  // while listening the button is off; a refused permission or no network shows "not available", not "did not catch"
  for (const mode of ['not-allowed', 'network']) {
    await page.evaluate(m => { window.__recogMode = m; }, mode);
    await page.locator('.pron-lab-recog').focus();
    await page.keyboard.press('Enter');
    const made0 = await page.evaluate(() => window.__recogMade);
    await page.keyboard.press('Enter'); // a second press while listening does nothing
    const busy = await page.locator('.pron-lab-recog').getAttribute('aria-disabled') === 'true' && await page.locator('.pron-lab-listening[role="status"]').count() === 1 && await page.evaluate(() => document.activeElement?.classList.contains('pron-lab-recog')) && await page.evaluate(() => window.__recogMade) === made0;
    await page.waitForSelector('.pron-lab-unavailable', {timeout: 5000});
    const t = await page.locator('.pron-lab-unavailable').innerText();
    ok(busy && t.includes(TEXT.recognitionUnavailable.en) && !(await page.locator('.pron-lab-recognition').innerText()).includes(TEXT.noneHeard.en) && await page.locator('.pron-lab-recog').getAttribute('aria-disabled') === 'false', `recognition error "${mode}": while listening the button is aria-disabled, keeps focus and ignores a second press; then "not available" (not "did not catch the words")`);
  }
  // "Next sentence" while recognition runs aborts it; nothing from it shows on the new sentence
  await page.evaluate(() => { window.__recogMode = 'result'; });
  const abortedBefore = await page.evaluate(() => window.__aborted);
  await page.locator('.pron-lab-recog').click();
  await page.locator('.pron-lab-next').click();
  await sleep(700);
  ok(await page.evaluate(() => window.__aborted) === abortedBefore + 1 && await page.locator('.pron-lab-result, .pron-lab-unavailable, .pron-lab-listening').count() === 0, '"Next sentence" aborts a running recognition, and nothing from it shows on the next sentence');
  // "Next sentence" during a recording stops it and drops the take
  await page.locator('.pron-lab-record').click();
  await page.waitForSelector('.pron-lab-record[data-state="recording"]', {timeout: 5000});
  await page.locator('.pron-lab-next').click();
  await sleep(800);
  ok(await page.locator('.pron-lab-record[data-state="idle"]').count() === 1 && await page.locator('.pron-lab-play').count() === 0 && (await page.locator('.pron-lab-target').innerText()) === 'The weather is nice today.', '"Next sentence" stops a running recording; the next sentence starts clean');

  console.log('-- microphone denied');
  const denied = await open(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), {name: 'NotAllowedError'})); });
  await denied.page.locator('.pron-lab-record').click();
  await denied.page.waitForSelector('.pron-lab-mic', {timeout: 5000});
  const msg = await denied.page.locator('.pron-lab-mic').innerText();
  ok(msg.includes(TEXT.micDenied.en) && msg.includes(TEXT.micDenied.ar) && !(await denied.page.locator('.pron-lab-record').isDisabled()) && !(await denied.page.locator('button[data-rate="slow"]').isDisabled()), 'a denied microphone: the message (with how to allow it) in English and Arabic; Record stays on for a retry; listening still works');
  await denied.page.locator('button[data-rate="slow"]').click();
  ok(await denied.page.evaluate(() => window.__spoken.length === 1), 'with the microphone denied, slow playback still plays');
  const busyMic = await open(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('none'), {name: 'NotFoundError'})); });
  await busyMic.page.locator('.pron-lab-record').click();
  await busyMic.page.waitForSelector('.pron-lab-mic', {timeout: 5000});
  const bm = await busyMic.page.locator('.pron-lab-mic').innerText();
  ok(bm.includes(TEXT.micBusy.en) && bm.includes(TEXT.micBusy.ar) && !bm.includes(TEXT.micDenied.en), 'no microphone (or a busy one): the plain "no microphone found or it is busy" message, not the denied one');

  console.log('-- in the app: next to the old Pronunciation page, only with VITE_PRONUNCIATION_LAB=true');
  // the app built twice: without the flag, and with it; each served as static files (the API is not needed here)
  const appRoot = fileURLToPath(new URL('../../', import.meta.url));
  const appOff = await mkdtemp(join(tmpdir(), 'usam-app-off-')), appOn = await mkdtemp(join(tmpdir(), 'usam-app-on-'));
  extraDirs.push(appOff, appOn);
  const buildApp = async (outDir, flag) => {
    const saved = process.env.VITE_PRONUNCIATION_LAB;
    if (flag) process.env.VITE_PRONUNCIATION_LAB = 'true'; else delete process.env.VITE_PRONUNCIATION_LAB;
    // the app's own sources with only the React plugin (the service-worker and licence plugins write into dist/)
    try { await build({configFile: false, root: join(appRoot, 'client'), plugins: [react()], logLevel: 'silent', build: {outDir, emptyOutDir: true}}); }
    finally { if (saved === undefined) delete process.env.VITE_PRONUNCIATION_LAB; else process.env.VITE_PRONUNCIATION_LAB = saved; }
  };
  await buildApp(appOff, false);
  await buildApp(appOn, true);
  const serveDir = async dir => {
    const s = createServer(async (req, res) => {
      const path = req.url.split('?')[0];
      // the catalog answers as an open-access server does: a failed catalog keeps access enforcement on (fail closed,
      // client/src/main.jsx), which would show the sign-in card instead of the Pronunciation page
      if (path === '/api/customer/catalog') { res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify({accessEnforced: false, checkoutAvailable: false, prices: null, pricesAvailable: false})); return; }
      if (path.startsWith('/api/')) { res.writeHead(404, {'Content-Type': 'application/json'}); res.end('{}'); return; }
      const file = safeFile(dir, path);
      if (!file) { res.writeHead(404); res.end(); return; }
      try { const body = await readFile(file); res.writeHead(200, {'Content-Type': TYPES[extname(file)] || 'application/octet-stream'}); res.end(body); }
      catch { const body = await readFile(join(dir, 'index.html')); res.writeHead(200, {'Content-Type': 'text/html'}); res.end(body); }
    }).listen(0, '127.0.0.1');
    await new Promise(r => s.once('listening', r));
    extraServers.push(s);
    return `http://127.0.0.1:${s.address().port}/`;
  };
  const openApp = async base => {
    const ctx = await browser.newContext({viewport: {width: 1280, height: 900}});
    await ctx.addInitScript(STUBS);
    await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Lab Tester', level: 'A2', assessmentDone: true})); } catch {} });
    const p = await ctx.newPage();
    await p.goto(base + '#pronunciation');
    await p.waitForFunction(() => document.body.innerText.includes('Could you tell me where the gate is?'), null, {timeout: 15000});
    await sleep(500);
    return p;
  };
  const offPage = await openApp(await serveDir(appOff));
  ok(await offPage.locator('.pron-lab').count() === 0, 'flag off: the Pronunciation page is the old one, with no lab');
  const onPage = await openApp(await serveDir(appOn));
  await onPage.waitForSelector('.pron-lab', {timeout: 10000}).catch(() => {});
  ok(await onPage.locator('.pron-lab').count() === 1 && (await onPage.locator('body').innerText()).includes('Could you tell me where the gate is?'), 'flag on: the lab shows next to the old Pronunciation page (both on the page)');
  await onPage.locator('.pron-lab button[data-rate="slow"]').click();
  ok(await onPage.evaluate(() => window.__spoken.at(-1)?.text === 'I think the train is late.'), 'in the app, the lab\'s slow playback reads its sentence');
} catch (e) { console.error('  FAIL: unexpected error', e.message); failures++; }
finally {
  try { await browser?.close(); } catch {}
  server?.close();
  for (const s of extraServers) s.close();
  for (const d of [out, ...extraDirs]) await rm(d, {recursive: true, force: true});
}
if (failures) { console.error(`\nPronunciation lab E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nPronunciation lab E2E passed.');
process.exit(0);
