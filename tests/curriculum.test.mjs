// FEA-1 curriculum tables (migration 010, repo.curriculum). Real SQL on PGlite: the migration applies and rolls back,
// draft rows are hidden from learner reads (also under a draft parent), order is stable, foreign keys hold, answer keys
// never reach a learner, and no existing table changed.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const refused = async fn => { try { await fn(); return false; } catch { return true; } };
const C = repo.curriculum;

console.log('-- migration');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
ok(db.applied.includes('010_curriculum.sql'), 'migration 010 is applied on PGlite (by name, after 009)');
const tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).rows.map(r => r.table_name);
ok(['curriculum_units', 'curriculum_lessons', 'curriculum_exercises'].every(t => tables.includes(t)) && !['units', 'lessons', 'exercises'].some(t => tables.includes(t)), 'tables curriculum_units, curriculum_lessons and curriculum_exercises exist (no unprefixed names)');
const cols = async t => (await db.query('SELECT column_name FROM information_schema.columns WHERE table_name = $1', [t])).rows.map(r => r.column_name);
const [uc, lc, ec] = [await cols('curriculum_units'), await cols('curriculum_lessons'), await cols('curriculum_exercises')];
ok(['id', 'slug', 'title', 'position', 'status', 'published_at', 'created_at', 'updated_at'].every(c => uc.includes(c) && lc.includes(c)) && ['id', 'lesson_id', 'kind', 'position', 'content', 'answer_key', 'status', 'created_at', 'updated_at'].every(c => ec.includes(c)) && lc.includes('unit_id'), 'ids, order index, status and created / updated times are there on every table; exercises have a separate answer_key column');
const idx = (await db.query("SELECT indexname FROM pg_indexes WHERE tablename LIKE 'curriculum_%'")).rows.map(r => r.indexname);
ok(['curriculum_units_status_position_idx', 'curriculum_lessons_unit_position_idx', 'curriculum_exercises_lesson_position_idx'].every(i => idx.includes(i)) && !idx.some(i => /^curriculum_(lessons|exercises)_status_idx$/.test(i)), 'indexes for the order and the parent lookups exist; the two plain status indexes are gone');
const mig = await readFile(new URL('../server/db/migrations/010_curriculum.sql', import.meta.url), 'utf8');
ok(!/ALTER TABLE|DROP |UPDATE \w+ SET|DELETE FROM|INSERT INTO/i.test(mig.replace(/^--.*$/gm, '')) && (mig.match(/^CREATE TABLE (\w+)/gm) || []).join() === 'CREATE TABLE curriculum_units,CREATE TABLE curriculum_lessons,CREATE TABLE curriculum_exercises', 'the migration only creates new tables and indexes (no change to existing tables or data)');
ok((await db.query('SELECT count(*) AS n FROM curriculum_units')).rows[0].n == 0, 'the tables start empty (nothing is seeded)');

