// Pack 25: fixes from the late review of packs 2-9 (PRs 113-122), which had no separate reviewer when they merged.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {parseActivity} from '../server/learning.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const s3 = createStage3(repo);

  console.log('-- scene funnel marker (PR 114)');
  await s3.countStep(db, 'cafe-order', '_start:'); await s3.countStep(db, 'cafe-order', '_start:');
  for (let i = 0; i < 7; i++) await s3.countStep(db, 'cafe-order', 'start'); // a scene step the author named "start"
  await s3.countStep(db, 'cafe-order', '_end:success');
  const f = await s3.funnel(db, 'cafe-order');
  ok(f.starts === 2 && f.finished === 1 && f.steps.some(s => s.node === 'start' && s.visits === 7), 'a scene step named "start" is a step: it no longer counts as scene starts');
  const sum = await s3.funnelSummary(db);
  ok(sum.find(x => x.situationId === 'cafe-order').starts === 2, 'the summary counts the same starts');

  console.log('-- imported scenes keep only known fields (PR 114)');
  const base = JSON.parse(JSON.stringify(BUILTIN_SITUATIONS[0]));
  const imported = await s3.importSituations(db, [{...base, id: 'imported-one', title: 'Imported', junk: 'x'.repeat(5000), __proto__x: {a: 1}}]);
  ok(imported.length === 1 && !('junk' in imported[0]) && imported[0].id === 'imported-one' && imported[0].enabled === true && !!imported[0].updatedAt, 'unknown keys in an imported scene are not stored');
  const stored = (await s3.customSituations(db)).find(x => x.id === 'imported-one');
  ok(stored && !('junk' in stored) && stored.nodes && stored.goals, 'the stored scene has its nodes and goals');

  console.log('-- scheduled changes (PR 119)');
  const ctl = await s3.control(db), now = Date.now();
  await db.query("INSERT INTO admins (id, email, name, role, status, password, created_at) VALUES ('adm1', 'a@example.test', 'A', 'owner', 'active', 'x', now())").catch(async () => { await db.query("INSERT INTO admins (id, email, name, role, status, password_hash, created_at) VALUES ('adm1', 'a@example.test', 'A', 'owner', 'active', 'x', now())"); });
  const actor = {type: 'admin', id: 'adm1', role: 'owner'};
  const goal = ctl.engines.gamification.dailyGoalXp;
  const refused = async engines => { try { await s3.scheduleChange(db, {engines, at: new Date(now + 3600000).toISOString(), reason: 'x', actor}); return null; } catch (e) { return e.status; } };
  ok(await refused({gamification: {nonsense: 1}}) === 400 && await refused({nothere: {a: 1}}) === 400 && await refused({}) === 400 && await refused(null) === 400, 'an unknown setting, an unknown engine and an empty change are all refused');
  const it = await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: goal + 10}}, at: new Date(now + 3600000).toISOString(), by: 'a@example.test', reason: 'boost', actor});
  ok(JSON.stringify(it.engines) === JSON.stringify({gamification: {dailyGoalXp: goal + 10}}) && it.actorId === 'adm1' && it.actorRole === 'owner', 'a scheduled change keeps its checked keys and remembers who scheduled it');
  // the administrator is demoted before the change applies: it is removed, not applied
  await db.query("UPDATE admins SET role = 'viewer' WHERE id = 'adm1'");
  const applied = await s3.applyDue(db, now + 7200000);
  ok(applied === 1 && (await s3.control(db)).engines.gamification.dailyGoalXp === goal, 'the administrator was demoted: the change is dropped and nothing changes');
  const failedRow = (await db.query("SELECT meta FROM audit_log WHERE event = 'control_scheduled_change_failed' ORDER BY seq DESC LIMIT 1")).rows[0];
  ok(failedRow && /no longer allowed/.test(JSON.stringify(failedRow.meta)), 'the audit log says why');
  await db.query("UPDATE admins SET role = 'owner' WHERE id = 'adm1'");
  await s3.scheduleChange(db, {engines: {gamification: {dailyGoalXp: goal + 10}}, at: new Date(Date.now() + 3600000).toISOString(), reason: 'again', actor});
  await s3.applyDue(db, Date.now() + 7200000); s3.controlCached?.invalidate?.();
  ok((await s3.control(db)).engines.gamification.dailyGoalXp === goal + 10, 'with the same role the change applies');

  console.log('-- the reader counts as reading (PR 113)');
  const act = parseActivity({ref: 'reader', title: 'Reader: Remote work', metrics: {score: 80}});
  ok(act.kind === 'story', 'a reader activity is stored as a story (reading) activity');
} finally { await db.close(); }

console.log('-- wiring (source)');
const router = await src('server/stage3/router.js'), mig = await src('server/db/migrations/022_activity_day_index.sql'), reader = await src('client/src/Reader.jsx'), main = await src('client/src/main.jsx');
const control = await src('server/stage3/control.js'), admin = await src('server/admin.js'), index = await src('server/index.js'), ar = await src('client/src/arHelp.jsx'), k6 = await src('deploy/load/k6-learner-flow.js');
ok(/if \(state\.status === 'ongoing'\) \{ if \(out\.status !== 'ongoing'\) countAsync/.test(router) && /countAsync\(x\.s\.id, '_start:'\)/.test(router), 'a turn counts an end or a step only when the scene was ongoing');
ok(/CREATE INDEX IF NOT EXISTS learning_activities_day_idx/.test(mig), 'the league index migration can run twice');
ok(/saved\.length >= 12\) setFullNote\(true\)/.test(reader) && /You can save 12 words at a time/.test(reader), 'the reader says why the 13th word is not saved');
ok(/reader:'Reading'/.test(main) && /reader:'a graded reading'/.test(main), 'the dashboard knows the reader');
ok(/counted over the whole scene/.test(control), 'the adaptive hints help text says the misses are counted over the whole scene');
ok(/event: 'admin_viewed_learner'[^\n]*view: 'timeline'/.test(admin), 'opening a learner timeline is written to the audit log');
ok(/setInterval\(\(\)=>\{customer\.db\(\)\.then\(d=>stage3\.applyDue\(d\)\)/.test(index), 'due scheduled changes are applied every minute, not only when a learner asks for the settings');
ok(/role="status"/.test(ar) && /checks: \['rate>0\.99'\]/.test(k6), 'the Arabic help is announced, and the load script fails when its checks fail');

if (failures) { console.error(`\nPack 25 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 25 tests passed.');
process.exit(0);
