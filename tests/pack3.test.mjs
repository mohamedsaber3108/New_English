// Pack 3 (Control Center): scene funnel (upgrade 10), challenge calendar (upgrade 17), scene import (upgrade 9) and the
// message template preview (upgrade 7). Service level on the default database, plus wiring checks.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {learnerDay} from '../server/learning.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);

console.log('-- migration 020');
ok(db.applied.includes('020_situation_funnel.sql'), 'migration 020 is applied');
const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'situation_funnel' ORDER BY column_name")).rows.map(r => r.column_name).join();
ok(cols === 'day,node,situation_id,visits', `the funnel table holds counts only, no learner id (${cols})`);

console.log('-- funnel');
for (let i = 0; i < 10; i++) await s3.countStep(db, 'cafe-order', '_start:');
for (let i = 0; i < 7; i++) await s3.countStep(db, 'cafe-order', 'size');
for (let i = 0; i < 4; i++) await s3.countStep(db, 'cafe-order', '_end:success');
await s3.countStep(db, 'cafe-order', '_end:failed');
await s3.countStep(db, 'hotel', '_start:');
const f = await s3.funnel(db, 'cafe-order');
ok(f.starts === 10 && f.finished === 5 && f.finishedPct === 50 && f.droppedPct === 50 && f.ends.success === 4 && f.ends.failed === 1, 'starts, finishes by outcome and the drop-off share are counted');
ok(f.steps.length === 1 && f.steps[0].node === 'size' && f.steps[0].reachedPct === 70, 'each step shows the share of starts that reached it');
const sum = await s3.funnelSummary(db);
ok(sum[0].situationId === 'cafe-order' && sum[0].starts === 10 && sum[0].finishedPct === 50 && sum.find(x => x.situationId === 'hotel').finished === 0, 'the summary lists scenes, most started first');
ok((await db.query('SELECT visits FROM situation_funnel WHERE situation_id = $1 AND node = $2 AND day = $3', ['cafe-order', '_start:', learnerDay()])).rows[0].visits === 10, 'one row per scene, step and day (counts add up)');
await s3.countStep(db, '', '_start:'); await s3.countStep(db, 'x'.repeat(200), 'n'.repeat(200));
ok((await db.query("SELECT max(length(situation_id)) AS a, max(length(node)) AS b FROM situation_funnel")).rows.every(r => r.a <= 40 && r.b <= 60), 'ids and step names are cut to a safe length; empty ids are ignored');

console.log('-- calendar');
const cal = await s3.challengeCalendar(db, {days: 30});
ok(cal.length === 30 && cal[0].day === learnerDay() && cal.every(x => x.challenge && x.challenge.day === x.day), 'the next 30 days each have the challenge learners will get');
ok(new Set(cal.map(x => x.challenge.kind)).size >= 2, 'the kinds rotate');
await s3.saveControl(db, {challenges: {enabled: false}}, {id: 't'});
ok((await s3.challengeCalendar(db, {days: 3})).every(x => x.challenge === null), 'with challenges off, the calendar says so');
ok((await s3.challengeCalendar(db, {days: 999})).length === 60, 'at most 60 days');

console.log('-- import');
const base = JSON.parse(JSON.stringify(BUILTIN_SITUATIONS[0]));
const scene = id => ({...JSON.parse(JSON.stringify(base)), id, title: 'Imported ' + id});
let audited = null;
const imp = await s3.importSituations(db, [scene('imp-one'), scene('imp-two')], async (q, list) => { audited = list.map(x => x.id); });
ok(imp.length === 2 && audited.join() === 'imp-one,imp-two' && (await s3.customSituations(db)).length === 2, 'valid scenes are imported together and audited once');
const bad = {...scene('imp-bad'), start: 'nowhere'};
let e1 = null, auditedBad = false; try { await s3.importSituations(db, [scene('imp-three'), bad], async () => { auditedBad = true; }); } catch (e) { e1 = e; }
ok(e1?.status === 400 && /imp-bad/.test(e1.message) && e1.errors?.length === 1 && !auditedBad && !(await s3.customSituations(db)).some(x => x.id === 'imp-three'), 'one bad scene: nothing is saved, nothing is audited, and the error names only it');
let e5 = null; try { await s3.importSituations(db, [{...scene('imp-long'), nodes: {['x'.repeat(61)]: {say: 'Hi', end: 'success'}}, start: 'x'.repeat(61)}]); } catch (e) { e5 = e; }
ok(e5?.status === 400, 'node names longer than 60 characters are refused (the funnel stores them whole)');
let e2 = null; try { await s3.importSituations(db, [scene('dup'), scene('dup')]); } catch (e) { e2 = e; }
let e3 = null; try { await s3.importSituations(db, [scene(base.id)]); } catch (e) { e3 = e; }
let e4 = null; try { await s3.importSituations(db, Array.from({length: 21}, (_, i) => scene('m' + i))); } catch (e) { e4 = e; }
ok(e2?.status === 400 && e3?.status === 400 && /built-in/.test(e3.message) && e4?.status === 400, 'duplicate ids, a built-in id and more than 20 scenes are refused');
const again = await s3.importSituations(db, [{...scene('imp-one'), title: 'Changed'}]);
ok(again.length === 1 && (await s3.customSituations(db)).filter(x => x.id === 'imp-one').length === 1 && (await s3.customSituations(db)).find(x => x.id === 'imp-one').title === 'Changed', 'importing an existing id replaces it (no duplicates)');

console.log('-- wiring');
const routes = await src('server/stage3/admin-routes.js'), router = await src('server/stage3/router.js'), ui = await src('client/src/AdminControl.jsx');
ok(/'GET \/admin\/control\/funnel': 'dashboard\.read'/.test(routes) && /'POST \/admin\/control\/situations\/import': 'content\.write'/.test(routes) && /event: 'situations_imported'/.test(routes), 'routes are in the permission table; import needs content.write and is audited');
ok(/countAsync\(x\.s\.id, '_start:'\)/.test(router) && /countAsync\(x\.s\.id, '_end:' \+ out\.status\)/.test(router) && /\.catch\(e => log\('warn', 'scene count failed'/.test(router), 'scene starts, steps and ends are counted after the answer, and a failed count never breaks the scene');
ok(ui.includes('{fillPreview} from ' + String.fromCharCode(39) + './fillPreview.js') && /fillPreview\(r\.action\.body\)/.test(ui) && /<Calendar /.test(ui) && /<Funnel /.test(ui) && /control\/situations\/import/.test(ui), 'the UI shows the template preview, the funnel, the calendar and import/export');
const {fillPreview: fp} = await import('../client/src/fillPreview.js');
ok(fp('Hi {name}, {streak} days and {xp} XP ({weekXp} this week) {other}') === 'Hi Mona, 5 days and 320 XP (60 this week) {other}', 'the preview fills the same four placeholders as the real run');

await db.close?.();
if (failures) { console.error(`\nPack 3 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 3 tests passed.');
process.exit(0);
