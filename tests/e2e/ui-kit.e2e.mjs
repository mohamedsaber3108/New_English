// SHC-2 UI kit in a real browser, in a right-to-left page: Button (colours in both themes, focus ring, loading), Dialog (focus
// goes in, Tab and Shift+Tab stay inside, Esc and the backdrop close it, focus returns, close button at the inline-end),
// Tabs (arrow keys follow the eye in right-to-left, Home and End, roving tabindex), Select (label, keyboard, error), Toast
// (live regions, time out, pause while hovered, dismiss, at most 5). The test page is built from tests/e2e/ui-kit-harness/ into
// a temporary folder. Needs Chrome/Edge (or CHROME_PATH); skips with a message when none is found.
import {mkdtemp, rm, access, readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {chromium} from 'playwright-core';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CANDIDATES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean);
let exe = null; for (const p of CANDIDATES) { try { await access(p); exe = p; break; } catch {} }
if (!exe) { console.log('ui-kit.e2e: no Chrome/Edge found (set CHROME_PATH) - skipping. CI sets CHROME_PATH, so this test runs there.'); process.exit(0); }

const out = await mkdtemp(join(tmpdir(), 'usam-ui-kit-'));
let server, browser;
try {
  await build({configFile: false, root: fileURLToPath(new URL('./ui-kit-harness/', import.meta.url)), base: './', plugins: [react()], logLevel: 'silent', build: {outDir: out, emptyOutDir: true}});
  const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
  server = createServer(async (req, res) => {
    const path = req.url === '/' ? '/index.html' : req.url.split('?')[0];
    if (path === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    try { const body = await readFile(join(out, path)); res.writeHead(200, {'Content-Type': TYPES[extname(path)] || 'application/octet-stream'}); res.end(body); } catch { res.writeHead(404); res.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({executablePath: exe, headless: true});
  const page = await (await browser.newContext({viewport: {width: 1000, height: 800}})).newPage();
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('#b-primary');
  const css = (sel, prop) => page.$eval(sel, (el, p) => getComputedStyle(el)[p], prop);
  const active = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('role') || document.activeElement?.tagName);
  const insideDialog = () => page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));

  console.log('-- page and Button');
  ok(await page.evaluate(() => getComputedStyle(document.documentElement).direction === 'rtl' && document.documentElement.lang === 'ar'), 'the test page is right to left, Arabic');
  ok(await css('#b-primary', 'backgroundColor') === 'rgb(143, 214, 194)' && await css('#b-primary', 'color') === 'rgb(13, 41, 37)', 'primary Button, dark theme: accent background (#8fd6c2), surface-colour text');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await sleep(500); // let the 160 ms colour transition finish before reading computed colours
  ok(await css('#b-primary', 'backgroundColor') === 'rgb(8, 124, 101)' && await css('#b-primary', 'color') === 'rgb(255, 255, 255)', 'primary Button, light theme: accent background (#087c65), white text');
  ok(await css('#b-danger', 'color') === 'rgb(181, 87, 70)', 'danger Button, light theme: the danger role (#b55746)');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await sleep(500);
  await page.focus('body'); await page.keyboard.press('Tab');
  ok(await active() === 'b-primary' && await css('#b-primary', 'outlineColor') === 'rgb(141, 229, 185)' && await css('#b-primary', 'outlineWidth') === '2px' && await css('#b-primary', 'outlineStyle') === 'solid', 'keyboard focus shows a 2px ring in the focus role (#8de5b9)');
  // the same focus ring in the LIGHT theme is the darker light focus role (#087c65, over 4.4:1 on every light surface)
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await sleep(300);
  ok(await active() === 'b-primary' && await css('#b-primary', 'outlineColor') === 'rgb(8, 124, 101)' && await css('#b-primary', 'outlineWidth') === '2px', 'keyboard focus in the LIGHT theme: a 2px ring in the darker light focus role (#087c65), not the pale #8de5b9');
  ok(await page.evaluate(() => { const lum = rgb => { const c = rgb.match(/\d+/g).slice(0, 3).map(n => n / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }; const ring = lum(getComputedStyle(document.getElementById('b-primary')).outlineColor), page = lum(getComputedStyle(document.querySelector('main')).backgroundColor); return (Math.max(ring, page) + 0.05) / (Math.min(ring, page) + 0.05) >= 3; }), 'the light ring has at least 3:1 against the page behind it (measured in the browser)');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await sleep(300);
  await page.focus('#b-load'); await page.keyboard.press('Enter');
  ok(await active() === 'b-load' && await page.$eval('#b-load', b => !b.disabled && b.getAttribute('aria-disabled') === 'true' && b.getAttribute('aria-busy') === 'true'), 'a loading Button keeps keyboard focus (it is aria-disabled and aria-busy, not disabled)');
  await page.keyboard.press('Enter'); await page.keyboard.press('Space'); await page.click('#b-load', {force: true}); // force: Playwright waits for "enabled" and treats aria-disabled as not enabled
  ok(await page.textContent('#load-clicks') === '1' && await active() === 'b-load', 'more clicks, Enter and Space on a loading Button do nothing (the handler ran once) and focus stays');

  console.log('-- Dialog');
  await page.focus('#open-dialog'); await page.keyboard.press('Enter');
  await page.waitForSelector('[role=dialog]');
  ok(await page.$eval('[role=dialog]', d => d.getAttribute('aria-modal') === 'true' && document.getElementById(d.getAttribute('aria-labelledby')).textContent === 'تأكيد الحذف' && document.getElementById(d.getAttribute('aria-describedby')).textContent.includes('التراجع')), 'role=dialog, aria-modal, named by its title and described by its text');
  ok(await active() === 'd-reason' && await page.evaluate(() => document.body.style.overflow === 'hidden'), 'focus moved to the data-autofocus field, and the page behind does not scroll');
  const order = [], stayed = []; for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => { const e = document.activeElement; return e.id || (e.classList.contains('usam-dialog-close') ? 'close' : e.tagName); })); stayed.push(await insideDialog()); }
  ok(order.join() === 'd-link,d-cancel,d-ok,close,d-reason,d-link,d-cancel,d-ok,close' && stayed.every(Boolean), `Tab goes round the 5 controls (and round again) and never leaves the dialog: ${order.join(' > ')}`);
  const rtl = await page.evaluate(() => { const c = document.querySelector('.usam-dialog-close').getBoundingClientRect(), t = document.querySelector('.usam-dialog-title').getBoundingClientRect(); return c.left < t.left; });
  ok(rtl, 'the close button is at the inline-end: on the LEFT of the title in right-to-left');
  await page.focus('.usam-dialog-close'); await page.keyboard.press('Shift+Tab');
  ok(await active() === 'd-ok' && await insideDialog(), 'Shift+Tab from the first control wraps to the last one');
  await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement.classList.contains('usam-dialog-close')), 'Tab from the last control wraps to the first (the close button)');
  await page.focus('#d-reason'); await page.keyboard.press('Escape');
  await page.waitForSelector('[role=dialog]', {state: 'detached'});
  ok(await active() === 'open-dialog' && await page.evaluate(() => document.body.style.overflow !== 'hidden') && await page.textContent('#closed-count') === '1', 'Esc (even from inside a field) closes it, focus returns to the button that opened it, scrolling comes back');
  await page.click('#open-dialog'); await page.waitForSelector('[role=dialog]');
  await page.click('#d-reason');
  ok(await page.$('[role=dialog]') !== null, 'a click inside the dialog does not close it');
  await page.mouse.click(5, 5);
  await page.waitForSelector('[role=dialog]', {state: 'detached'});
  ok(await page.textContent('#closed-count') === '2' && await active() === 'open-dialog', 'a click on the dim backdrop closes it and focus returns');
  await page.click('#open-dialog'); await page.waitForSelector('[role=dialog]'); await page.click('#d-cancel');
  ok(await page.$('[role=dialog]') === null, 'a button inside can close it too');

  console.log('-- Tabs (right to left)');
  const tabInfo = () => page.$$eval('[role=tab]', ts => ts.map(t => ({sel: t.getAttribute('aria-selected'), idx: t.tabIndex})));
  await page.click('[role=tab] >> nth=0');
  ok(await page.getByRole('tabpanel').filter({hasText: 'لوحة الأول'}).isVisible() && !await page.getByText('لوحة الثاني').isVisible(), 'the first tab is selected and only its panel is visible');
  ok((await tabInfo()).map(t => t.idx).join() === '0,-1,-1', 'only the selected tab is in the tab order');
  await page.keyboard.press('ArrowLeft');
  ok((await tabInfo()).map(t => t.sel).join() === 'false,true,false' && await page.evaluate(() => document.activeElement.textContent) === 'الثاني' && await page.getByText('لوحة الثاني').isVisible(), 'ArrowLeft selects the NEXT tab in right-to-left (what the eye sees), moves focus and shows its panel');
  await page.keyboard.press('ArrowRight');
  ok((await tabInfo()).map(t => t.sel).join() === 'true,false,false', 'ArrowRight goes back to the previous tab');
  await page.keyboard.press('End');
  ok((await tabInfo()).map(t => t.sel).join() === 'false,false,true', 'End selects the last tab');
  await page.keyboard.press('ArrowLeft');
  ok((await tabInfo()).map(t => t.sel).join() === 'true,false,false', 'ArrowLeft after the last tab wraps to the first');
  await page.keyboard.press('Home');
  ok((await tabInfo()).map(t => t.sel).join() === 'true,false,false' && (await tabInfo()).map(t => t.idx).join() === '0,-1,-1', 'Home selects the first tab');
  ok(await page.$$eval('[role=tab]', ts => ts.every(t => document.getElementById(t.getAttribute('aria-controls'))?.getAttribute('aria-labelledby') === t.id)), 'every tab and panel point at each other');
  // browser shortcuts: with Alt, Ctrl or Meta held the tabs do nothing and do not call preventDefault
  // (a listener on window runs after React's own handler, so defaultPrevented tells whether the tabs claimed the key)
  await page.evaluate(() => { window.__prevented = []; window.addEventListener('keydown', e => { if (e.altKey || e.ctrlKey || e.metaKey) window.__prevented.push(e.defaultPrevented); }, false); });
  for (const combo of ['Alt+ArrowLeft', 'Alt+ArrowRight', 'Control+End', 'Control+ArrowLeft', 'Meta+ArrowLeft', 'Meta+End']) await page.keyboard.press(combo);
  ok((await tabInfo()).map(t => t.sel).join() === 'true,false,false' && (await page.evaluate(() => window.__prevented)).every(p => p === false), 'Alt, Ctrl and Meta with the arrow keys or End change nothing in the tabs and are not prevented (the browser keeps its shortcut)');
  await page.keyboard.press('ArrowLeft');
  ok((await tabInfo()).map(t => t.sel).join() === 'false,true,false', 'a plain arrow key still works afterwards');
  await page.keyboard.press('Home');

  console.log('-- Select');
  await page.getByLabel('المستوى').focus();
  ok(await page.evaluate(() => document.activeElement.tagName === 'SELECT') && await page.getByLabel('المستوى').evaluate(s => s.getAttribute('aria-describedby') !== null && document.getElementById(s.getAttribute('aria-describedby')).textContent === 'اختر مستواك'), 'the label finds the select, and the hint is its description');
  await page.keyboard.press('ArrowDown');
  ok(await page.textContent('#level-out') === 'a2', 'the keyboard changes the value (ArrowDown: a1 to a2)');
  const bad = page.getByLabel('اللغة');
  ok(await bad.evaluate(s => s.getAttribute('aria-invalid') === 'true' && s.value === '') && await page.getByRole('alert').filter({hasText: 'مطلوب'}).isVisible(), 'a select with an error is aria-invalid, starts on the placeholder, and the error is an alert');

  console.log('-- Toast');
  const toasts = sel => page.$$eval(sel + ' .usam-toast', t => t.map(x => x.textContent));
  await page.click('#t-info');
  ok((await toasts('[role=status]')).join().includes('تم الحفظ') && (await toasts('[role=alert]')).length === 0, 'a success toast appears in the polite status region (not in the alert region)');
  await page.waitForSelector('[role=status] .usam-toast', {state: 'detached', timeout: 4000});
  ok(true, 'it goes away by itself after its time');
  await page.click('#t-info');
  await page.hover('[role=status] .usam-toast'); await sleep(2200);
  ok((await toasts('[role=status]')).length === 1, 'while the pointer is over a toast it stays (its time is paused)');
  await page.mouse.move(900, 700);
  await page.waitForSelector('[role=status] .usam-toast', {state: 'detached', timeout: 4000});
  ok(true, 'it goes away once the pointer leaves');
  // hover and focus are two separate reasons to pause: leaving with the mouse must not restart the timer while focus is still inside
  await page.click('#t-info');
  await page.hover('[role=status] .usam-toast');
  await page.focus('[role=status] .usam-toast-close');
  await page.mouse.move(900, 700); await sleep(2400);
  ok((await toasts('[role=status]')).length === 1, 'pointer left but focus is still inside the toast: it stays (the two reasons are tracked separately)');
  await page.focus('#t-info');
  await page.waitForSelector('[role=status] .usam-toast', {state: 'detached', timeout: 4000});
  ok(true, 'once focus leaves as well, it goes away');
  await page.click('#t-info');
  await page.focus('[role=status] .usam-toast-close'); await page.hover('[role=status] .usam-toast'); await page.focus('#t-info'); await sleep(2400);
  ok((await toasts('[role=status]')).length === 1, 'focus left but the pointer is still over the toast: it stays');
  await page.mouse.move(900, 700);
  await page.waitForSelector('[role=status] .usam-toast', {state: 'detached', timeout: 4000});
  ok(true, 'once the pointer leaves too, it goes away');
  await page.click('#t-error');
  ok((await toasts('[role=alert]')).join().includes('فشل الحفظ') && (await toasts('[role=status]')).length === 0, 'an error toast appears in the assertive alert region');
  await sleep(1500);
  ok((await toasts('[role=alert]')).length === 1, 'a toast with duration 0 stays until it is dismissed');
  await page.click('[role=alert] .usam-toast-close');
  ok((await toasts('[role=alert]')).length === 0, 'the dismiss button removes it');
  await page.click('#t-many');
  const many = await toasts('[role=status]');
  ok(many.length === 5 && many[0].includes('رسالة 3') && many[4].includes('رسالة 7'), 'at most 5 toasts are shown; the oldest go first');
  // errors are not pushed out by newer ordinary toasts: three errors in, and only the oldest ordinary ones make room
  for (let i = 0; i < 3; i++) await page.click('#t-error');
  const afterErrors = [await toasts('[role=alert]'), await toasts('[role=status]')];
  ok(afterErrors[0].length === 3 && afterErrors[1].length === 2 && afterErrors[1][0].includes('رسالة 6') && afterErrors[1][1].includes('رسالة 7'), 'three errors added to a full stack: the 3 OLDEST ordinary toasts are removed (3, 4, 5), nothing else');
  for (let i = 0; i < 3; i++) await page.click('#t-error');
  ok((await toasts('[role=alert]')).length === 5 && (await toasts('[role=status]')).length === 0, 'with 5 errors and no ordinary toast left, the stack is 5 errors (an error is removed only when all older ones are errors)');
  ok(await page.$eval('.usam-toasts', el => { const r = el.getBoundingClientRect(); return r.left < 100; }), 'the toast stack sits at the inline-end: bottom-left in right-to-left');

  ok(errors.length === 0, `no browser console or page errors (${errors.length}${errors.length ? ': ' + errors[0] : ''})`);

  // reduced motion: in a browser that asks for it, the dialog animation and the button transition are (near) zero
  const calm = await (await browser.newContext({viewport: {width: 1000, height: 800}, reducedMotion: 'reduce'})).newPage();
  await calm.goto(url);
  await calm.click('#open-dialog'); await calm.waitForSelector('[role=dialog]');
  const sec = v => Math.max(...v.split(',').map(s => parseFloat(s) * (s.trim().endsWith('ms') ? 0.001 : 1)));
  const calmTimes = await calm.evaluate(() => { const d = getComputedStyle(document.querySelector('[role=dialog]')), b = getComputedStyle(document.querySelector('#open-dialog')); return {dialog: d.animationDuration, button: b.transitionDuration, token: getComputedStyle(document.documentElement).getPropertyValue('--usam-motion-duration-dialog').trim()}; });
  ok(calm && sec(calmTimes.dialog) <= 0.00001 && sec(calmTimes.button) <= 0.00001 && sec(calmTimes.token) <= 0.00001, `prefers-reduced-motion: the dialog animation and the button transition are 0.01ms or less (dialog ${calmTimes.dialog}, button ${calmTimes.button}, token ${calmTimes.token})`);
  await calm.context().close();
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally { if (browser) await browser.close(); if (server) server.close(); await rm(out, {recursive: true, force: true}); }

if (failures) { console.error(`\nUI kit e2e FAILED (${failures}).`); process.exit(1); }
console.log('\nUI kit e2e passed.');
