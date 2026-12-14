// Browser end-to-end test of the operations console: real built frontend + real server + real browser.
// Requires a server-mode build (`npm run build:app`) and Chrome/Edge (or CHROME_PATH).
// Every UI action is cross-checked through the HTTP API so the test proves the UI changed real server state.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {freePort} from '../helpers.mjs';
import {totpAt} from '../../server/totp.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RUN = 'e2e' + Date.now();
const PW = 'correct-horse-battery-staple';
const CHROME = process.env.CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];

async function findBrowser() {
  for (const p of [].concat(CHROME)) { try { await access(p); return p; } catch {} }
  return null;
}
const exe = await findBrowser();
if (!exe) { console.log('admin.e2e: no Chrome/Edge found (set CHROME_PATH) — skipping browser test.'); process.exit(0); }
try { await access('dist/index.html'); } catch { console.error('admin.e2e: dist/ missing — run `npm run build:app` first.'); process.exit(1); }

const dir = await mkdtemp(join(tmpdir(), 'usam-e2e-'));
const env = {...process.env, NODE_ENV: 'test', DATABASE_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: 'e2e-audit-key-0123456789', ADMIN_MFA_KEY: 'e2e-mfa-key-0123456789abcdef', VITE_STATIC_PREVIEW: ''};
const run = (args, extra = {}) => new Promise(res => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: ['ignore', 'pipe', 'pipe']}); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); p.on('exit', c => res({c, o})); });

