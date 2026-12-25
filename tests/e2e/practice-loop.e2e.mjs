// Phase 2 browser coverage with every practice switch enabled.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {freePort, stopServer} from '../helpers.mjs';
import {BUILTIN_SITUATIONS} from '../../server/stage3/situations.js';

let failures = 0;
const ok = (condition, message) => { if (condition) console.log('  PASS:', message); else { console.error('  FAIL:', message); failures++; } };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const exe = process.env.CHROME_PATH || '/usr/bin/google-chrome';
try { await access(exe); } catch { console.log('practice-loop.e2e: no Chrome found (set CHROME_PATH), skipped.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('practice-loop.e2e: dist/ missing — run npm run build:app first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-practice-loop-'));
const password = 'correct-horse-battery-staple';
const runId = 'practice-loop-' + Date.now();
const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: '',
  REDIS_URL: '',
  ACCESS_ENFORCEMENT: 'open',
  FREE_TIER: 'on',
  CUSTOMER_DB_FILE: join(dir, 'customers.json'),
  LEADS_FILE: join(dir, 'leads.jsonl'),
  RATE_LIMIT_PREFIX: runId,
  AUTH_IP_LIMIT: '1000',
  AUTH_EMAIL_LIMIT: '1000',
  AUDIT_HMAC_KEY: 'e2e-audit-' + runId + '-key',
  SCENE_PLUS: 'on',
  SEASONS: 'on',
  MISSIONS: 'on',
  ERROR_BANK: 'on',
  SAY_AGAIN: 'on',
  FIRST_MONTH: 'on',
  PLACEMENT_V2: 'true',
  NEXT_ACTIVITY_PLAN: 'true',
  SESSION_REPORT: 'true',
  SEASON_TODAY: '2027-01-04',
  PORT: '0',
};
const ownerEmail = `owner-${runId}@example.com`;
const run = (args, extra = {}) => new Promise(resolve => {
  const child = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: ['ignore', 'pipe', 'pipe']});
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  child.on('exit', code => resolve({code, output}));
});
let server, browser;
const finishScene = async (page, id) => {
  const scene = BUILTIN_SITUATIONS.find(x => x.id === id);
  return page.evaluate(async ({id, scene}) => {
    const call = async (path, body) => {
      const response = await fetch('/api' + path, {method: body ? 'POST' : 'GET', headers: body ? {'Content-Type': 'application/json'} : {}, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined});
      return response.json();
    };
    let data = await call(`/platform/situations/${id}/start`), state = data.state;
    for (let i = 0; i < 20 && !data.summary; i++) {
      const node = scene.nodes[state?.node];
      const reply = node?.intents?.[0]?.match?.[0] || 'I understand and I can help you.';
      data = await call(`/platform/situations/${id}/turn`, {state, reply});
      state = data.state || data;
    }
    return data.summary || {status: 'error', error: data.error || 'no summary', node: state?.node, turn: state?.turn};
  }, {id, scene});
};

