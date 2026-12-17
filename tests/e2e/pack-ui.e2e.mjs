// The screens added in packs 13 to 16, driven in a real browser: friends and duels, classes (teacher and learner),
// A/B experiments in the Control Center, and the visual scene editor. Until now these were only checked by unit tests
// and by rendering to HTML. Needs `npm run build:app` and Chrome/Edge (or CHROME_PATH).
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
const RUN = 'pui' + Date.now();
const PW = 'Pack-ui-pass-' + randomBytes(6).toString('hex');
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('pack-ui.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(process.env.CI ? 1 : 0); }
try { await access('dist/index.html'); } catch { console.error('pack-ui.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-packui-'));
const people = {owner: `owner-${RUN}@example.com`, teacher: `tara-${RUN}@example.com`, gina: `gina-${RUN}@example.com`, hank: `hank-${RUN}@example.com`, sana: `sana-${RUN}@example.com`};
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), PGLITE_DATA_DIR: join(dir, 'pglite'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '5000',
  AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), ACCESS_ENFORCEMENT: 'open', TEACHER_MODE: 'on', TEACHER_EMAILS: people.teacher, VITE_STATIC_PREVIEW: ''};
const run = (args, extra = {}) => new Promise(res => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: ['ignore', 'pipe', 'pipe']}); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('exit', c => res({c, o})); });

