// ENL-ENG-01 follow-ups (judges' notes on #22/#23): engine status badge keyed on an explicit list (not description
// text), engine detail and error visible on the card, the core preview list agrees with the registry, Manrope not imported.
import {readFile} from 'node:fs/promises';
import {engineState} from '../client/src/engineState.js';
import {PREVIEW_ENGINE_IDS, isPreviewEngine} from '../server/engines/preview.js';
import {createEngineRegistry, registerCoreEngines} from '../server/engines/index.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const row = (name, {enabled = true, error = null, description = name} = {}) => ({name, description, version: '1', enabled, health: {last_ok_at: null, last_error: error}});

ok(engineState(row('scheduler'))[1] === 'يعمل', 'a healthy engine reads يعمل');
ok(engineState(row('ai', {enabled: false}))[1] === 'متوقف', 'a disabled engine reads متوقف');
ok(engineState(row('backup', {error: 'timeout'}))[1] === 'متعطل جزئيًا', 'an engine with an error reads متعطل جزئيًا');
ok(engineState(row('scheduler', {description: 'Preview: SM-2 review scheduler'}))[1] === 'يعمل', 'a "Preview: " description alone no longer makes the badge تجريبي (no text parsing)');
ok(PREVIEW_ENGINE_IDS.length === 0 && !isPreviewEngine('scheduler'), 'no engine is in preview today');

// The preview list and the registered statuses agree (a preview engine must be listed, and only those).
const fakeDb = {query: async () => ({rows: [{n: '0'}]})};
const r = registerCoreEngines(createEngineRegistry(), {db: async () => fakeDb, repo: {}, limiter: {status: () => ({backend: 'memory', degraded: false})}, hub: {status: () => ({backend: 'memory', degraded: false})}, aiConfigured: () => true});
const previews = r.list().filter(e => e.status === 'preview').map(e => e.id).sort();
ok(JSON.stringify(previews) === JSON.stringify([...PREVIEW_ENGINE_IDS].sort()), `registered preview engines match PREVIEW_ENGINE_IDS (${previews.join(',') || 'none'})`);

const admin = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
ok(!/startsWith\('Preview: '\)/.test(admin), 'Admin.jsx does not parse the "Preview: " prefix any more');
ok(/className="ad-engine-detail"[^>]*>\{e\.description\}/.test(admin), 'the engine description is shown as a visible line');
ok(/e\.health\.last_error && <p className="ad-engine-error">/.test(admin) && /<bdi lang="en" dir="ltr">\{e\.health\.last_error\}<\/bdi>/.test(admin), 'the error text is shown as a visible line (English, isolated in RTL)');
ok(/ad-engine-ok/.test(admin) && /last_ok_at/.test(admin), 'the last healthy check time is shown');

const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
ok(!/@fontsource\/manrope/.test(main), 'main.jsx no longer imports Manrope');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
ok(!!pkg.dependencies['@fontsource/manrope'], 'the Manrope dependency stays in package.json (no package change)');

if (failures) { console.error(`\nAdmin engines UI tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin engines UI tests passed.');