console.log('-- rules in the database');
const uid = await C.createUnit(db, {slug: 'basics', title: 'Basics', level: 'A1', position: 1});
ok(await refused(() => C.createUnit(db, {slug: 'basics', title: 'Again'})), 'a unit slug is unique');
ok(await refused(() => C.createLesson(db, {unitId: 'no-such-unit', slug: 'x', title: 'X'})), 'foreign key: a lesson needs a real unit');
const lid = await C.createLesson(db, {unitId: uid, slug: 'cafe', title: 'At the café', position: 1});
ok(await refused(() => C.createExercise(db, {lessonId: 'no-such-lesson', kind: 'choice'})), 'foreign key: an exercise needs a real lesson');
ok(await refused(() => C.removeUnit(db, uid)) && await refused(() => db.query('DELETE FROM curriculum_units WHERE id = $1', [uid])), 'foreign key: a unit that has lessons cannot be deleted (RESTRICT)');
ok(await refused(() => db.query("UPDATE curriculum_units SET status = 'archived' WHERE id = $1", [uid])) && await refused(() => db.query("INSERT INTO curriculum_units (id, slug, title, position) VALUES ('p', 'pp', 'P', -1)")), 'status must be draft or published; position cannot be negative');
{
  // slug rule = the activity ref rule in server/learning.js (parseActivity): ^[a-z0-9][a-z0-9_-]{1,39}$
  const long50 = 'a'.repeat(50), long40 = 'a'.repeat(40), long41 = 'a'.repeat(41);
  const bad = ['Cafe', 'café', long50, long41, 'a', '-ab', 'a b', 'a.b', '', 'ab/c', 'a\nb'];
  const refusedAll = async mk => { for (const s of bad) if (!await refused(() => mk(s))) return s; return null; };
  ok(await refusedAll(s => C.createUnit(db, {slug: s, title: 'T'})) === null, 'unit slugs Cafe, café, 50 and 41 characters, 1 character, leading dash, spaces, dots and slashes are refused by the database');
  ok(await refusedAll(s => C.createLesson(db, {unitId: uid, slug: s, title: 'T'})) === null, 'lesson slugs: the same bad values are refused');
  const okSlugs = ['ab', 'a1', '9x', 'a-b_c', long40];
  let accepted = 0; for (const s of okSlugs) { await C.createUnit(db, {slug: s, title: 'T'}); accepted++; }
  ok(accepted === okSlugs.length, 'good slugs (2 to 40 characters of a-z 0-9 _ -, starting with a letter or digit) are accepted');
  for (const s of okSlugs) await db.query('DELETE FROM curriculum_units WHERE slug = $1', [s]);
  ok(await refused(() => C.updateUnit(db, uid, {slug: 'Cafe'})) && await refused(() => C.updateLesson(db, lid, {slug: long50})), 'an update to a bad slug is refused too');
}
{
  // published_at is set exactly when status = 'published'
  ok(await refused(() => db.query("INSERT INTO curriculum_units (id, slug, title, status) VALUES ('pa1', 'pa1', 'T', 'published')")) && await refused(() => db.query("INSERT INTO curriculum_units (id, slug, title, status, published_at) VALUES ('pa2', 'pa2', 'T', 'draft', now())")), 'a published row without published_at, or a draft with published_at, is refused');
  ok(await refused(() => db.query("UPDATE curriculum_units SET status = 'published' WHERE id = $1", [uid])) && await refused(() => db.query("INSERT INTO curriculum_lessons (id, unit_id, slug, title, status) VALUES ('pa3', $1, 'pa3', 'T', 'published')", [uid])) && await refused(() => db.query("INSERT INTO curriculum_exercises (id, lesson_id, kind, status) VALUES ('pa4', $1, 'choice', 'published')", [lid])), 'the same rule holds on lessons and exercises, and for a bare status update');
}
const unit = await C.getUnit(db, uid), lesson = await C.getLesson(db, lid);
ok(unit.status === 'draft' && lesson.status === 'draft' && unit.publishedAt === null && !!unit.createdAt && !!unit.updatedAt, 'new rows are drafts with created and updated times');

