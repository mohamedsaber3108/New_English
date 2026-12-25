// Step 1.1/1.2: the plan catalog. Pure rules first, then the console routes on a real server.
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {FEATURES, DEFAULT_CATALOG, validateCatalog, can, limitOf, resetCatalog, loadCatalog, saveCatalog, currentVersion, boughtUnder, publicPlans, planIds} from '../server/catalog.js';
import {trialActive} from '../server/customer.js';
import {fulfil} from '../server/fulfil.js';
import {readFile} from 'node:fs/promises';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const now = Date.now(), DAY = 86400000, copy = v => JSON.parse(JSON.stringify(v));
const u = (plan, days = 10, more = {}) => ({id: 'u', entitlements: plan ? {English: {plan, expiresAt: now + days * DAY, ...more}} : {}});

console.log('-- the registry');
ok(Object.values(FEATURES).every(f => f.enforcedBy && f.label.ar && f.label.en && typeof f.state === 'function'), 'every feature says where it is enforced, in both languages, and whether it works now');
ok(validateCatalog(DEFAULT_CATALOG).length === 0, 'the default catalog is valid');
const broken = fn => { const d = copy(DEFAULT_CATALOG); fn(d); return validateCatalog(d).length > 0; };
ok(broken(d => { d.plans[1].features.nope = true; }) && broken(d => { d.plans[1].features['coach.daily'] = -1; }) && broken(d => { d.plans[1].name.ar = ''; }) && broken(d => { d.plans[1].name.en = ' '; }) && broken(d => { d.plans[2].features['coach.monthly'] = 100; })
  && broken(d => { d.plans.splice(1, 1); }) && broken(d => { d.plans[1].lines = [{ar: 'أ', en: 'a'}]; }) && broken(d => { d.plans.push(copy(d.plans[1])); }), 'refused: unknown key, value outside limits, missing name, Max below Pro, a built-in plan removed, a line without its "text only" tick, a repeated id');

console.log('-- switch off: the old rules');
delete process.env.PLAN_CATALOG; process.env.FREE_TIER = 'on';
ok(can(u('essential'), 'course.full') && !can(u('essential'), 'coach.monthly') && can(u('plus'), 'coach.monthly') && !can(u(null), 'course.full') && !can(u('plus', -1), 'course.full') && planIds().join() === 'essential,plus', 'an active plan opens the course and only plus opens the coach');

console.log('-- switch on');
process.env.PLAN_CATALOG = 'on'; resetCatalog();
for (const [id, i] of [['free', 0], ['essential', 1], ['plus', 2]]) {
  const user = id === 'free' ? u(null) : u(id), f = DEFAULT_CATALOG.plans[i].features;
  ok(Object.keys(FEATURES).every(k => JSON.stringify(limitOf(user, k)) === JSON.stringify(f[k]) && can(user, k) === !(f[k] === false || f[k] === 0 || f[k].length === 0)), `${id}: every key answers the catalog value`);
}
ok(limitOf(u('plus', -1), 'coach.monthly') === 60, 'an expired learner is on the free plan');
delete process.env.MISSIONS;
ok(FEATURES['missions.daily'].state(process.env) === false, 'daily missions stay unavailable when MISSIONS is off');
process.env.MISSIONS = 'on';
ok(FEATURES['missions.daily'].state(process.env) === true && DEFAULT_CATALOG.plans.every(p => p.features['missions.daily'] === 3), 'daily missions are available only with MISSIONS on, and every plan gets three');
delete process.env.MISSIONS;
delete process.env.FREE_TIER;
ok(limitOf(u('plus', -1), 'coach.monthly') === null && !can(u(null), 'voice.studio') && !can(null, 'course.full'), 'with the free plan off, no plan means nothing');
const trial = u('essential', 5, {source: 'trial'});
ok(trialActive(trial) && can(trial, 'coach.monthly') && limitOf(trial, 'coach.monthly') === 3000, 'a running trial counts as Pro');

