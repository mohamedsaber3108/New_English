// ADM-18 command palette (client/src/palette.js + AdminPalette.jsx): entries follow what the role may open, Arabic
// search, the Ctrl+K / Cmd+K key, and the dialog's keyboard rules (Esc closes, focus returns). No new package.
import {readFile} from 'node:fs/promises';
import {ACTIONS, normalize, paletteEntries, search, isPaletteKey} from '../client/src/palette.js';
import {ROLES, can} from '../server/admin.js';
import {ADMIN_MODULES, workingModules} from '../server/modules.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

// the console's own sections (id, label, perm), read from Admin.jsx so the test follows the real list
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const TABS = [...jsx.slice(jsx.indexOf('const TABS = ['), jsx.indexOf('];', jsx.indexOf('const TABS = ['))).matchAll(/\{id: '(\w+)', label: '([^']+)'[^}]*perm: ('[\w.]+'|\[[^\]]+\])\}/g)]
  .map(m => ({id: m[1], label: m[2], perm: m[3].startsWith('[') ? m[3].match(/'[\w.]+'/g).map(s => s.slice(1, -1)) : m[3].slice(1, -1)}));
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
ok(isPaletteKey({ctrlKey: true, key: 'k'}) && isPaletteKey({metaKey: true, key: 'K'}) && isPaletteKey({ctrlKey: true, key: 'ن', code: 'KeyK'}) && !isPaletteKey({key: 'k'}) && !isPaletteKey({ctrlKey: true, altKey: true, key: 'k'}), 'Ctrl+K and Cmd+K open it, also on an Arabic keyboard (the physical K key); plain K or Ctrl+Alt+K do not');
const pal = await readFile(new URL('../client/src/AdminPalette.jsx', import.meta.url), 'utf8');
ok(/role="dialog" aria-modal="true"/.test(pal) && /role="combobox"/.test(pal) && /role="listbox"/.test(pal) && /role="option" aria-selected/.test(pal) && /aria-activedescendant/.test(pal), 'the dialog is a modal with a combobox and a listbox of options (screen readers hear the active option)');
ok(/e\.key === 'Escape'\) \{ e\.preventDefault\(\); close\(\); \}/.test(pal) && /back\.current = document\.activeElement/.test(pal) && /el\.focus\(\)/.test(pal), 'Esc closes and focus goes back to where it was');
ok(/ArrowDown/.test(pal) && /ArrowUp/.test(pal) && /e\.key === 'Enter'/.test(pal) && /onGo\(e\.tab\)/.test(pal), 'arrow keys move, Enter opens the section');
ok(/<CommandPalette tabs=\{tabs\} perms=\{perms\} onGo=\{setTab\}\/>/.test(jsx), 'the console passes only its visible sections and the role permissions');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const sources = [...pal.matchAll(/^import .* fr[o]m '([^']+)'/gm)].map(m => m[1]);
ok(sources.length > 0 && sources.every(s => s.startsWith('./') || s === 'react' || s === 'lucide-react') && Object.keys(pkg.dependencies).length === 13, `no new package: only react, lucide-react and own files are imported (${sources.join(', ')})`);

if (failures) { console.error(`\nCommand palette tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCommand palette tests passed.');