console.log('-- learner reads hide drafts');
ok((await C.publishedUnits(db)).length === 0 && (await C.publishedTree(db)).length === 0 && await C.publishedLesson(db, 'cafe') === null, 'nothing is published: learner reads return nothing');
// the answer key lives in answerKey (its own column); content is only what a learner may see. Every key name from the review
// is used below, nested inside options[] too, plus one invented name, to show that nothing depends on a list of names.
const KEY = {correct: 'b', isCorrect: true, correctIndex: 1, accept: ['b', 'B'], expected: 'b', answer: 1, answers: [1], solution: 'b', brandNewSecretName: 'zzz-secret', options: [{correct: false}, {correct: true, isCorrect: true}]};
const eid = await C.createExercise(db, {lessonId: lid, kind: 'choice', position: 1, content: {prompt: 'Order a coffee', options: [{text: 'a'}, {text: 'b'}], hint: 'be polite'}, answerKey: KEY});
await C.setLessonStatus(db, lid, 'published'); await C.setExerciseStatus(db, eid, 'published');
ok(await C.publishedLesson(db, 'cafe') === null && (await C.publishedLessons(db, 'basics')).length === 0 && (await C.publishedExercises(db, 'cafe')).length === 0, 'a published lesson and exercise inside a DRAFT unit stay hidden');
await C.setUnitStatus(db, uid, 'published');
const [pu, pl, pe] = [await C.publishedUnits(db), await C.publishedLesson(db, 'cafe'), await C.publishedExercises(db, 'cafe')];
ok(pu.length === 1 && pu[0].slug === 'basics' && pu[0].publishedAt && pl?.slug === 'cafe' && pl.unitSlug === 'basics' && pe.length === 1, 'once the unit is published, the published lesson and exercise appear');
{
  const seen = JSON.stringify([pe, await C.publishedTree(db), await C.publishedLesson(db, 'cafe'), await C.publishedLessons(db, 'basics')]);
  ok(JSON.stringify(Object.keys(pe[0].content).sort()) === '["hint","options","prompt"]' && !('answerKey' in pe[0]) && !('answer_key' in pe[0]), 'a learner read has only the public content and no answerKey property');
  const leaks = ['correct', 'isCorrect', 'correctIndex', 'accept', 'expected', 'answer', 'answers', 'solution', 'brandNewSecretName', 'zzz-secret'].filter(k => seen.includes(k));
  ok(leaks.length === 0 && pe[0].content.options.every(o => Object.keys(o).join() === 'text'), `correct, isCorrect, correctIndex, accept, expected, answer, answers, solution, a new secret name and the nested options[].correct never reach a learner read (leaked: ${leaks.join() || 'none'})`);
  const admin = await C.getExercise(db, eid), listed = (await C.listExercises(db, lid))[0];
  ok(admin.answerKey.correctIndex === 1 && admin.answerKey.options[1].correct === true && listed.answerKey.accept.join() === 'b,B' && !('correct' in admin.content), 'the admin reads still have the answer key, in answerKey');
  // content is the public part: answer-like names are refused when writing it, at any depth, so a mistake cannot leak
  const bads = [{options: [{text: 'a', correct: true}]}, {correctIndex: 1}, {a: {b: [{isCorrect: true}]}}, {accept: ['b']}, {expected: 'b'}, {answer: 1}, {solution: 'x'}, {answers: [1]}];
  let all = true; for (const c of bads) all = all && await refused(() => C.createExercise(db, {lessonId: lid, kind: 'choice', content: c})) && await refused(() => C.updateExercise(db, eid, {content: c}));
  ok(all, 'content with an answer-like key (also nested in options[] or deeper) is refused on create and on update');
  ok(await C.updateExercise(db, eid, {answerKey: {correctIndex: 0}}) && (await C.getExercise(db, eid)).answerKey.correctIndex === 0 && !JSON.stringify(await C.publishedExercises(db, 'cafe')).includes('correctIndex'), 'the answer key can be changed through answerKey, and still never reaches a learner');
  // (b) every learner read, with a marker value in the key: none of their results carry the key, under any name
  await C.updateExercise(db, eid, {answerKey: {correctIndex: 1, marker: 'ZZ-SECRET-KEY-VALUE', options: [{correct: true}]}});
  const reads = {units: await C.publishedUnits(db), lessons: await C.publishedLessons(db, 'basics'), lesson: await C.publishedLesson(db, 'cafe'), exercises: await C.publishedExercises(db, 'cafe'), tree: await C.publishedTree(db)};
  const text = JSON.stringify(reads);
  ok(reads.exercises.length === 1 && reads.units.length >= 1 && reads.lessons.length >= 1 && reads.lesson !== null && reads.tree.length >= 1, 'the five learner reads all returned rows to check');
  ok(!/answer_?key/i.test(text) && !text.includes('ZZ-SECRET-KEY-VALUE') && !text.includes('correctIndex') && !text.includes('"correct"'), 'the answer key is absent from every learner read result (units, lessons, lesson, exercises and tree)');
  ok([...Object.values(reads)].flat().every(r => !('answerKey' in r) && !('answer_key' in r)), 'no learner read row has an answerKey property');
  // (a) source test: no SELECT * and no alias.* inside any learner (published*) function of repo.js
  const src = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
  const learnerPart = src.slice(src.indexOf('  async publishedUnits('), src.indexOf('  // ---- admin reads'));
  const names = [...learnerPart.matchAll(/^  async (published\w+)\(/gm)].map(m => m[1]);
  ok(names.join() === 'publishedUnits,publishedLessons,publishedLesson,publishedExercises,publishedTree', `the learner functions found in the source: ${names.join()}`);
  ok(!/SELECT\s+\*/i.test(learnerPart) && !/\b\w+\.\*/.test(learnerPart.replace(/\/\/.*$/gm, '')), 'learner (published*) functions in repo.js use no SELECT * and no alias.* (columns are named)');
  ok(/UNIT_PUBLIC =/.test(src) && /LESSON_PUBLIC =/.test(src) && /EXERCISE_PUBLIC =/.test(src) && !/answer_key/.test(src.match(/const (UNIT|LESSON|EXERCISE)_PUBLIC = [^\n]*/g).join('\n').replace(/\/\/.*$/gm, '')), 'the public column lists exist and none of them names answer_key');
}
await C.setExerciseStatus(db, eid, 'draft');
ok((await C.publishedExercises(db, 'cafe')).length === 0 && (await C.getExercise(db, eid)).publishedAt === null, 'moving an exercise back to draft hides it again and clears published_at');
const lid2 = await C.createLesson(db, {unitId: uid, slug: 'hotel', title: 'Hotel', position: 2});
const tree = await C.publishedTree(db);
ok(tree.length === 1 && tree[0].lessons.map(l => l.slug).join() === 'cafe' && !tree[0].lessons.some(l => l.slug === 'hotel'), 'the learner path lists published lessons only (the draft "hotel" is not in it)');
ok(await refused(() => C.setLessonStatus(db, lid2, 'live')), 'a status other than draft or published is refused');

console.log('-- order is stable');
{
  // same position on purpose: ties must still come out the same way every time, by id
  const u2 = await C.createUnit(db, {id: 'u-b', slug: 'second', title: 'Second', position: 2}), u3 = await C.createUnit(db, {id: 'u-a', slug: 'third', title: 'Third', position: 2});
  const u0 = await C.createUnit(db, {id: 'u-z', slug: 'zero', title: 'Zero', position: 0});
  for (const id of [u0, u2, u3]) await C.setUnitStatus(db, id, 'published');
  const first = (await C.publishedUnits(db)).map(u => u.slug).join();
  ok(first === 'zero,basics,third,second', `units come out by position, then id (zero,basics, then u-a before u-b): ${first}`);
  const runs = new Set(); for (let i = 0; i < 5; i++) runs.add((await C.publishedUnits(db)).map(u => u.slug).join());
  ok(runs.size === 1, 'five reads give the same order');
  for (let i = 0; i < 4; i++) { const id = await C.createLesson(db, {id: 'l-' + i, unitId: u0, slug: 'z' + i, title: 'Z' + i, position: i % 2}); await C.setLessonStatus(db, id, 'published'); }
  ok((await C.publishedLessons(db, 'zero')).map(l => l.slug).join() === 'z0,z2,z1,z3', 'lessons: position 0 (z0, z2) then position 1 (z1, z3), ties by id');
  await C.updateLesson(db, 'l-3', {position: 0});
  ok((await C.publishedLessons(db, 'zero')).map(l => l.slug).join() === 'z0,z2,z3,z1', 'changing a position reorders it');
  const t = await C.publishedTree(db);
  ok(t.map(u => u.slug).join() === 'zero,basics,third,second' && t[0].lessons.map(l => l.slug).join() === 'z0,z2,z3,z1', 'the tree has the same order as the single reads');
}

console.log('-- follow-ups: reserved slugs, re-publish, undefined patches');
{
  ok(db.applied.includes('012_curriculum_reserved_slugs.sql'), 'migration 012 is applied');
  const reserved = ['coach', 'story', 'writing', 'pronunciation', 'other'];
  let leaked = null; for (const s of reserved) if (!await refused(() => C.createLesson(db, {unitId: uid, slug: s, title: 'T'}))) leaked = s;
  ok(leaked === null, 'lesson slugs coach, story, writing, pronunciation and other are refused');
  ok(await refused(() => C.updateLesson(db, lid2, {slug: 'story'})) && (await C.getLesson(db, lid2)).slug === 'hotel', 'an update to a reserved slug is refused and changes nothing');
  const near = ['coach-1', 'coaching', 'stories', 'other_2', 'writing1'];
  let okNear = 0; for (const s of near) { const id = await C.createLesson(db, {unitId: uid, slug: s, title: 'T'}); await C.removeLesson(db, id); okNear++; }
  ok(okNear === near.length, 'similar slugs (coach-1, coaching, stories, other_2, writing1) are still allowed');
  const uCoach = await C.createUnit(db, {slug: 'coach', title: 'T'});
  ok(!!uCoach && await C.removeUnit(db, uCoach), 'the reserved names are for lesson slugs only; a unit may use them');
  // re-publish keeps the first published_at; going back to draft and publishing again gives a new one
  await C.setExerciseStatus(db, eid, 'published');
  const first = (await C.getExercise(db, eid)).publishedAt;
  await new Promise(r => setTimeout(r, 25));
  await C.setExerciseStatus(db, eid, 'published');
  ok((await C.getExercise(db, eid)).publishedAt === first && !!first, 'publishing a row that is already published keeps its original published_at');
  await C.setExerciseStatus(db, eid, 'draft');
  await new Promise(r => setTimeout(r, 25));
  await C.setExerciseStatus(db, eid, 'published');
  const second = (await C.getExercise(db, eid)).publishedAt;
  ok(second > first, 'draft, then publish again, sets a new published_at');
  await C.setExerciseStatus(db, eid, 'draft');
  // an explicit undefined in a patch is refused instead of wiping the column
  const keyBefore = JSON.stringify((await C.getExercise(db, eid)).answerKey), contentBefore = JSON.stringify((await C.getExercise(db, eid)).content);
  let all = true;
  for (const p of [{content: undefined}, {answerKey: undefined}, {content: undefined, answerKey: {a: 1}}, {kind: 'x', answerKey: undefined}]) all = all && await refused(() => C.updateExercise(db, eid, p));
  ok(all && await refused(() => C.updateLesson(db, lid2, {title: undefined})) && await refused(() => C.updateUnit(db, uid, {summary: undefined})), 'a patch with an explicit undefined (content, answerKey or any field) is refused');
  const after = await C.getExercise(db, eid);
  ok(JSON.stringify(after.answerKey) === keyBefore && JSON.stringify(after.content) === contentBefore && keyBefore !== '{}', 'a refused patch changed nothing: the answer key and the content are still there');
  ok(await C.updateExercise(db, eid, {answerKey: {}}) && JSON.stringify((await C.getExercise(db, eid)).answerKey) === '{}' && await C.updateExercise(db, eid, {content: {}}), 'an explicit empty object is still allowed (clearing is a deliberate act)');
}

console.log('-- admin writes');
{
  const before = (await C.getLesson(db, lid)).updatedAt;
  await new Promise(r => setTimeout(r, 15));
  ok(await C.updateLesson(db, lid, {title: 'At the cafe (edited)', summary: 'Order a drink'}) && (await C.getLesson(db, lid)).title === 'At the cafe (edited)' && (await C.getLesson(db, lid)).updatedAt > before, 'update changes the fields and moves updated_at');
  ok(await refused(() => C.updateLesson(db, lid, {status: 'published'})) && await refused(() => C.updateUnit(db, uid, {id: 'other'})), 'update refuses fields it does not allow (status goes through set*Status, ids never change)');
  // patch keys that are on every object's prototype chain are not columns: only own keys of the field map count
  const protoPatches = [JSON.parse('{"constructor": 1}'), JSON.parse('{"__proto__": {"title": "x"}}'), JSON.parse('{"toString": 1}'), JSON.parse('{"hasOwnProperty": 1}'), {['constructor']: 'x', title: 'ok'}];
  let protoRefused = true;
  for (const p of protoPatches) protoRefused = protoRefused && await refused(() => C.updateUnit(db, uid, p)) && await refused(() => C.updateLesson(db, lid, p)) && await refused(() => C.updateExercise(db, eid, p));
  ok(protoRefused && (await C.getUnit(db, uid)).title === 'Basics', 'patch keys constructor, __proto__, toString and hasOwnProperty are refused (own keys only) and change nothing');
  ok(await C.updateLesson(db, 'no-such', {title: 'x'}) === false && await C.removeExercise(db, eid) === true && await C.removeExercise(db, eid) === false, 'update and remove report whether a row changed');
  ok(await C.removeLesson(db, lid) === true && await C.getLesson(db, lid) === null, 'a lesson with no exercises can be removed');
  ok((await C.listUnits(db)).length === 4 && (await C.listLessons(db, uid)).map(l => l.slug).join() === 'hotel', 'admin lists include drafts');
}

console.log('-- other tables unchanged, rollback');
ok((await db.query('SELECT count(*) AS n FROM users')).rows[0].n == 0 && ['users', 'orders', 'learning_activities', 'analytics_events'].every(t => tables.includes(t)), 'existing tables are still there and untouched');
await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/012_curriculum_reserved_slugs.down.sql', import.meta.url), 'utf8')));
{
  const id = await C.createLesson(db, {unitId: uid, slug: 'story', title: 'T'});
  ok(!!id && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '012_curriculum_reserved_slugs.sql'")).rows.length === 0, 'the 012 down file removes the reserved-slug rule and its record (a reserved slug is accepted again)');
  await C.removeLesson(db, id);
}
await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/010_curriculum.down.sql', import.meta.url), 'utf8')));
ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name LIKE 'curriculum_%'")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '010_curriculum.sql'")).rows.length === 0, 'the down file removes the three tables and the migration record');
await db.close();