let server, browser;
try {
  // Accounts first (the embedded database allows one process at a time), then the server.
  const seeded = await run(['tests/e2e/seed-pack-ui.mjs'], {SEED_PASSWORD: PW, SEED_USERS: JSON.stringify([{name: 'Tara Teacher', email: people.teacher}, {name: 'Gina Green', email: people.gina}, {name: 'Hank Hill', email: people.hank}, {name: 'Sana Student', email: people.sana}])});
  ok(seeded.c === 0, 'verified test accounts seeded ' + (seeded.c === 0 ? '' : seeded.o.slice(0, 200)));
  ok((await run(['scripts/create-admin.mjs', '--email', people.owner, '--name', 'Omar Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW})).c === 0, 'owner account created');
  const port = await freePort(), o = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  browser = await chromium.launch({executablePath: exe, headless: true});
  const errors = [];
  const open = async (email, role) => {
    const ctx = await browser.newContext({viewport: {width: 1366, height: 1000}, reducedMotion: 'reduce'});
    await ctx.addInitScript(() => { try { localStorage.setItem('usam.language.consent', JSON.stringify({v: 1, policy: '2026-12-04', necessary: true, analytics: false})); localStorage.setItem('usam.language.profile', JSON.stringify({name: 'E2E', level: 'A2', assessmentDone: true})); } catch {} });
    if (role === 'learner') { const r = await ctx.request.post(o + '/api/customer/login', {data: {email, password: PW}}); if (!r.ok()) throw new Error('learner sign-in failed for ' + email + ': ' + r.status()); }
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('dialog', d => d.accept());
    return {ctx, page};
  };
  const learnerCode = async (page, hash) => { await page.goto(o + hash); };

  // ---------------------------------------------------------------- friends and duels
  console.log('-- friends and duels');
  const gina = await open(people.gina, 'learner'), hank = await open(people.hank, 'learner');
  await learnerCode(gina.page, '/#friends');
  await gina.page.getByRole('heading', {name: 'Learn with a friend'}).waitFor({timeout: 15000});
  const code = (await gina.page.locator('.friends-code-row code').innerText()).trim();
  ok(/^[A-Z2-9]{8}$/.test(code), `a learner sees their own friend code (${code})`);
  await learnerCode(hank.page, '/#friends');
  await hank.page.getByLabel('Friend code').waitFor({timeout: 15000});
  await hank.page.getByLabel('Friend code').fill(code);
  await hank.page.getByRole('button', {name: 'Send request'}).click();
  await hank.page.getByText(/Friend request sent to Gina G\./).waitFor({timeout: 10000});
  ok(await hank.page.getByText('Waiting for').isVisible() && !(await hank.page.locator('main').innerText()).includes('Gina Green'), 'a friend request by code is sent and shows only a short name');
  await gina.page.getByRole('button', {name: /Refresh/}).click();
  await gina.page.getByRole('button', {name: 'Accept Hank H.'}).click();
  await gina.page.getByText('Hank H.').first().waitFor({timeout: 10000});
  await gina.page.getByRole('button', {name: 'Duel', exact: true}).click();
  await gina.page.getByText('You vs Hank H.').waitFor({timeout: 10000});
  ok(await gina.page.getByRole('img', {name: /You 0 XP, Hank H\. 0 XP/}).isVisible(), 'after accepting, a seven-day duel starts at 0 to 0');
  const bodyText = await gina.page.locator('main').innerText();
  ok(!bodyText.includes('@example.com') && !bodyText.includes('Hank Hill'), 'the page shows no email and no full name');
  await hank.page.getByRole('button', {name: /Refresh/}).click();
  await hank.page.getByText('You vs Gina G.').waitFor({timeout: 10000});
  ok(await hank.page.getByRole('img', {name: /You 0 XP, Gina G\. 0 XP/}).isVisible(), 'the other learner sees the same duel');

  // ---------------------------------------------------------------- classes
  console.log('-- classes');
  const tara = await open(people.teacher, 'learner'), sana = await open(people.sana, 'learner');
  await tara.page.goto(o + '/#classes');
  await tara.page.getByLabel('Class name').fill('Evening Group');
  await tara.page.getByRole('button', {name: /Create class/}).click();
  const cls = tara.page.getByRole('region', {name: 'Class Evening Group'}).or(tara.page.locator('section[aria-label="Class Evening Group"]')).first();
  await cls.waitFor({timeout: 10000});
  const classCode = (await cls.locator('code[aria-label="Class code"]').innerText()).trim();
  ok(/^[A-Z2-9]{8}$/.test(classCode), `the teacher gets a class code (${classCode})`);
  await cls.getByLabel('Title', {exact: true}).fill('Order a coffee');
  await cls.getByRole('button', {name: /Add assignment/}).click();
  await cls.getByText('Order a coffee').first().waitFor({timeout: 10000});
  ok(/0\/0 done/.test(await cls.innerText()), 'the teacher adds an assignment (no one has finished it yet)');
  await sana.page.goto(o + '/#classes');
  await sana.page.getByLabel('Class code').waitFor({timeout: 15000}); // the learner view has rendered (the join form is always there)
  const notTeacher = await sana.page.getByRole('heading', {name: 'Your classes'}).count();
  ok(notTeacher === 0 && await sana.page.getByLabel('Class name').count() === 0, 'a learner who is not on the teacher list does not see the teacher tools');
  await sana.page.getByLabel('Class code').fill(classCode);
  await sana.page.getByRole('button', {name: 'Join', exact: true}).click();
  const mine = sana.page.locator('section[aria-label="Class Evening Group"]').first();
  await mine.waitFor({timeout: 10000});
  ok(await mine.getByText('Teacher: Tara T.').isVisible() && await mine.getByText('Order a coffee').isVisible(), 'the learner joins with the code and sees the assignment and the teacher short name');
  await mine.getByRole('button', {name: 'Mark Order a coffee done'}).click();
  await mine.getByText('Done ✓').waitFor({timeout: 10000});
  await tara.page.reload();
  const tc = tara.page.locator('section[aria-label="Class Evening Group"]').first();
  await tc.getByRole('row', {name: /Sana S\./}).waitFor({timeout: 10000});
  const row = (await tc.getByRole('row', {name: /Sana S\./}).innerText()).replace(/\s+/g, ' ');
  ok(/Sana S\./.test(row) && /1\/1/.test(row) && !row.includes('@'), `the teacher sees the member's short name and 1/1 done (${row})`);

  // ---------------------------------------------------------------- Control Center: scene editor and experiments
  console.log('-- Control Center');
  const admin = await open(people.owner, 'admin'), ap = admin.page;
  const confirmReason = async text => { const d = ap.getByRole('dialog'); await d.waitFor({timeout: 10000}); await d.locator('textarea').fill(text); await d.getByRole('button', {name: 'Confirm'}).click(); await d.waitFor({state: 'detached', timeout: 10000}); };
  await ap.goto(o + '/#admin');
  await ap.locator('form.ad-login input[type=email]').fill(people.owner);
  await ap.locator('form.ad-login input[type=password]').fill(PW);
  await ap.locator('form.ad-login button[type=submit]').click();
  await ap.getByRole('heading', {name: 'Operations console'}).waitFor({timeout: 15000});
  await ap.locator('.ad-tabs button', {hasText: 'Control Center'}).click();
  await ap.getByRole('tab', {name: /Situations/}).click();
  await ap.getByRole('button', {name: /New scene/}).click();
  const editor = ap.getByLabel('Visual scene editor');
  await editor.waitFor({timeout: 10000});
  ok(await editor.getByText(/The server.s checks pass/).isVisible(), 'a new scene opens in the visual editor with the server checks passing');
  await editor.getByLabel('Title', {exact: true}).fill('E2E Cafe');
  await editor.getByLabel('Id (letters, digits, -)').fill('e2e-cafe');
  await editor.getByLabel('Step name').first().fill('welcome');
  await editor.getByLabel('Step name').first().press('Tab');
  await ap.locator('.se-map').getByText('welcome').first().waitFor({timeout: 5000});
  ok(/welcome \(start\)/.test(await ap.locator('.se-map').innerText()) && /help → bye/.test(await ap.locator('.se-map').innerText()), 'renaming the first step moves the start and keeps the link to the ending');
  await editor.getByRole('button', {name: 'Start', exact: true}).click();
  await editor.getByLabel('Your reply').fill('I need some help please');
  await editor.getByLabel('Your reply').press('Enter');
  await editor.getByText(/Scene finished: success/).waitFor({timeout: 10000});
  ok(/Goals reached: 1 of 1/.test(await editor.innerText()), 'Try it plays the new scene to a successful end with the real engine and reaches its goal');
  await ap.getByRole('button', {name: 'JSON', exact: true}).click();
  const json = await ap.getByLabel('Situation JSON').inputValue();
  ok(/"id": "e2e-cafe"/.test(json) && /"start": "welcome"/.test(json) && /"enabled": false/.test(json), 'the JSON view shows the same scene (a hidden draft)');
  await ap.getByRole('button', {name: /Validate & publish/}).click();
  await confirmReason('E2E check of the visual editor');
  await ap.getByText(/saved as a hidden draft/).waitFor({timeout: 10000});
  ok(await ap.locator('li', {hasText: 'E2E Cafe'}).getByText(/draft \(hidden\)/).isVisible(), 'publishing saves the scene as a hidden draft');
  const learnerList = await (await sana.ctx.request.get(o + '/api/platform/config')).json();
  ok(!learnerList.situations.some(s => s.id === 'e2e-cafe'), 'learners do not see the hidden draft');

  await ap.getByRole('tab', {name: /Experiments/}).click();
  await ap.getByLabel('Name', {exact: true}).fill('E2E speed test');
  await ap.getByLabel(/Default speaking speed/).fill('0.7');
  await ap.getByRole('button', {name: /Save draft/}).click();
  await confirmReason('E2E experiment draft');
  await ap.locator('li', {hasText: 'E2E speed test'}).getByText('draft').first().waitFor({timeout: 10000});
  await ap.getByRole('button', {name: 'Start E2E speed test'}).click();
  await confirmReason('E2E start');
  await ap.locator('li', {hasText: 'E2E speed test'}).getByText('running').first().waitFor({timeout: 10000});
  ok(/voice\.ttsRate: 0\.95 → 0\.7/.test(await ap.locator('li', {hasText: 'E2E speed test'}).innerText()), 'an experiment is created as a draft and started from the Control Center (voice.ttsRate 0.95 to 0.7)');
  const cfg = await (await sana.ctx.request.get(o + '/api/platform/config')).json();
  ok([0.95, 0.7].includes(cfg.engines.voice.ttsRate) && !JSON.stringify(cfg).includes('E2E speed test'), `a signed-in learner gets their group's value (${cfg.engines.voice.ttsRate}) and no sign of the test`);
  // The exposure is written just after the answer: ask for the results until it shows (up to 10 s), instead of guessing a delay.
  let rows = [], n = 0;
  for (let i = 0; i < 20 && n < 1; i++) {
    await ap.getByRole('button', {name: 'Results for E2E speed test'}).click();
    await ap.locator('table.cc-table tbody tr').nth(1).waitFor({timeout: 10000});
    rows = await ap.locator('table.cc-table tbody tr').allInnerTexts();
    n = rows.reduce((s, r) => s + Number(r.split(/\s+/).filter(x => /^\d+$/.test(x))[0] || 0), 0);
    if (n < 1) await sleep(500);
  }
  ok(rows.length === 2 && n === 1, `results list both groups and count the one learner who opened the app (${n})`);
  ok(await ap.getByText(/Not enough data yet/).isVisible(), 'with one learner the result says there is not enough data');
  await ap.getByRole('button', {name: 'Stop E2E speed test'}).click();
  await confirmReason('E2E stop');
  await ap.locator('li', {hasText: 'E2E speed test'}).getByText('stopped').first().waitFor({timeout: 10000});
  const after = await (await sana.ctx.request.get(o + '/api/platform/config')).json();
  ok(after.engines.voice.ttsRate === 0.95, 'after the stop the learner is back on the Control Center value');

  // ---------------------------------------------------------------- achievements the team can edit
  console.log('-- achievements');
  await ap.getByRole('tab', {name: /Achievements/}).click();
  await ap.getByLabel('Title for streak-3', {exact: true}).fill('Lift off');
  await ap.getByLabel('Target for streak-3', {exact: true}).fill('5');
  ok(await ap.getByText('Keep a 5-day streak.').isVisible(), 'the screen shows how learners will see the edited text');
  await ap.getByRole('button', {name: 'Save changes'}).click();
  await confirmReason('E2E achievement edit');
  await ap.getByText(/Learners see the new titles and targets/).waitFor({timeout: 10000});
  const meNow = await (await sana.ctx.request.get(o + '/api/platform/me')).json();
  const edited = meNow.achievements.find(a => a.id === 'streak-3');
  ok(edited && edited.title === 'Lift off' && edited.desc === 'Keep a 5-day streak.' && edited.target === 5 && meNow.achievements.find(a => a.id === 'streak-7').desc === 'Keep a 7-day streak.', 'a signed-in learner gets the edited title and number, and the other achievements are unchanged');
  await ap.getByRole('button', {name: 'Reset streak-3', exact: true}).click();
  await ap.getByRole('button', {name: 'Save changes'}).click();
  await confirmReason('E2E achievement reset');
  await ap.getByText(/Learners see the new titles and targets/).waitFor({timeout: 10000});
  const back = (await (await sana.ctx.request.get(o + '/api/platform/me')).json()).achievements.find(a => a.id === 'streak-3');
  ok(back.title === 'Warming up' && back.target === 3, 'resetting returns the built-in title and number');

  // ---------------------------------------------------------------- scene player: captions and keyboard only
  console.log('-- scene player');
  const sp = sana.page;
  await sp.goto(o + '/#situations');
  const card = sp.getByRole('button', {name: /Coffee|café|cafe/i}).first();
  await card.waitFor({timeout: 20000});
  await card.click();   // the one mouse click: opening the scene
  const replyBox = sp.getByRole('textbox', {name: 'Your reply'});
  await replyBox.waitFor({timeout: 20000});
  const caption = sp.getByTestId('scene-caption');
  await caption.waitFor();
  const inReplyBox = () => sp.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Your reply');
  await sp.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Your reply', null, {timeout: 10000});
  ok(true, 'when the scene opens the cursor is already in the reply box');
  const log = sp.getByRole('log', {name: 'Conversation'});
  const opening = (await caption.innerText()).trim();
  ok(/\w{3,}/.test(opening) && !/appear here/.test(opening), 'the caption shows what the partner said');
  ok(await log.getAttribute('tabindex') === '0' && /says:/.test(await log.innerText()), 'the conversation can be scrolled from the keyboard and each line says who spoke');
  const bar = sp.getByRole('progressbar', {name: 'Goals reached'});
  ok(await bar.getAttribute('aria-valuenow') === '0' && Number(await bar.getAttribute('aria-valuemax')) > 0, 'the goal bar is a real progress bar');
  // an idea, reached by walking back with Shift+Tab from the reply box
  let onIdea = false;
  for (let i = 0; i < 8 && !onIdea; i++) { await sp.keyboard.press('Shift+Tab'); onIdea = await sp.evaluate(() => /^💡/.test(document.activeElement?.textContent || '')); }
  ok(onIdea, 'the ideas can be reached with Shift+Tab from the reply box (they are buttons)');
  await sp.keyboard.press('Enter');
  ok((await replyBox.inputValue()).length > 2 && await inReplyBox(), 'Enter on an idea puts it in the reply box and the cursor goes there');
  // a mouse click on Send removes the focus (the button turns off while the partner answers); it must come back
  await replyBox.fill('Hello, a coffee please');
  await sp.getByRole('button', {name: 'Send reply'}).click();
  await sp.waitForFunction(prev => document.querySelector('[data-testid="scene-caption"]')?.textContent !== prev && document.activeElement?.getAttribute('aria-label') === 'Your reply', opening.length ? await caption.textContent() : '', {timeout: 15000});
  ok(true, 'after the partner answers the caption has changed and the cursor is back in the reply box');
  // a learner who moved to a key word while waiting keeps their place
  await replyBox.fill('Thank you');
  await sp.keyboard.press('Enter');
  const word = sp.locator('.scene-side button.s3-chip').first();
  await word.focus();
  await sp.waitForFunction(() => document.querySelectorAll('.bubble.partner').length >= 3 && !document.querySelector('.s3-typing'), null, {timeout: 15000});
  ok(await sp.evaluate(() => document.activeElement?.classList.contains('s3-chip')), 'a learner who moved to a key word while waiting is not pulled back to the reply box');
  // Esc stops the voice from anywhere, even with the cursor on a button
  await sp.evaluate(() => { window.__cancels = 0; if (globalThis.speechSynthesis) { const c = speechSynthesis.cancel.bind(speechSynthesis); speechSynthesis.cancel = () => { window.__cancels++; return c(); }; } });
  await sp.keyboard.press('Escape');
  ok(await sp.evaluate(() => !globalThis.speechSynthesis || window.__cancels >= 1) && await replyBox.count() === 1, 'Esc asks the browser to stop the voice and the scene stays open');
  // captions: names stay the same, the pressed state changes, and the choice is kept
  const capBtn = sp.getByRole('button', {name: 'Captions', exact: true});
  ok(await capBtn.getAttribute('aria-pressed') === 'true', 'the Captions button is pressed while captions are on');
  await capBtn.click();
  ok(await caption.count() === 0 && await capBtn.getAttribute('aria-pressed') === 'false' && await sp.evaluate(() => JSON.parse(localStorage.getItem('usam.scene.captions')).on === false), 'captions can be turned off and the choice is kept on the device');
  await capBtn.click();
  await sp.getByRole('button', {name: 'Large text'}).click();
  ok(await caption.evaluate(el => el.classList.contains('large')), 'captions can be made larger');
  // play to the end: the cursor moves to the result, and "Play again" brings it back to the reply box
  for (let i = 0; i < 16 && !(await sp.getByRole('heading', {name: /Scene complete|Good effort/}).count()); i++) {
    const said = () => sp.locator('.bubble.partner:not(:has(.s3-typing))').count();
    const before = await said();
    await replyBox.fill(['Hello, I would like a coffee, please.', 'Thank you very much.', 'How much is it?', 'Can I pay by card, please?', 'Have a nice day, goodbye.'][i % 5]).catch(() => {});
    await sp.keyboard.press('Enter').catch(() => {});
    await sp.waitForFunction(n => document.querySelectorAll('.bubble.partner:not(:has(.s3-typing))').length > n || document.querySelector('.scene-summary'), before, {timeout: 15000}).catch(() => {});
  }
  const heading = sp.getByRole('heading', {name: /Scene complete|Good effort/});
  await heading.waitFor({timeout: 15000});
  ok(await sp.evaluate(() => document.activeElement?.tagName === 'H3' && !!document.activeElement.closest('.scene-summary')), 'at the end of the scene the cursor moves to the result');
  await sp.getByRole('button', {name: /Play again/}).click();
  await sp.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Your reply', null, {timeout: 15000});
  ok(true, 'after Play again the cursor is in the reply box');

  // ---------------------------------------------------------------- audience builder for broadcasts
  console.log('-- audience builder');
  await ap.getByRole('tab', {name: /Broadcast/}).click();
  await ap.locator('select').filter({has: ap.locator('option[value="custom"]')}).selectOption('custom');
  await ap.getByLabel('Rule 1 value').fill('0');
  await ap.getByLabel('Rule 1 comparison').selectOption('gte');
  await ap.getByText('Audience: Days since last practice at least 0.').waitFor({timeout: 5000});
  await ap.getByRole('button', {name: 'Add a rule'}).click();
  await ap.getByLabel('Rule 2 field').selectOption('plan');
  await ap.getByLabel('Rule 2 value').selectOption('free');
  await ap.getByText('Audience: Days since last practice at least 0 and Plan is free.').waitFor({timeout: 5000});
  await ap.getByTestId('broadcast-reach').getByText(/Reaches \d+ learner/).waitFor({timeout: 10000});
  ok(true, 'a custom audience shows its plain-words description and how many learners it reaches');
  await ap.getByLabel('Rule 1 value').fill('-5');
  await ap.getByRole('alert').filter({hasText: 'whole number'}).waitFor({timeout: 5000});
  ok(await ap.getByRole('button', {name: 'Send broadcast'}).isDisabled(), 'a rule that is not valid shows an error and the send button is off');
  await ap.getByLabel('Rule 1 value').fill('30');
  await ap.getByRole('button', {name: 'Remove rule 2'}).click();
  await ap.getByText('Audience: Days since last practice at least 30.').waitFor({timeout: 5000});

  // ---------------------------------------------------------------- admin: view as the learner (read only)
  console.log('-- view as learner');
  await ap.getByRole('navigation', {name: 'Console sections'}).getByRole('button', {name: 'Learners'}).click();
  await ap.getByRole('searchbox').fill(people.sana);
  await ap.getByRole('row', {name: /Sana/}).first().click({timeout: 15000});
  await ap.getByRole('button', {name: 'View as this learner'}).click();
  const banner = ap.getByRole('status').filter({hasText: 'Read-only view of what'});
  await banner.waitFor({timeout: 15000});
  ok(/Sana/.test(await banner.innerText()) && await ap.getByRole('heading', {name: /Achievements \(\d+ of \d+\)/}).count() === 1, 'the admin sees the read-only banner and the learner\'s achievements');
  ok(await ap.getByRole('region', {name: /What .* sees \(read only\)/}).locator('button:not(:has-text("Close"))').count() === 0, 'the view has no action buttons except Close');
  await ap.getByRole('button', {name: 'Close'}).click();
  ok(await ap.getByRole('button', {name: 'View as this learner'}).count() === 1, 'Close brings back the button');

  // ---------------------------------------------------------------- leagues with promotion and demotion
  console.log('-- league');
  const board = await (await sana.ctx.request.get(o + '/api/platform/leaderboard')).json();
  ok(board.enabled === true && board.tier === 0 && board.tierName === 'Bronze' && board.topTier === false && board.moved === null && Array.isArray(board.rows), 'a new learner is in the Bronze league with no move message, on the real server and database');

  ok(!errors.length, `no page errors (${errors.join(' | ').slice(0, 300)})`);
} catch (e) { ok(false, 'unexpected error ' + (e?.stack || e)); }
finally {
  try { await browser?.close(); } catch {}
  if (server) await stopServer(server);
  await rm(dir, {recursive: true, force: true});
}
if (failures) { console.error(`\nPack UI E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nPack UI E2E passed.');
process.exit(0);