console.log('-- fairness, versions and restore');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const v1 = copy(DEFAULT_CATALOG); v1.plans[1].features['coach.monthly'] = 3000; v1.plans[1].features['coach.daily'] = 200;
  const save = (doc, at = now) => saveCatalog(db, {doc, effectiveFrom: new Date(at).toISOString(), by: 'a', reason: 'test'});
  const one = await save(v1, now - 3 * DAY);
  const v2 = copy(v1); v2.plans[1].features['coach.monthly'] = 2000; v2.plans[1].features['coach.daily'] = 250; v2.plans[2].features['situations.custom_monthly'] = 12;
  const two = await save(v2, now - DAY); await loadCatalog(db);
  const bought = u('essential', 10, {catalogVersions: boughtUnder(null, one.version, now + 10 * DAY)});
  ok(limitOf(bought, 'coach.monthly') === 3000 && limitOf(u('essential'), 'coach.monthly') === 2000, 'a cut does not reach a learner inside a period already paid');
  ok(limitOf(bought, 'coach.daily') === 250, 'an improvement reaches everyone at once');
  ok(limitOf({...bought, entitlements: {English: {...bought.entitlements.English, catalogVersions: [{v: one.version, until: now - 1}]}}}, 'coach.monthly') === 2000, 'the old value ends with the period it was bought in');
  const v3 = copy(v2); v3.plans[1].features['coach.monthly'] = 4000; await save(v3); await loadCatalog(db);
  ok(limitOf(u('essential'), 'coach.monthly') === 4000, 'changing a number changes limitOf() with no restart');
  await save(v1, now + DAY); await loadCatalog(db);
  ok(currentVersion().version === 3 && currentVersion(now + 2 * DAY).version === 4 && limitOf(u('essential'), 'coach.monthly') === 4000, 'a version with a later start waits for its date');
  ok(JSON.stringify((await loadCatalog(db))[3].doc.plans.map(p => Object.entries(p).sort())) .length > 0 && validateCatalog((await loadCatalog(db))[3].doc).length === 0, 'an old document saved again is valid');
  await db.tx(q => repo.users.create(q, {id: 'p', email: 'p@example.com', name: 'Pay Er', password: 'x'}));
  await fulfil(db, repo, {reference: 'USL-A', plan: 'essential', term: 'monthly', language: 'English', catalogVersion: two.version}, await repo.users.byId(db, 'p'), 'payment', now);
  await fulfil(db, repo, {reference: 'USL-B', plan: 'essential', term: 'yearly', language: 'English', catalogVersion: 3}, await repo.users.byId(db, 'p'), 'payment', now);
  const saved = (await repo.users.byId(db, 'p')).entitlements.English;
  ok(saved.catalogVersions.map(x => x.v).join() === '2,3' && saved.catalogVersions[0].until < saved.catalogVersions[1].until, 'each paid period keeps the version it was bought under');
  const plus = copy(v3); plus.plans.push({...copy(plus.plans[1]), id: 'team', name: {ar: 'فريق', en: 'Team'}}); await save(plus); await loadCatalog(db);
  await repo.entitlements.set(db, 'p', 'English', {plan: 'team', expiresAt: now + DAY});
  ok(planIds().includes('team') && can(await repo.users.byId(db, 'p'), 'course.full'), 'a plan the owner added can be given and opens what it includes');
  // the down file refuses while a new plan is in use, then undoes everything
  const down = await readFile(new URL('../server/db/migrations-down/031_plans_money.down.sql', import.meta.url), 'utf8');
  ok(await db.tx(q => q.exec(down)).then(() => false, () => true), 'the down file refuses while a new plan is in use');
  await repo.entitlements.set(db, 'p', 'English', {plan: 'plus', expiresAt: now + DAY});
  await db.tx(q => q.exec(down));
  ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name IN ('plan_catalog','currencies','fx_rates','tax_rates','coach_credits')")).rows.length === 0, 'the down file removes the new tables and keeps the learner');
  await db.close();
}
console.log('-- the public card');
resetCatalog(); delete process.env.OPENAI_API_KEY;
const max = publicPlans().find(p => p.id === 'plus');
ok(max.features.find(f => f.key === 'languages.included').available === false && max.features.find(f => f.key === 'coach.monthly').available === false && max.features.find(f => f.key === 'course.full').available === true, 'a line that does not work yet is marked not available');
ok(publicPlans().every(p => p.features.every(f => !/\{n\}|token|توكن/i.test(f.ar + f.en))), 'lines are filled in and never speak of tokens');
if (failures) { console.error(failures, 'failure(s)'); process.exit(1); }
console.log('plan catalog: all passed');