console.log('-- the app does not use it yet');
{
  const {readdir} = await import('node:fs/promises');
  const files = [...(await readdir(new URL('../server/', import.meta.url))).filter(f => f.endsWith('.js')).map(f => '../server/' + f), ...(await readdir(new URL('../client/src/', import.meta.url))).filter(f => /\.(js|jsx)$/.test(f)).map(f => '../client/src/' + f)];
  const users = [];
  for (const f of files) if (/\bcurriculum\./.test(await readFile(new URL(f, import.meta.url), 'utf8'))) users.push(f);
  ok(users.length === 0, `no route or screen reads the curriculum tables yet (learners still use client/src/data.js)${users.length ? ' - FOUND: ' + users.join(', ') : ''}`);
  const data = await readFile(new URL('../client/src/data.js', import.meta.url), 'utf8');
  ok(/export const scenarios/.test(data) && /export const units/.test(data), 'the hard-coded units and scenarios in data.js are untouched');
  const doc = await readFile(new URL('../docs/CURRICULUM.md', import.meta.url), 'utf8');
  ok(/How the switch happens later/.test(doc) && /GET \/api\/curriculum/.test(doc) && /learning_activities\.ref/.test(doc), 'docs/CURRICULUM.md says how the switch happens later');
}

if (failures) { console.error(`\nCurriculum tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCurriculum tests passed.');
process.exit(0);
