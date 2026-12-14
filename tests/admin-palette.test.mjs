// ADM-18 command palette (client/src/palette.js + AdminPalette.jsx): entries follow what the role may open, Arabic
// search, the Ctrl+K / Cmd+K key, and the dialog's keyboard rules (Esc closes, focus returns). No new package.
import {readFile} from 'node:fs/promises';
import {ACTIONS, normalize, paletteEntries, search, isPaletteKey} from '../client/src/palette.js';
import {ADMIN_TABS} from '../client/src/adminTabs.js';
import {ROLES, can} from '../server/admin.js';
import {ADMIN_MODULES, workingModules} from '../server/modules.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

// the console's own sections (id, label, perm): the real list the console is built from (client/src/adminTabs.js)
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const TABS = ADMIN_TABS;
ok(/const TABS = ADMIN_TABS\.map\(/.test(jsx), 'the console builds its sections from the same list');
ok(TABS.length === ADMIN_MODULES.length, `the console sections were read (${TABS.length})`);
const tabsFor = role => { const mods = workingModules(ADMIN_MODULES.flatMap(m => m.routes), p => can(role, p), {env: {}}); return TABS.filter(t => [].concat(t.perm).some(p => can(role, p)) && mods.includes(t.id)); };

console.log('-- entries follow the role');
for (const role of Object.keys(ROLES)) {
  const tabs = tabsFor(role), entries = paletteEntries(tabs, ROLES[role].permissions);
  const open = new Set(tabs.map(t => t.id));
  const bad = entries.filter(e => !open.has(e.tab) || (e.kind === 'action' && ACTIONS.find(a => 'action:' + a.id === e.id).perm && !can(role, ACTIONS.find(a => 'action:' + a.id === e.id).perm)));
  ok(bad.length === 0 && entries.filter(e => e.kind === 'section').length === tabs.length, `${role}: ${tabs.length} sections and ${entries.length - tabs.length} actions, none for a section or a write it may not use`);
}
const viewer = paletteEntries(tabsFor('viewer'), ROLES.viewer.permissions).map(e => e.id);
ok(!viewer.includes('tab:admins') && !viewer.includes('tab:audit') && !viewer.includes('action:activate-payment') && !viewer.includes('action:ai-switch') && viewer.includes('action:find-learner'), 'viewer: no administrators or audit section, no payment or AI-switch action; learner search is there');
const owner = paletteEntries(tabsFor('owner'), ROLES.owner.permissions);
ok(owner.filter(e => e.kind === 'section').length === TABS.length && ACTIONS.every(a => owner.some(e => e.id === 'action:' + a.id)), 'owner: every section and every action');
ok(ACTIONS.every(a => TABS.some(t => t.id === a.tab)), 'every action opens a real section');

console.log('-- Arabic search');
ok(normalize('إيقاف الذكاءُ الاصطناعيّ') === 'ايقاف الذكاء الاصطناعي' && normalize('طلبات الموافقة') === 'طلبات الموافقه' && normalize('مستشفى') === 'مستشفي' && normalize('٣٠') === '30' && normalize('ـتـدقـيـق') === 'تدقيق', 'normalize: no diacritics or tatweel; one alef, ya and ta marbuta; Arabic digits');
const pick = (q, role = 'owner') => search(paletteEntries(tabsFor(role), ROLES[role].permissions), q).map(e => e.id);
ok(pick('تدقيق')[0] === 'tab:audit' && pick('تدقيق').includes('action:verify-audit'), '"تدقيق" finds the audit section first, then the verify action');
ok(pick('استرداد').includes('action:refund') && pick('أوقف الذكاء').includes('action:ai-switch') && pick('اوقف الذكاء').includes('action:ai-switch'), 'hamza or no hamza ("أوقف" / "اوقف") both find the AI switch; "استرداد" finds refunds');
ok(pick('الموافقة')[0] === 'tab:approvals' && pick('الموافقه')[0] === 'tab:approvals', 'ta marbuta or ha both find approvals');
ok(pick('refund').includes('action:refund') && pick('AUDIT').includes('tab:audit'), 'English keywords work too, in any case');
ok(pick('') .length === paletteEntries(tabsFor('owner'), ROLES.owner.permissions).length && pick('zzqx').length === 0, 'an empty query lists everything; no match lists nothing');
ok(!pick('استرداد', 'viewer').length && !pick('مشرف', 'support').includes('action:add-admin'), 'search never finds what the role may not use (viewer: refunds; support: add an administrator)');

console.log('-- keys and dialog');
const pc = {ctrlKey: true, key: 'k'}, mk = {metaKey: true, key: 'k'};
ok(isPaletteKey(pc, false) && !isPaletteKey(mk, false) && !isPaletteKey({...pc, metaKey: true}, false), 'Windows / Linux: Ctrl+K only (not Win+K)');
ok(isPaletteKey(mk, true) && isPaletteKey({metaKey: true, key: 'K'}, true) && !isPaletteKey(pc, true) && !isPaletteKey({...mk, ctrlKey: true}, true), 'macOS: Cmd+K only (Ctrl+K stays a text-editing key)');
ok(!isPaletteKey({key: 'k'}, false) && !isPaletteKey({...pc, altKey: true}, false) && !isPaletteKey({...pc, shiftKey: true}, false), 'plain K, Ctrl+Alt+K and Ctrl+Shift+K do not open it');
ok(isPaletteKey({ctrlKey: true, key: 'ن', code: 'KeyK'}, false) && isPaletteKey({metaKey: true, key: 'ن', code: 'KeyK'}, true), 'Arabic layout: the physical K key works (e.key is not a Latin letter)');
ok(!isPaletteKey({ctrlKey: true, key: 't', code: 'KeyK'}, false) && isPaletteKey({ctrlKey: true, key: 'k', code: 'KeyV'}, false), 'Dvorak / Colemak: the key labelled K works, the key in the K position does not');
const pal = await readFile(new URL('../client/src/AdminPalette.jsx', import.meta.url), 'utf8');
ok(/role="dialog" aria-modal="true"/.test(pal) && /role="combobox"/.test(pal) && /role="listbox"/.test(pal) && /role="option" aria-selected/.test(pal) && /aria-activedescendant/.test(pal), 'the dialog is a modal with a combobox and a listbox of options (screen readers hear the active option)');
ok(/e\.key === 'Escape'\) \{ e\.preventDefault\(\); close\(\); \}/.test(pal) && /back\.current = document\.activeElement/.test(pal) && /el\.focus\(\)/.test(pal), 'Esc closes and focus goes back to where it was');
ok(/ArrowDown/.test(pal) && /ArrowUp/.test(pal) && /e\.key === 'Enter'/.test(pal) && /onGo\(e\.tab\)/.test(pal) && /\.ad-tabs button\[aria-current="page"\]'\)\?\.focus\(\)/.test(pal), 'arrow keys move; Enter opens the section and moves focus to its tab');
ok(/role="dialog" aria-modal="true" aria-label="[^"]+" onKeyDown=\{onKeyDown\} onMouseDown=\{keepFocus\}/.test(pal) && /if \(e\.target !== input\.current\) e\.preventDefault\(\)/.test(pal) && /e\.key === 'Tab'\) \{ e\.preventDefault\(\); input\.current\?\.focus\(\); \}/.test(pal), 'keys are handled on the dialog box; a click on the panel and Tab keep focus inside');
ok(/\[aria-modal="true"\]:not\(\.ad-pal\)/.test(pal) && /if \(!isOpen && otherModalOpen\(\)\) return/.test(pal), 'it does nothing while another modal dialog (password re-entry, reason) is open');
ok(/root\.inert = true/.test(pal) && /createPortal\(/.test(pal) && /document\.body\)/.test(pal), 'the page behind is inert while it is open (the dialog is rendered outside it)');
ok(/latest\.current = \{open, show, close\}/.test(pal) && /window\.addEventListener\('keydown', onKey\);\s*return \(\) => window\.removeEventListener\('keydown', onKey\);\s*\}, \[mac\]\);/.test(pal) && !/removeEventListener\('keydown', onKey\);\s*\}\);/.test(pal), 'the key listener has a dependency list ([mac]) and reads the newest handlers through a ref, so it is not re-added on every render');
ok(/isComposing\) return/.test(pal) && /role="status" aria-live="polite">\{results\.length \? `\$\{results\.length\} results`/.test(pal) && /<kbd lang="en" dir="ltr">Enter<\/kbd>/.test(pal) && /<kbd lang="en" dir="ltr">Esc<\/kbd>/.test(pal), 'Enter is ignored while composing text; the result count is announced; Enter and Esc are marked as English keys');
const css = await readFile(new URL('../client/src/admin.css', import.meta.url), 'utf8');
ok(/\.ad-pal-input::placeholder\{color:#b9d2c9/.test(css), 'the search placeholder has readable contrast (#b9d2c9)');
ok(/<CommandPalette tabs=\{tabs\} perms=\{perms\} onGo=\{setTab\}\/>/.test(jsx), 'the console passes only its visible sections and the role permissions');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const sources = [...pal.matchAll(/^import .* fr[o]m '([^']+)'/gm)].map(m => m[1]);
ok(sources.length > 0 && sources.every(s => s.startsWith('./') || ['react', 'react-dom', 'lucide-react'].includes(s)) && Object.keys(pkg.dependencies).length === 13, `no new package: only react, react-dom, lucide-react (already dependencies) and own files are imported (${sources.join(', ')})`);

if (failures) { console.error(`\nCommand palette tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCommand palette tests passed.');
