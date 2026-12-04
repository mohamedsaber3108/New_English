// SHC-2 UI kit (client/src/ui): Button, Dialog, Toast, Tabs, Select. Checked here without a browser: the keyboard rules as pure
// functions, the markup and aria roles of every component (server-rendered), and the style rules (only SHC-1 tokens, only
// logical properties). The real keyboard behaviour in a browser (focus trap, Esc, arrow keys in right-to-left) is tests/e2e/ui-kit.e2e.mjs.
import {readFile, readdir, mkdir, writeFile} from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import {tabKeyTarget, trapTabTarget, hasShortcutModifier, addToast, defaultDuration} from '../client/src/ui/keys.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const read = p => readFile(new URL(p, import.meta.url), 'utf8');

console.log('-- keyboard rules');
ok(tabKeyTarget('ArrowRight', 0, 3, 'ltr') === 1 && tabKeyTarget('ArrowLeft', 0, 3, 'ltr') === 2 && tabKeyTarget('ArrowRight', 2, 3, 'ltr') === 0, 'tabs, left to right: ArrowRight is next, ArrowLeft is previous, both wrap');
ok(tabKeyTarget('ArrowLeft', 0, 3, 'rtl') === 1 && tabKeyTarget('ArrowRight', 0, 3, 'rtl') === 2 && tabKeyTarget('ArrowLeft', 2, 3, 'rtl') === 0, 'tabs, right to left: ArrowLeft is next, ArrowRight is previous (what the eye sees), both wrap');
ok(tabKeyTarget('Home', 2, 4) === 0 && tabKeyTarget('End', 0, 4) === 3 && tabKeyTarget('Home', 2, 4, 'rtl') === 0 && tabKeyTarget('End', 0, 4, 'rtl') === 3, 'Home and End go to the first and last tab in both directions');
ok(['ArrowUp', 'ArrowDown', 'a', 'Tab', 'Enter', ' '].every(k => tabKeyTarget(k, 1, 3) === null) && tabKeyTarget('ArrowRight', 0, 0) === null && tabKeyTarget('Home', 0, 0) === null, 'other keys, and an empty list, are left alone (null)');
ok(trapTabTarget(false, 0, 3) === 1 && trapTabTarget(false, 2, 3) === 0 && trapTabTarget(true, 0, 3) === 2 && trapTabTarget(true, 2, 3) === 1, 'dialog focus trap: Tab wraps from the last to the first, Shift+Tab from the first to the last');
ok(trapTabTarget(false, -1, 3) === 0 && trapTabTarget(true, -1, 3) === 2 && trapTabTarget(false, 0, 1) === 0 && trapTabTarget(true, 0, 1) === 0 && trapTabTarget(false, 0, 0) === null, 'focus on the dialog itself enters at the first (or last) element; one element keeps focus; none gives null');

ok(hasShortcutModifier({altKey: true}) && hasShortcutModifier({ctrlKey: true}) && hasShortcutModifier({metaKey: true}) && !hasShortcutModifier({shiftKey: true}) && !hasShortcutModifier({}) && !hasShortcutModifier(null), 'Alt, Ctrl or Meta held means a browser shortcut (Shift alone does not)');
{
  const tabsSrc = await readFile(new URL('../client/src/ui/Tabs.jsx', import.meta.url), 'utf8');
  const guard = tabsSrc.indexOf('hasShortcutModifier(e)'), handler = tabsSrc.indexOf('tabKeyTarget(e.key'), prevent = tabsSrc.indexOf('e.preventDefault()');
  ok(guard > 0 && guard < handler && guard < prevent && /if \(hasShortcutModifier\(e\)\) return;/.test(tabsSrc), 'Tabs: the shortcut guard returns first, before the key is read and before preventDefault, so Alt+Left, Ctrl+Home and Cmd+Arrow still reach the browser');
}
{
  const err = id => ({id, kind: 'error'}), info = id => ({id, kind: 'info'});
  const ids = list => list.map(t => t.id).join();
  ok(ids(addToast([info(1), info(2)], info(3), 5)) === '1,2,3', 'toasts: under the limit nothing is removed');
  ok(ids(addToast([info(1), info(2), info(3), info(4), info(5)], info(6), 5)) === '2,3,4,5,6', 'toasts: over the limit the oldest goes');
  ok(ids(addToast([err(1), info(2), info(3), info(4), info(5)], info(6), 5)) === '1,3,4,5,6', 'toasts: the oldest NON-error goes first, so an older error stays');
  ok(ids(addToast([err(1), err(2), err(3), info(4), info(5)], err(6), 5)) === '1,2,3,5,6' && ids(addToast([err(1), err(2), err(3), err(4), err(5)], err(6), 5)) === '2,3,4,5,6', 'toasts: errors are removed only when every older toast is an error (then the oldest error)');
  ok(ids(addToast([err(1), err(2), err(3), err(4), err(5)], info(6), 5)) === '2,3,4,5,6' && addToast([err(1), err(2), err(3), err(4), err(5)], info(6), 5).at(-1).id === 6, 'toasts: the toast just added is never the one removed');
  const before = [info(1)], after = addToast(before, info(2)); ok(before.length === 1 && after.length === 2, 'toasts: the list given is not changed');
  ok(defaultDuration('error') === 0 && defaultDuration('info') === 6000 && defaultDuration('success') === 6000, 'toasts: an error stays until dismissed by default (0); info and success last 6 seconds');
}

