// The texts of the "Offline lessons" panel are in the English table, ready for the panel (owned by Claude) to call through t().
// Until the panel is switched, every text here must be exactly what the panel shows, so the switch changes nothing on screen.
import {readFile} from 'node:fs/promises';
import {messages, messagesEn, t} from '../client/src/i18n/index.js';
import {offlineEn} from '../client/src/i18n/areas/offline.en.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const panel = await readFile(new URL('../client/src/offline/OfflinePacks.jsx', import.meta.url), 'utf8');
const keys = Object.keys(offlineEn);
const vars = s => [...String(s).matchAll(/\{(v\d+)\}/g)].map(m => m[1]).join();

ok(keys.length === 14 && keys.every(k => /^offline\.panel\.[a-z_]+$/.test(k)), 'the panel has 14 texts, keys offline.panel.<name>');
ok(keys.every(k => messagesEn[k] === offlineEn[k]), 'the English table includes every panel text');
ok(keys.every(k => !Object.hasOwn(messages, k) && !/[\u0600-\u06FF]/.test(offlineEn[k])), 'the texts are English only (the Arabic table has none)');
ok(vars(offlineEn['offline.panel.counts']) === 'v0,v1,v2' && vars(offlineEn['offline.panel.kb']) === 'v0' && vars(offlineEn['offline.panel.saved_label']) === 'v0' && vars(offlineEn['offline.panel.done_saved']) === 'v0' && vars(offlineEn['offline.panel.done_removed']) === 'v0', 'the texts with variables name them v0, v1, v2');
ok(t('offline.panel.counts', {v0: 3, v1: 5, v2: t('offline.panel.kb', {v0: 12})}) === '3 conversations, 5 texts, 12 KB.', 'the size line reads "3 conversations, 5 texts, 12 KB."');
// until the panel calls t(), its own text must match; once it calls t('key'), the key is enough
const needle = k => offlineEn[k].split(/\{v\d+\}/).map(x => x.trim()).sort((x, y) => y.length - x.length)[0];
const covered = keys.filter(k => panel.includes(`t('${k}'`) || panel.includes(needle(k)));
ok(covered.length === keys.length, `each text is what the panel shows now, or the panel already calls it (${keys.filter(k => !covered.includes(k)).join(', ')})`);

if (failures) { console.error(`Offline texts tests FAILED (${failures}).`); process.exit(1); }
console.log('Offline texts tests passed.');