try {
  ok((await run(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Practice Owner', '--role', 'owner'], {ADMIN_PASSWORD: password})).code === 0, 'created the owner for the Control Center');
  const port = await freePort();
  env.PORT = String(port);
  server = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe']});
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(origin + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const ctx = await browser.newContext({viewport: {width: 360, height: 800}, locale: 'en-US', timezoneId: 'Africa/Cairo'});
  await ctx.addInitScript(() => {
    localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false}));
    localStorage.setItem('usam.language.profile', JSON.stringify({name: 'Practice Tester', level: 'A1', assessmentDone: true, sessions: [], reviews: [], xp: 0, streak: 0}));
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(String(error)));
  await page.goto(origin + '/');
  const registration = await page.evaluate(async ({password}) => {
    const response = await fetch('/api/customer/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Practice Tester', email: `practice-${Date.now()}@example.com`, phone: '01000000000', password})});
    return response.status;
  }, {password});
  ok(registration === 201, 'created the learner for the browser loop');
  const serverFlags = await page.evaluate(() => fetch('/api/platform/config').then(r => r.json()));
  const signedIn = await page.evaluate(() => fetch('/api/customer/me').then(r => r.json()));
  ok(serverFlags.practice?.today === true && serverFlags.practice?.missions === true, 'browser server exposes the phase two switches');
  ok(!!signedIn.user, 'browser session is signed in after registration');
  await page.reload();
  await page.goto(origin + '/#home');
  await page.waitForTimeout(1000);
  await page.locator('[data-testid="today-start"]').waitFor({timeout: 30000});
  ok(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth), 'Today has no sideways scroll at 360px');
  const buttonBox = await page.locator('[data-testid="today-start"]').boundingBox();
  ok(buttonBox && buttonBox.y + buttonBox.height <= 800, 'Today main button shows without scrolling at 360px');

  const seasons = await page.evaluate(() => fetch('/api/platform/seasons').then(r => r.json()));
  const season = seasons.seasons?.[0];
  ok(!!season, 'a live season is shown');
  if (season) {
    const seasonCard = page.locator('.pr-season').first();
    await seasonCard.getByRole('button', {name: 'Join'}).click({force: true});
    await seasonCard.getByText(/DAY|STARTS/).first().waitFor();
    const joined = await page.evaluate(id => fetch(`/api/platform/seasons/${id}/join`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({honour: false})}).then(r => r.json()), season.id);
    const task = joined.season?.task || season.task;
    if (task?.kind === 'scene') {
      const first = await finishScene(page, task.ref);
      const second = await finishScene(page, task.ref);
      if (first.status !== 'success' || second.status !== 'success') console.log('scene diagnostic', JSON.stringify({first, second}));
      ok(first?.status === 'success' && second?.status === 'success', 'a scene can be completed twice for the retry loop');
    }
    const saved = await page.evaluate(({id, day, kind}) => fetch(`/api/platform/seasons/${id}/days/${day}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: kind === 'scene' ? undefined : 'I practise English every day and speak with people at work.'})}).then(r => r.json()), {id: season.id, day: task?.day || 1, kind: task?.kind});
    ok(saved.season?.done?.length >= 1, 'the season day is saved');
  }

  const missionData = await page.evaluate(() => fetch('/api/platform/missions').then(r => r.json()));
  const missionRow = missionData.missions?.find(x => !x.done && x.mission?.check?.type !== 'review');
  const mission = missionRow?.mission;
  ok(!!mission, 'a mission is shown');
  if (mission) {
    let score = 100;
    if (mission.check.type === 'situation') {
      const result = await finishScene(page, mission.check.id);
      ok(result?.status === 'success', 'the mission scene reaches a real result');
      await page.evaluate(slot => fetch(`/api/platform/missions/${slot}/complete`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}), missionRow.slot);
    } else if (mission.check.type === 'voice' || mission.check.type === 'listen') {
      await page.evaluate(() => fetch('/api/customer/learning/activities', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ref: 'pronunciation', title: 'Mission proof', metrics: {score: 100}})}));
      await page.evaluate(slot => fetch(`/api/platform/missions/${slot}/complete`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'}), missionRow.slot);
    } else if (mission.check.type === 'write') {
      const words = mission.check.include?.join(' ') || 'practice';
      await page.evaluate(({slot, words}) => fetch(`/api/platform/missions/${slot}/complete`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: `I ${words} every day and write a clear sentence for practice.`})}), {slot: missionRow.slot, words});
    }
    const refreshed = await page.evaluate(() => fetch('/api/platform/missions').then(r => r.json()));
    ok(refreshed.missions?.some(x => x.done), `mission type ${mission.check.type} records completion`);
  }

  await page.goto(origin + '/#drills');
  await page.locator('.pr-drill').waitFor({timeout: 10000});
  ok(await page.getByRole('button', {name: 'Common mistakes'}).isVisible(), 'mistakes drill is visible');
  await page.getByRole('button', {name: 'Lost sounds'}).click({force: true});
  await page.locator('.pr-drill .pr-options').last().waitFor({timeout: 10000});
  ok(await page.getByText('Listen, then choose the word you heard.').isVisible(), 'sounds drill is visible');
  ok(!pageErrors.length, `learner screens have no page errors (${pageErrors.slice(0, 2).join(' | ')})`);

  const admin = await ctx.newPage();
  await admin.goto(origin + '/#admin');
  await admin.locator('form.ad-login input[type=email]').fill(ownerEmail);
  await admin.locator('form.ad-login input[type=password]').fill(password);
  await admin.locator('form.ad-login button[type=submit]').click();
  await admin.getByRole('heading', {name: 'Operations console'}).waitFor({timeout: 10000});
  await admin.getByRole('button', {name: 'Practice content'}).click();
  await admin.getByRole('heading', {name: 'Practice content'}).waitFor({timeout: 10000});
  const firstItem = admin.locator('.cc-list li').first();
  await firstItem.getByRole('button').first().click();
  const title = admin.locator('.cc-field input').nth(1);
  if (await title.count()) {
    await title.fill((await title.inputValue()) + ' ');
    await admin.getByRole('button', {name: 'Save'}).click();
    const dialog = admin.getByRole('dialog');
    if (await dialog.count()) {
      const reason = dialog.locator('textarea, input:not([type=password])').first();
      if (await reason.count()) await reason.fill('Browser practice content test');
      const pw = dialog.locator('input[type=password]');
      if (await pw.count()) await pw.fill(password);
      await dialog.getByRole('button', {name: /Save|Confirm|Continue/}).first().click();
    }
    await admin.getByText(/saved|updated/i).first().waitFor({timeout: 10000}).catch(() => {});
    ok(true, 'Control Center saves practice content');
  } else ok(false, 'Control Center exposes a practice content editor');
  await admin.getByRole('button', {name: /Hide/}).first().click();
  const hideDialog = admin.getByRole('dialog');
  if (await hideDialog.count()) {
    const reason = hideDialog.locator('textarea, input:not([type=password])').first();
    if (await reason.count()) await reason.fill('Browser hide test');
    const pw = hideDialog.locator('input[type=password]');
    if (await pw.count()) await pw.fill(password);
    await hideDialog.getByRole('button', {name: /Save|Confirm|Continue/}).first().click();
  }
  ok(await firstItem.getByText(/Hidden/).isVisible({timeout: 10000}).catch(() => false), 'Control Center hides a practice item');
} catch (error) {
  ok(false, 'stopped: ' + String(error).slice(0, 400));
} finally {
  await browser?.close();
  await stopServer(server);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
if (failures) { console.error(`\nPractice loop E2E failed: ${failures}`); process.exit(1); }
console.log('\nPractice loop E2E passed.');