console.log('-- the components (markup and roles)');
// compile the JSX files with the same transform Vite uses and load them from a folder inside node_modules (so react resolves)
const SRC = new URL('../client/src/ui/', import.meta.url), OUT = new URL('../node_modules/.usam-ui-test/', import.meta.url);
await mkdir(OUT, {recursive: true});
for (const f of (await readdir(SRC)).filter(f => /\.(jsx|js)$/.test(f) && f !== 'index.js')) {
  const code = await readFile(new URL(f, SRC), 'utf8');
  const out = f.endsWith('.jsx') ? (await transformWithEsbuild(code, f, {loader: 'jsx', jsx: 'automatic', format: 'esm'})).code : code;
  // the compiled files sit next to each other as .mjs, so point their relative imports at the .mjs names
  await writeFile(new URL(f.replace(/\.(jsx|js)$/, '.mjs'), OUT), out.replace(/\.\/(\w+)\.(jsx|js)(?=["'])/g, './$1.mjs'));
}
const load = n => import(new URL(n + '.mjs', OUT).href);
const React = (await import('react')).default, {renderToStaticMarkup: html} = await import('react-dom/server');
const {Button} = await load('Button'), {Select} = await load('Select'), {Tabs} = await load('Tabs'), {Dialog} = await load('Dialog'), {ToastProvider, useToast} = await load('Toast');
const h = React.createElement;
{
  const b = html(h(Button, {variant: 'primary'}, 'Save'));
  ok(/<button[^>]*type="button"/.test(b) && /usam-btn-primary/.test(b) && /usam-btn-md/.test(b) && />Save</.test(b), 'Button: a real button, type=button by default, primary variant, label inside');
  ok(/type="submit"/.test(html(h(Button, {type: 'submit'}, 'Go'))) && /usam-btn-secondary/.test(html(h(Button, {variant: 'nonsense'}, 'x'))), 'Button: type=submit when asked; an unknown variant falls back to secondary');
  const l = html(h(Button, {loading: true}, 'Save'));
  ok(/aria-disabled="true"/.test(l) && /aria-busy="true"/.test(l) && !/\sdisabled=""/.test(l) && !/aria-busy|aria-disabled/.test(b) && /\sdisabled=""/.test(html(h(Button, {disabled: true}, 'x'))) && !/aria-disabled/.test(html(h(Button, {disabled: true}, 'x'))), 'Button: loading sets aria-disabled and aria-busy but NOT disabled (so it keeps focus); a disabled button is really disabled; a normal one has neither');
  {
    // a loading button swallows the click (no onClick, default prevented); a normal one calls onClick. Rendered element props are read directly.
    const calls = [], tree = props => Button.render(props, null);
    const prevented = []; const ev = () => ({preventDefault() { prevented.push(1); }});
    tree({loading: true, onClick: () => calls.push('loading')}, null).props.onClick(ev());
    tree({onClick: () => calls.push('normal')}, null).props.onClick(ev());
    ok(calls.join() === 'normal' && prevented.length === 1, 'Button: a click on a loading button does not call onClick and is default-prevented (a submit button sends nothing); a normal click calls onClick');
  }
  ok(/<span class="usam-btn-icon" aria-hidden="true">/.test(html(h(Button, {icon: h('i')}, 'x'))), 'Button: an icon is hidden from screen readers');
}
{
  const s = html(h(Select, {label: 'Level', options: [{value: 'a1', label: 'A1'}, {value: 'a2', label: 'A2', disabled: true}], placeholder: 'Choose', hint: 'Pick one', error: 'Required', defaultValue: ''}));
  const id = s.match(/<select[^>]*\sid="([^"]+)"/)?.[1];
  ok(id && new RegExp(`<label[^>]*for="${id}"`).test(s) && />Level</.test(s), 'Select: the visible label is tied to the select (for / id)');
  ok(/aria-invalid="true"/.test(s) && new RegExp(`aria-describedby="${id}-hint ${id}-error"`).test(s) && new RegExp(`id="${id}-error"[^>]*role="alert"|role="alert"[^>]*id="${id}-error"`).test(s), 'Select: an error sets aria-invalid, is announced (role=alert) and, with the hint, is in aria-describedby');
  ok(/<option value="" disabled="" hidden=""[^>]*>Choose<\/option>/.test(s) && /<option value="a2" disabled="">A2<\/option>/.test(s), 'Select: a placeholder option and a disabled option');
  ok(!/aria-invalid|aria-describedby/.test(html(h(Select, {label: 'x', options: []}))), 'Select: no error and no hint means no aria-invalid and no aria-describedby');
}
{
  const tabs = [{id: 'a', label: 'One', panel: 'Panel one'}, {id: 'b', label: 'Two', panel: 'Panel two'}, {id: 'c', label: 'Three', panel: 'Panel three'}];
  const t = html(h(Tabs, {tabs, value: 'b', onChange() {}, label: 'Sections', dir: 'rtl'}));
  ok(/role="tablist"[^>]*aria-label="Sections"|aria-label="Sections"[^>]*role="tablist"/.test(t) && (t.match(/role="tab"/g) || []).length === 3 && (t.match(/role="tabpanel"/g) || []).length === 3 && /dir="rtl"/.test(t), 'Tabs: a labelled tablist, 3 tabs, 3 tabpanels, direction set');
  ok((t.match(/aria-selected="true"/g) || []).length === 1 && /id="[^"]*-tab-b"[^>]*aria-selected="true"|aria-selected="true"[^>]*id="[^"]*-tab-b"/.test(t), 'Tabs: exactly one tab is selected (the value)');
  ok((t.match(/tabindex="0"/g) || []).length === 4 && (t.match(/tabindex="-1"/g) || []).length === 2, 'Tabs: only the selected tab is in the tab order (roving tabindex); the 3 panels are focusable');
  const pairs = [...t.matchAll(/id="([^"]+-tab-(\w))"[^>]*aria-controls="([^"]+)"/g)];
  ok(pairs.length === 3 && pairs.every(([, tabId, k, panelId]) => new RegExp(`id="${panelId}"[^>]*aria-labelledby="${tabId}"`).test(t) && panelId.endsWith('-panel-' + k)), 'Tabs: every tab points at its panel (aria-controls) and every panel back at its tab (aria-labelledby)');
  ok((t.match(/<div[^>]*role="tabpanel"[^>]*hidden=""/g) || []).length === 2 && !/<div[^>]*id="[^"]*-panel-b"[^>]*hidden/.test(t), 'Tabs: the 2 other panels are hidden, the selected one is not');
}
{
  const open = html(h(Dialog, {open: true, title: 'Delete it?', description: 'This cannot be undone.', actions: h('button', null, 'OK'), onClose() {}, dir: 'rtl'}, h('p', null, 'Body')));
  const titleId = open.match(/<h2 id="([^"]+)"/)?.[1], descId = open.match(/<p id="([^"]+)" class="usam-dialog-desc"/)?.[1];
  ok(/role="dialog"/.test(open) && /aria-modal="true"/.test(open) && titleId && new RegExp(`aria-labelledby="${titleId}"`).test(open) && descId && new RegExp(`aria-describedby="${descId}"`).test(open), 'Dialog: role=dialog, aria-modal, named by its title and described by its description');
  ok(/tabindex="-1"/.test(open) && /dir="rtl"/.test(open) && /<button type="button" class="usam-dialog-close" aria-label="إغلاق">/.test(open) && /Body/.test(open) && /usam-dialog-actions/.test(open), 'Dialog: can take focus itself, has a direction, a labelled close button (Arabic by default), the body and the actions');
  ok(html(h(Dialog, {open: false, title: 'x', onClose() {}}, 'x')) === '' && !/aria-describedby/.test(html(h(Dialog, {open: true, title: 'T', onClose() {}}, 'x'))), 'Dialog: closed renders nothing; no description means no aria-describedby');
}
{
  function Probe() { const t = useToast(); return h('span', {'data-api': Object.keys(t).sort().join()}); }
  const tp = html(h(ToastProvider, {dir: 'rtl'}, h(Probe)));
  ok(/role="region"[^>]*aria-label="الإشعارات"/.test(tp) && /role="status"[^>]*aria-live="polite"/.test(tp) && /role="alert"[^>]*aria-live="assertive"/.test(tp), 'Toast: a labelled region with two live regions that exist from the start: status (polite) and alert (assertive)');
  ok(/data-api="clear,dismiss,show"/.test(tp), 'Toast: useToast gives show, dismiss and clear');
  let threw = false; try { html(h(Probe)); } catch { threw = true; }
  ok(threw, 'Toast: useToast outside a provider throws a clear error');
}

console.log('-- styles and files');
{
  const css = await read('../client/src/ui/ui.css'), tokens = await read('../client/src/styles/tokens.css'), motion = await read('../client/src/styles/motion-tokens.css');
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/#[0-9a-fA-F]{3,8}\b/.test(noComments), 'ui.css has no hard-coded hex colour');
  const bad = [...noComments.matchAll(/(rgba?|hsla?)\(([^)]*)\)/g)].filter(m => !(m[1] === 'rgba' && /^\s*0\s*,\s*0\s*,\s*0\s*,/.test(m[2])));
  ok(bad.length === 0, 'ui.css uses no colour function except the black backdrop and shadow (rgba(0,0,0,x)); everything else is a role');
  const used = [...new Set([...noComments.matchAll(/var\((--usam-[\w-]+)\)/g)].map(m => m[1]))];
  const defined = new Set([...(tokens + motion).matchAll(/(--usam-[\w-]+)\s*:/g)].map(m => m[1]));
  ok(used.length > 10 && used.every(v => defined.has(v)), `every token ui.css uses is defined in tokens.css or motion-tokens.css (${used.length} tokens)`);
  // reduced motion: every duration token is overridden to (near) zero under prefers-reduced-motion, and the kit has no
  // literal duration that would escape it
  const ms = v => { const m = /^([\d.]+)(ms|s)$/.exec(v.trim()); return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : NaN; };
  const motionCss = motion.replace(/\/\*[\s\S]*?\*\//g, ''), rm = motionCss.indexOf('@media (prefers-reduced-motion: reduce)');
  const durs = src => Object.fromEntries([...src.matchAll(/(--usam-motion-duration-[\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2]]));
  const base = durs(motionCss.slice(0, rm)), calm = durs(motionCss.slice(rm));
  const notCalm = Object.keys(base).filter(k => !(k in calm) || !(ms(calm[k]) <= 0.01));
  ok(rm > 0 && Object.keys(base).length >= 8 && notCalm.length === 0, `under prefers-reduced-motion every one of the ${Object.keys(base).length} duration tokens is 0.01ms or less (not: ${notCalm.join(', ') || 'none'})`);
  ok(Object.keys(base).every(k => ms(base[k]) > 0.01), 'the normal durations are real values (the reduce block is what makes them near zero)');
  const literal = [...noComments.matchAll(/(transition|animation)(-duration)?\s*:[^;]*?\b\d+(\.\d+)?m?s\b/g)].map(m => m[0]);
  ok(literal.length === 0, `ui.css animations and transitions use only the duration tokens, no literal time (${literal.join(' | ') || 'none'})`);
  ok(['--usam-color-surface', '--usam-color-text', '--usam-color-muted', '--usam-color-accent', '--usam-color-danger', '--usam-color-success', '--usam-color-focus'].every(r => used.includes(r)), 'the kit uses the surface, text, muted, accent, danger, success and focus roles');
  const sizes = [...noComments.matchAll(/font-size:\s*([^;]+);/g)].map(m => m[1].trim());
  ok(sizes.length > 8 && sizes.every(s => /^var\(--usam-text-[\w]+\)$/.test(s)), `all ${sizes.length} font sizes come from the type scale`);
  const physical = noComments.match(/(^|[\s;{])(margin|padding|border)-(left|right)\b|(^|[\s;{])(left|right)\s*:|text-align:\s*(left|right)|float:\s*(left|right)/gm) || [];
  ok(physical.length === 0, `ui.css uses logical properties only (no left, right, margin-left ...): found ${physical.length}`);
  ok(/outline:\s*2px solid var\(--usam-color-focus\)/.test(noComments) && /\.usam-tabpanel\[hidden\]/.test(noComments), 'a visible focus ring from the focus role, and hidden tab panels stay hidden');
  const files = await readdir(new URL('../client/src/ui/', import.meta.url));
  ok(['Button.jsx', 'Dialog.jsx', 'Toast.jsx', 'Tabs.jsx', 'Select.jsx', 'keys.js', 'ui.css', 'index.js'].every(f => files.includes(f)), 'the kit has Button, Dialog, Toast, Tabs, Select, keys, styles and an index');
  const idx = await read('../client/src/ui/index.js');
  ok(idx.includes("./ui.css'") && ['Button', 'Dialog', 'ToastProvider', 'useToast', 'Tabs', 'Select'].every(n => new RegExp(`\\b${n}\\b`).test(idx)), 'index.js loads the styles and exports the five components');
  // no existing screen uses it yet
  // every .js and .jsx under client/src, in subfolders too, except the kit itself; any relative import that ends at a folder called ui
  // ("./ui", "./ui/index.js", "../ui", "../../ui/Button.jsx") counts
  const walk = async dir => { const out = []; for (const e of await readdir(new URL(dir, import.meta.url), {withFileTypes: true})) { if (e.isDirectory()) { if (dir !== '../client/src/' || e.name !== 'ui') out.push(...await walk(dir + e.name + '/')); } else if (/\.(js|jsx)$/.test(e.name)) out.push(dir + e.name); } return out; };
  const src = await walk('../client/src/'), UI_IMPORT = /["'](?:\.{1,2}\/)+(?:[\w.-]+\/)*ui(?:\/[\w./-]*)?["']/;
  ok(src.length > 20 && !src.some(f => f.includes('/ui/')), `the scan covers ${src.length} files in client/src and its subfolders (the kit is left out)`);
  ok(UI_IMPORT.test('x from "./ui"') && UI_IMPORT.test("x from './ui/index.js'") && UI_IMPORT.test("x from '../ui'") && UI_IMPORT.test("x from '../../ui/Button.jsx'") && UI_IMPORT.test("x from './panels/ui/Tabs.jsx'") && !UI_IMPORT.test("x from './uikit.js'") && !UI_IMPORT.test("x from './build.js'"), 'the check recognises ./ui, ../ui, deeper and nested ui imports, and not look-alikes');
  const users = []; for (const f of src) if (UI_IMPORT.test(await read(f))) users.push(f);
  ok(users.length === 0, `no existing screen imports the kit yet${users.length ? ' - FOUND: ' + users.join(', ') : ''}`);
  const dialog = await read('../client/src/ui/Dialog.jsx');
  ok(/key === 'Escape'/.test(dialog) && /trapTabTarget/.test(dialog) && /aria-modal="true"/.test(dialog) && /returnTo/.test(dialog) && /createPortal/.test(dialog), 'Dialog source: Esc, the focus trap, aria-modal, focus return and the portal are all there');
  const doc = await read('../docs/UI_KIT.md');
  ok(/Button/.test(doc) && /Dialog/.test(doc) && /Toast/.test(doc) && /Tabs/.test(doc) && /Select/.test(doc) && /RTL|right-to-left/.test(doc) && /SHC-1/.test(doc), 'docs/UI_KIT.md covers the five components, right-to-left and the tokens');
}

if (failures) { console.error(`\nUI kit tests FAILED (${failures}).`); process.exit(1); }
console.log('\nUI kit tests passed.');
