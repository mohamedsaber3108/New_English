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
ok(['units', 'lessons', 'exercises'].every(t => tables.includes(t)), 'tables units, lessons and exercises exist');
const cols = async t => (await db.query('SELECT column_name FROM information_schema.columns WHERE table_name = $1', [t])).rows.map(r => r.column_name);
const [uc, lc, ec] = [await cols('units'), await cols('lessons'), await cols('exercises')];
ok(['id', 'slug', 'title', 'position', 'status', 'created_at', 'updated_at'].every(c => uc.includes(c) && lc.includes(c)) && ['id', 'lesson_id', 'kind', 'position', 'content', 'status', 'created_at', 'updated_at'].every(c => ec.includes(c)) && lc.includes('unit_id'), 'ids, order index, status and created / updated times are there on every table');
const idx = (await db.query("SELECT indexname FROM pg_indexes WHERE tablename IN ('units', 'lessons', 'exercises')")).rows.map(r => r.indexname);
ok(['units_status_position_idx', 'lessons_unit_position_idx', 'exercises_lesson_position_idx'].every(i => idx.includes(i)), 'indexes for the order and the parent lookups exist');
const mig = await readFile(new URL('../server/db/migrations/010_curriculum.sql', import.meta.url), 'utf8');
ok(!/ALTER TABLE|DROP |UPDATE \w+ SET|DELETE FROM|INSERT INTO/i.test(mig.replace(/^--.*$/gm, '')) && (mig.match(/^CREATE TABLE (\w+)/gm) || []).join() === 'CREATE TABLE units,CREATE TABLE lessons,CREATE TABLE exercises', 'the migration only creates new tables and indexes (no change to existing tables or data)');
ok((await db.query('SELECT count(*) AS n FROM units')).rows[0].n == 0, 'the tables start empty (nothing is seeded)');

console.log('-- rules in the database');
const uid = await C.createUnit(db, {slug: 'basics', title: 'Basics', level: 'A1', position: 1});
ok(await refused(() => C.createUnit(db, {slug: 'basics', title: 'Again'})), 'a unit slug is unique');
ok(await refused(() => C.createLesson(db, {unitId: 'no-such-unit', slug: 'x', title: 'X'})), 'foreign key: a lesson needs a real unit');
const lid = await C.createLesson(db, {unitId: uid, slug: 'cafe', title: 'At the café', position: 1});
ok(await refused(() => C.createExercise(db, {lessonId: 'no-such-lesson', kind: 'choice'})), 'foreign key: an exercise needs a real lesson');
ok(await refused(() => C.removeUnit(db, uid)) && await refused(() => db.query('DELETE FROM units WHERE id = $1', [uid])), 'foreign key: a unit that has lessons cannot be deleted (RESTRICT)');
ok(await refused(() => db.query("UPDATE units SET status = 'archived' WHERE id = $1", [uid])) && await refused(() => db.query("INSERT INTO units (id, slug, title, position) VALUES ('p', 'p', 'P', -1)")), 'status must be draft or published; position cannot be negative');
const unit = await C.getUnit(db, uid), lesson = await C.getLesson(db, lid);
ok(unit.status === 'draft' && lesson.status === 'draft' && unit.publishedAt === null && !!unit.createdAt && !!unit.updatedAt, 'new rows are drafts with created and updated times');

console.log('-- learner reads hide drafts');
ok((await C.publishedUnits(db)).length === 0 && (await C.publishedTree(db)).length === 0 && await C.publishedLesson(db, 'cafe') === null, 'nothing is published: learner reads return nothing');
const eid = await C.createExercise(db, {lessonId: lid, kind: 'choice', position: 1, content: {prompt: 'Order a coffee', options: ['a', 'b'], answer: 1, answers: [1], solution: 'b', hint: 'be polite'}});
await C.setLessonStatus(db, lid, 'published'); await C.setExerciseStatus(db, eid, 'published');
ok(await C.publishedLesson(db, 'cafe') === null && (await C.publishedLessons(db, 'basics')).length === 0 && (await C.publishedExercises(db, 'cafe')).length === 0, 'a published lesson and exercise inside a DRAFT unit stay hidden');
await C.setUnitStatus(db, uid, 'published');
const [pu, pl, pe] = [await C.publishedUnits(db), await C.publishedLesson(db, 'cafe'), await C.publishedExercises(db, 'cafe')];
ok(pu.length === 1 && pu[0].slug === 'basics' && pu[0].publishedAt && pl?.slug === 'cafe' && pl.unitSlug === 'basics' && pe.length === 1, 'once the unit is published, the published lesson and exercise appear');
ok(JSON.stringify(Object.keys(pe[0].content).sort()) === '["hint","options","prompt"]' && !JSON.stringify(pe[0]).includes('"answer') && !JSON.stringify(pe[0]).includes('solution'), 'the answer key (answer, answers, solution) never reaches a learner');
ok((await C.getExercise(db, eid)).content.answer === 1, 'the admin read still has the answer key');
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

console.log('-- admin writes');
{
  const before = (await C.getLesson(db, lid)).updatedAt;
  await new Promise(r => setTimeout(r, 15));
  ok(await C.updateLesson(db, lid, {title: 'At the cafe (edited)', summary: 'Order a drink'}) && (await C.getLesson(db, lid)).title === 'At the cafe (edited)' && (await C.getLesson(db, lid)).updatedAt > before, 'update changes the fields and moves updated_at');
  ok(await refused(() => C.updateLesson(db, lid, {status: 'published'})) && await refused(() => C.updateUnit(db, uid, {id: 'other'})), 'update refuses fields it does not allow (status goes through set*Status, ids never change)');
  ok(await C.updateLesson(db, 'no-such', {title: 'x'}) === false && await C.removeExercise(db, eid) === true && await C.removeExercise(db, eid) === false, 'update and remove report whether a row changed');
  ok(await C.removeLesson(db, lid) === true && await C.getLesson(db, lid) === null, 'a lesson with no exercises can be removed');
  ok((await C.listUnits(db)).length === 4 && (await C.listLessons(db, uid)).map(l => l.slug).join() === 'hotel', 'admin lists include drafts');
}

console.log('-- other tables unchanged, rollback');
ok((await db.query('SELECT count(*) AS n FROM users')).rows[0].n == 0 && ['users', 'orders', 'learning_activities', 'analytics_events'].every(t => tables.includes(t)), 'existing tables are still there and untouched');
await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/010_curriculum.down.sql', import.meta.url), 'utf8')));
ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name IN ('units', 'lessons', 'exercises')")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '010_curriculum.sql'")).rows.length === 0, 'the down file removes the three tables and the migration record');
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