let server, browser;
try {
  const ownerEmail = `owner-${RUN}@example.com`, viewerEmail = `viewer-${RUN}@example.com`;
  ok((await run(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Omar Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW})).c === 0, 'bootstrap owner via CLI');
  ok((await run(['scripts/create-admin.mjs', '--email', viewerEmail, '--name', 'Vera Viewer', '--role', 'viewer'], {ADMIN_PASSWORD: PW})).c === 0, 'bootstrap viewer via CLI');
  const port = await freePort();
  server = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe']});
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(origin + '/api/health')).ok) break; } catch {} await sleep(100); }
  const api = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(origin + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let d = {}; try { d = await r.json(); } catch {} return {status: r.status, data: d, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };

  // Seed one learner with a manual-payment order, through the public API.
  const learnerEmail = `learner-${RUN}@example.com`;
  const reg = await api('/api/customer/register', {method: 'POST', body: {name: 'Laila Learner', email: learnerEmail, phone: '01000000000', password: PW}});
  const learner = reg.cookie;
  const order = (await api('/api/customer/orders', {method: 'POST', cookie: learner, body: {plan: 'essential', term: 'monthly', language: 'English'}})).data.reference;
  ok(!!order, 'seeded learner order ' + order);

  browser = await chromium.launch({executablePath: exe, headless: true});
  const ctx = await browser.newContext({viewport: {width: 1366, height: 900}, locale: 'ar-EG'});
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(String(e)));
  page.on('dialog', d => d.accept());

  // ---- sign in through the UI ----
  await page.goto(origin + '/#admin');
  await page.locator('form.ad-login input[type=email]').fill(ownerEmail);
  await page.locator('form.ad-login input[type=password]').fill('wrong-password-000');
  await page.locator('form.ad-login button[type=submit]').click();
  ok(await page.getByText('Wrong email or password.').isVisible({timeout: 8000}).catch(() => false) || await page.getByText('Wrong email or password.').waitFor({timeout: 8000}).then(() => true, () => false), 'wrong password shows an error in the UI');
  await page.locator('form.ad-login input[type=password]').fill(PW);
  await page.locator('form.ad-login button[type=submit]').click();
  await page.getByRole('heading', {name: 'Operations console'}).waitFor({timeout: 10000});
  ok(true, 'owner signs in through the login form');
  await page.locator('.ad-metric').first().waitFor({timeout: 10000});
  ok(await page.locator('.ad-metric').count() >= 8, 'overview shows operational metrics');
  ok(await page.getByText('Awaiting credentials').first().isVisible(), 'overview reports unconfigured providers as awaiting credentials');
  const tabs = await page.locator('.ad-tabs button').allInnerTexts();
  ok(tabs.length === 17, `owner sees all 17 sections, Control Center included (${tabs.length})`);

  // ---- SHC-1 focus ring in the LIGHT theme (the console can be shown in light: the page header has the theme switch) ----
  // The console sits on the page background, which is LIGHT in the light theme, but its cards, tables, palette and dialog have fixed DARK
  // fills in both themes. So the ring must be dark on the page and pale inside those panels. This measures every focusable control it
  // can reach that uses the focus role and checks the ring against the opaque background right behind it (at least 3:1).
  const FOCUS_ROLE = {pale: 'rgb(141, 229, 185)', dark: 'rgb(8, 124, 101)'};
  const lightRings = async (scope, all = false) => {
    await page.keyboard.press('Shift'); await page.keyboard.press('Shift'); // keyboard modality, so a programmatic focus() shows :focus-visible
    return page.evaluate(({scope, all, pale, dark}) => {
      const root = scope ? document.querySelector(scope) : document;
      const lum = rgb => { const c = rgb.match(/[\d.]+/g).slice(0, 3).map(n => n / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const behind = el => { for (let n = el.parentElement; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor, m = c.match(/[\d.]+/g); if (m && (m.length < 4 || Number(m[3]) > 0.9)) return c; } return 'rgb(255, 255, 255)'; };
      const out = {checked: 0, pale: 0, dark: 0, other: [], bad: []};
      for (const el of root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])')) {
        if (!(el.offsetWidth || el.offsetHeight)) continue;
        el.focus();
        const cs = getComputedStyle(el);
        if (cs.outlineStyle === 'none' || (!all && cs.outlineColor !== pale && cs.outlineColor !== dark)) continue;
        out.checked++; if (cs.outlineColor === pale) out.pale++; else if (cs.outlineColor === dark) out.dark++; else out.other.push(cs.outlineColor);
        const bg = behind(el), a = lum(cs.outlineColor), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 3) out.bad.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ring ${cs.outlineColor} on ${bg} = ${ratio.toFixed(2)}:1`);
      }
      document.activeElement?.blur?.();
      return out;
    }, {scope, all, ...FOCUS_ROLE});
  };
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.waitForTimeout(300);
  // every ring is measured (all = true), whatever its colour, so a ring from another stylesheet cannot slip past
  const ringLine = r => `${r.checked} checked: ${r.dark} dark, ${r.pale} pale, other ${[...new Set(r.other)].join(', ') || 'none'}; failing: ${r.bad.join(' | ') || 'none'}`;
  const onOverview = await lightRings('.ad-page', true);
  ok(onOverview.checked >= 8 && onOverview.dark >= 1 && onOverview.other.length === 0 && onOverview.bad.length === 0, `light theme, overview (section tabs, header buttons, cards): every ring uses the focus role and has at least 3:1 against what is behind it (${ringLine(onOverview)})`);
  await page.locator('.ad-kpi-grid').first().waitFor({timeout: 10000});
  const onKpi = await lightRings('.ad-kpi-grid', true);
  ok(onKpi.checked >= 1 && onKpi.other.length === 0 && onKpi.bad.length === 0, `light theme, KPI section: every ring uses the focus role, at least 3:1 (${ringLine(onKpi)})`);
  await page.getByRole('button', {name: /Quick search/}).focus();
  await page.keyboard.press('Control+k');
  const palLight = page.getByRole('combobox', {name: 'Search for a section or action'});
  await palLight.waitFor({timeout: 5000});
  const palRing = await palLight.evaluate(el => ({ring: getComputedStyle(el).outlineColor, width: getComputedStyle(el).outlineWidth, bg: getComputedStyle(el.closest('.ad-pal')).backgroundColor}));
  ok(palRing.ring === FOCUS_ROLE.pale && palRing.width === '3px' && palRing.bg === 'rgb(16, 46, 38)', `light theme, quick search (it is drawn outside the page root, on a dark panel): the ring is the pale #8de5b9 (${palRing.ring} on ${palRing.bg})`);
  await page.keyboard.press('Escape');
  await page.getByRole('button', {name: /Learners/}).first().click();
  await page.locator('.ad-table tbody tr').first().waitFor({timeout: 10000});
  const onTable = await lightRings('.ad-page', true);
  ok(onTable.pale >= 1 && onTable.other.length === 0 && onTable.bad.length === 0, `light theme, a table screen: rows and controls inside the dark table panel have the pale ring, every ring uses the role, none under 3:1 (${ringLine(onTable)})`);
  await page.getByRole('button', {name: /Admins & roles/}).click();
  await page.locator('.ad-matrix').first().waitFor({timeout: 10000});
  const onMatrix = await lightRings('.ad-page', true);
  ok(onMatrix.checked >= 3 && onMatrix.other.length === 0 && onMatrix.bad.length === 0, `light theme, admins and the permissions matrix: every ring uses the focus role, at least 3:1 (${ringLine(onMatrix)})`);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.waitForTimeout(300);
  // ---- ADM-14 price book: the owner sees the prices in force (from the book) and the change form ----
  await page.getByRole('button', {name: /Prices & plans/}).click();
  await page.getByRole('heading', {name: 'Price history'}).waitFor({timeout: 10000});
  ok((await page.getByText('300 EGP').count()) >= 1 && (await page.getByText('4,500 EGP').count()) >= 1 && await page.getByRole('button', {name: 'Save price'}).isVisible(), 'price book: prices from the book and the owner change form are shown');

  // ---- ADM-12 learning quality: the report loads from real (here empty) data, no error ----
  await page.getByRole('button', {name: /Learning quality/}).click();
  await page.getByRole('heading', {name: 'Placement question difficulty'}).waitFor({timeout: 10000});
  ok(await page.locator('.ad-table tbody tr').count() >= 6 && !(await page.locator('[role=alert]').count()), 'learning quality: the report loads (6 placement questions) with no error');

  // ---- ADM-20 CSV export: the section lists both downloads for the owner ----
  await page.getByRole('button', {name: /Data export/}).click();
  await page.getByRole('heading', {name: 'Data export (CSV)'}).waitFor({timeout: 10000});
  ok(await page.getByRole('button', {name: 'Download Learners (CSV)'}).isVisible() && await page.getByRole('button', {name: 'Download Orders (CSV)'}).isVisible(), 'export: the owner sees both CSV downloads');
  // ---- ADM-19 win-back: the list loads, says sending is off, and has no send button ----
  await page.getByRole('button', {name: /Win-back/}).click();
  await page.getByRole('heading', {name: 'Message text (draft)'}).waitFor({timeout: 10000});
  ok(await page.getByText('Sending is off.', {exact: false}).first().isVisible() && !(await page.getByRole('button', {name: /^send|send now|send to/i}).count()), 'win-back: the section loads, says sending is off, and has no send button');

  // ---- ADM-16 inbox: alerts load with the rule view, no error ----
  await page.getByRole('button', {name: /Alerts inbox/}).click();
  await page.getByRole('heading', {name: 'Alert rules'}).waitFor({timeout: 10000});
  ok(await page.getByText('النسخ الاحتياطي يحتاج متابعة').first().isVisible() && await page.getByRole('button', {name: 'Followed up'}).first().isVisible(), 'inbox: the backup alert (no report in the test) shows with an acknowledge button');

  // ---- ADM-18 quick search: Ctrl+K opens it, Esc closes it and focus returns; Arabic search opens a section ----
  const opener = page.getByRole('button', {name: /Quick search/});
  await opener.focus();
  await page.keyboard.press('Control+k');
  const palInput = page.getByRole('combobox', {name: 'Search for a section or action'});
  await palInput.waitFor({timeout: 5000});
  ok(await palInput.evaluate(el => el === document.activeElement), 'quick search: Ctrl+K opens it with focus in the search box');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.classList.contains('ad-pal-open'), null, {timeout: 3000}).catch(() => {});
  ok(!(await palInput.count()) && await opener.evaluate(el => el === document.activeElement) && await page.evaluate(() => !document.getElementById('root').inert), 'quick search: Esc closes it, the page is no longer inert, and focus returns to where it was');
  await page.keyboard.press('Control+k');
  await palInput.fill('التدقيق');
  await page.keyboard.press('Enter');
  await page.locator('.ad-tabs button[aria-current="page"]', {hasText: 'Audit log'}).waitFor({timeout: 5000});
  ok(!(await palInput.count()), 'quick search: typing "التدقيق" and Enter opens the audit section and closes the dialog');
  await page.waitForFunction(() => document.activeElement?.matches('.ad-tabs button[aria-current="page"]'), null, {timeout: 3000}).catch(() => {});
  ok(await page.evaluate(() => document.activeElement?.matches('.ad-tabs button[aria-current="page"]') && /Audit log/.test(document.activeElement.textContent)), 'quick search: after Enter, focus is on the opened section tab');

  // ---- orders: activate the manual payment ----
  await page.getByRole('button', {name: /Orders & subscriptions/}).click();
  await page.locator('.ad-search input').fill(learnerEmail);
  const orderRow = page.locator('.ad-table tbody tr', {hasText: order});
  await orderRow.waitFor({timeout: 10000});
  await orderRow.click();
  await page.getByRole('button', {name: 'Activate after checking the payment'}).click();
  const form = page.locator('form.ad-reason');
  await form.locator('input').first().fill('BANK-' + RUN);
  await form.locator('textarea').fill('Transfer matched in bank statement');
  await form.getByRole('button', {name: 'Confirm'}).click();
  // activation is a sensitive action: the step-up dialog asks for the password again
  const su = page.getByRole('dialog', {name: 'Confirm a sensitive action'});
  await su.waitFor({timeout: 10000});
  ok(true, 'a sensitive action opens the step-up dialog (labelled dialog)');
  // the same dialog in the LIGHT theme: admin.css makes console controls outrank `.marketing button:focus-visible`, so its
  // controls use the focus role (pale, because the dialog is a dark .x-card). Every ring is measured, whatever its colour.
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.waitForTimeout(300);
  await su.locator('input[type=password]').focus(); await page.keyboard.press('Tab'); // a real Tab: the last input was a mouse click, so Chrome would not show :focus-visible on a programmatic focus
  const suRings = await lightRings('.ad-modal', true);
  ok(suRings.checked >= 2 && suRings.pale === suRings.checked && suRings.bad.length === 0, `light theme, step-up dialog: its controls use the pale focus role on the dark card, at least 3:1 (${ringLine(suRings)})`);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await su.locator('input[type=password]').focus();
  ok(await su.locator('input[type=password]').evaluate(el => el === document.activeElement), 'focus moves into the dialog (password field)');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  ok(await su.evaluate(el => el.contains(document.activeElement)), 'focus stays inside the dialog while tabbing');
  await su.locator('input[type=password]').fill('wrong-password-000');
  await su.getByRole('button', {name: 'Confirm'}).click();
  await su.getByText('Wrong password.').waitFor({timeout: 10000});
  ok(true, 'a wrong password shows an error and keeps the dialog open');
  await su.locator('input[type=password]').fill(PW);
  await su.getByRole('button', {name: 'Confirm'}).click();
  await page.getByText('Order and subscription activated.').waitFor({timeout: 10000});
  ok(true, 'activation succeeds from the Orders screen');
  ok((await api('/api/feedback', {method: 'POST', cookie: learner, body: {text: 'Now I have access.'}})).status === 200, 'API confirms: the learner now has paid access');

  // ---- users: search, open detail, suspend ----
  await page.getByRole('button', {name: /Learners/}).click();
  await page.locator('.ad-search input').fill(learnerEmail);
  const userRow = page.locator('.ad-table tbody tr', {hasText: learnerEmail});
  await userRow.waitFor({timeout: 10000});
  ok(await page.locator('.ad-table tbody tr').count() === 1, 'search narrows the user list to one learner');
  await userRow.click();
  await page.locator('.ad-detail h2', {hasText: 'Laila Learner'}).waitFor({timeout: 10000});
  ok(await page.locator('.ad-detail').getByText(order).isVisible(), 'user detail lists the learner\'s order');
  await page.getByRole('button', {name: 'Suspend account'}).click();
  await page.locator('form.ad-reason textarea').fill('Chargeback dispute under review');
  await page.locator('form.ad-reason').getByRole('button', {name: 'Confirm'}).click();
  await page.getByText('Account suspended and sessions ended.').waitFor({timeout: 10000});
  ok(true, 'suspension succeeds from the Users screen');
  ok((await api('/api/customer/me', {cookie: learner})).status === 401, 'API confirms: the learner\'s session was ended');
  ok(await page.getByRole('button', {name: 'Reactivate account'}).isVisible(), 'detail panel now offers reactivation');

  // ---- audit: verify the chain from the UI ----
  await page.getByRole('button', {name: /Audit log/}).click();
  await page.locator('.ad-table tbody tr', {hasText: 'order_manually_activated'}).first().waitFor({timeout: 10000});
  ok(await page.locator('.ad-table tbody tr', {hasText: 'user_status_changed'}).first().isVisible(), 'audit screen lists the suspension');
  await page.getByRole('button', {name: 'Verify the log'}).click();
  await page.locator('.ad-verify-result.good').waitFor({timeout: 10000});
  ok(/Intact/.test(await page.locator('.ad-verify-result').innerText()), 'audit chain verifies from the UI');

  // ---- step-up dialog (A-1): creating an administrator needs the password again and a written reason ----
  await page.getByRole('button', {name: /Admins & roles/}).click();
  const create = page.locator('form.ad-create');
  const newEmail = `new-${RUN}@example.com`;
  const fillCreate = async () => { await create.locator('input').nth(0).fill('New Support'); await create.locator('input[type=email]').fill(newEmail); await create.locator('input[type=password]').fill(PW + '-temp'); };
  await create.waitFor({timeout: 10000});
  await fillCreate();
  await create.getByRole('button', {name: 'Create account'}).click();
  // The password was confirmed minutes ago (still valid), so the dialog only asks for the written reason.
  const dlg = page.getByRole('dialog', {name: 'Confirm a sensitive action'});
  await dlg.waitFor({timeout: 10000});
  ok(await dlg.locator('input[type=password]').count() === 0 && await dlg.locator('textarea').evaluate(el => el === document.activeElement), 'within the 5-minute window the dialog asks only for the reason and focuses it');
  await page.keyboard.press('Escape');
  await dlg.waitFor({state: 'hidden', timeout: 5000});
  ok(await page.locator('.ad-table', {hasText: newEmail}).count() === 0, 'Esc closes the dialog (no administrator was created)');
  await create.getByRole('button', {name: 'Create account'}).click();
  await dlg.waitFor({timeout: 10000});
  await dlg.locator('textarea').fill('New support agent for the team');
  await dlg.getByRole('button', {name: 'Confirm'}).click();
  await page.getByText('Administrator account created.', {exact: false}).waitFor({timeout: 10000});
  ok(true, 'the written reason completes the action');

  // ---- mobile layout ----
  await page.setViewportSize({width: 390, height: 844});
  await page.getByRole('button', {name: /Learners/}).click();
  await page.locator('.ad-table').first().waitFor({timeout: 10000});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflow <= 1, `no horizontal page overflow on a 390px phone (overflow ${overflow}px; tables scroll inside their container)`);
  await page.setViewportSize({width: 1366, height: 900});

  // ---- MFA enrollment through the security panel ----
  await page.getByRole('button', {name: /Security/}).click();
  await page.getByRole('button', {name: 'Start setup'}).click();
  await page.locator('.ad-secret').waitFor({timeout: 10000});
  const shownSecret = (await page.locator('.ad-secret').innerText()).replace(/\s+/g, '');
  ok(/^[A-Z2-7]{32}$/.test(shownSecret), 'security panel shows the setup key for the authenticator app');
  await page.locator('.ad-mfa input.ad-code').fill(totpAt(shownSecret));
  await page.getByRole('button', {name: 'Enable'}).click();
  await page.locator('.ad-codes li').first().waitFor({timeout: 10000});
  ok(await page.locator('.ad-codes li').count() === 8, 'enabling shows 8 one-time recovery codes');
  await page.getByRole('button', {name: 'I saved them, continue'}).click();
  await page.locator('.ad-mfa .ad-badge.good').first().waitFor({timeout: 10000});
  ok(true, 'security panel now reports two-factor authentication as enabled');

  // ---- sign out ----
  await page.getByRole('button', {name: /Sign out/}).click();
  await page.locator('form.ad-login').waitFor({timeout: 10000});
  ok(true, 'sign-out returns to the login form');
  await page.reload();
  await page.locator('form.ad-login').waitFor({timeout: 10000});
  ok(true, 'after reload the session is gone (cookie invalidated server-side)');

  // ---- two-step sign-in through the UI ----
  await page.locator('form.ad-login input[type=email]').fill(ownerEmail);
  await page.locator('form.ad-login input[type=password]').fill(PW);
  await page.locator('form.ad-login button[type=submit]').click();
  await page.getByRole('heading', {name: 'Two-step verification'}).waitFor({timeout: 10000});
  ok(true, 'after the password, the UI asks for the authenticator code');
  await page.locator('form.ad-login input.ad-code').fill('000000');
  await page.locator('form.ad-login button[type=submit]').click();
  await page.getByText('Wrong code.').waitFor({timeout: 10000});
  ok(true, 'a wrong code shows an error and keeps the code step');
  await page.locator('form.ad-login input.ad-code').fill(totpAt(shownSecret, Date.now() + 30000));
  await page.locator('form.ad-login button[type=submit]').click();
  await page.getByRole('heading', {name: 'Operations console'}).waitFor({timeout: 10000});
  ok(true, 'the correct code opens the console');
  await page.getByRole('button', {name: /Sign out/}).click();
  await page.locator('form.ad-login').waitFor({timeout: 10000});

  // ---- viewer: read-only UI ----
  await page.locator('form.ad-login input[type=email]').fill(viewerEmail);
  await page.locator('form.ad-login input[type=password]').fill(PW);
  await page.locator('form.ad-login button[type=submit]').click();
  await page.getByRole('heading', {name: 'Operations console'}).waitFor({timeout: 10000});
  const vtabs = await page.locator('.ad-tabs button').allInnerTexts();
  ok(!vtabs.some(t => /Admins & roles|Audit log/.test(t)), 'viewer does not see administrator or audit sections');
  await page.getByRole('button', {name: /Learners/}).click();
  await page.locator('.ad-search input').fill(learnerEmail);
  await page.locator('.ad-table tbody tr', {hasText: learnerEmail}).click();
  await page.locator('.ad-detail h2', {hasText: 'Laila Learner'}).waitFor({timeout: 10000});
  ok(await page.locator('.ad-detail .ad-actions').count() === 0, 'viewer gets no action buttons on the user detail');

  ok(consoleErrors.length === 0, `no browser console errors (${consoleErrors.length})${consoleErrors.length ? ': ' + consoleErrors.slice(0, 3).join(' | ') : ''}`);
} catch (e) {
  console.error('  FAIL: unexpected error', e.message);
  failures++;
} finally {
  try { await browser?.close(); } catch {}
  try { server?.kill(); } catch {}
  await sleep(300);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
if (failures) { console.error(`\nAdmin E2E FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin E2E passed.');
process.exit(0);
