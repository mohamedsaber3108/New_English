// Pack 14 (C15): teacher mode. Teachers are verified emails in TEACHER_EMAILS; a class is visible only to its
// teacher and members; the teacher sees shortened names, completions and recent XP, never an email or phone.
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createTeacher, cleanAssignment, isTeacher, teacherModeOn, LIMITS} from '../server/teacher.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const code = async (fn, status) => { try { await fn(); return false; } catch (e) { return e.status === status; } };
const DAY = 86400000, NOW = Date.now();
const saved = {mode: process.env.TEACHER_MODE, emails: process.env.TEACHER_EMAILS};
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const teacher = createTeacher(repo);
const mk = (id, name, extra = {}) => db.tx(q => repo.users.create(q, {id, email: `${id}@example.com`, name, password: 'x', emailVerified: true, ...extra}));
const U = id => ({id, email: `${id}@example.com`, emailVerified: true});
const activity = (userId, xp, at) => ({id: randomUUID(), userId, clientId: null, kind: 'simulation', ref: 'class-test', title: 'Practice', skill: 'Functional English', words: [], summary: '', metrics: {}, xp, day: new Date(at).toISOString().slice(0, 10), createdAt: new Date(at).toISOString()});
try {
  await mk('t-one', 'Tina Teacher'); await mk('t-two', 'Tom Other'); await mk('l-a', 'Alice Example'); await mk('l-b', 'Bob Example');
  await mk('t-unverified', 'Una Verified', {emailVerified: false});

  console.log('-- flag and teacher list');
  delete process.env.TEACHER_MODE; process.env.TEACHER_EMAILS = 't-one@example.com, T-TWO@example.com';
  ok(!teacherModeOn() && !isTeacher(U('t-one')) && (await teacher.status(db, U('t-one'))).enabled === false && await code(() => teacher.createClass(db, U('t-one'), {name: 'Hidden class'}), 404), 'with TEACHER_MODE off nothing works and the page says so');
  const gone = {};
  for (const [name, fn] of Object.entries({join: () => teacher.join(db, U('l-a'), 'ABCD2345'), leave: () => teacher.leave(db, U('l-a'), 'x'), complete: () => teacher.complete(db, U('l-a'), 'x', 'y'), classView: () => teacher.classView(db, U('t-one'), 'x'), addAssignment: () => teacher.addAssignment(db, U('t-one'), 'x', {title: 'Hello', kind: 'custom'}), rotateCode: () => teacher.rotateCode(db, U('t-one'), 'x')})) gone[name] = await code(fn, 404);
  ok(Object.values(gone).every(Boolean), 'with TEACHER_MODE off every action answers 404, not only status and create');
  process.env.TEACHER_MODE = 'on';
  ok(isTeacher(U('t-one')) && isTeacher(U('t-two')) && !isTeacher(U('l-a')) && !isTeacher({...U('t-one'), emailVerified: false}), 'only verified emails in TEACHER_EMAILS are teachers (case-insensitive)');
  ok(await code(() => teacher.createClass(db, U('l-a'), {name: 'My class'}), 403), 'a learner cannot make a class');

  console.log('-- classes and joining');
  const cls = await teacher.createClass(db, U('t-one'), {name: '  Evening <b>group</b>  '});
  ok(/^[A-Z2-9]{8}$/.test(cls.code) && cls.name === 'Evening group', 'a teacher makes a class with a safe name and an 8-character code');
  ok(await code(() => teacher.createClass(db, U('t-one'), {name: 'x'}), 400), 'a class needs a name');
  const manyBefore = (await teacher.status(db, U('t-one'))).classes.length;
  for (let i = manyBefore; i < LIMITS.classes; i++) await teacher.createClass(db, U('t-one'), {name: 'Class ' + i});
  ok(await code(() => teacher.createClass(db, U('t-one'), {name: 'One too many'}), 409), `a teacher can have up to ${LIMITS.classes} classes`);
  ok(await code(() => teacher.join(db, U('l-a'), 'nope'), 400) && await code(() => teacher.join(db, U('l-a'), 'AAAAAAAA'), 404) && await code(() => teacher.join(db, U('t-one'), cls.code), 400), 'bad, unknown and own codes are refused');
  const joined = await Promise.all([teacher.join(db, U('l-a'), cls.code.toLowerCase()), teacher.join(db, U('l-a'), cls.code)]);
  ok(joined.length === 2 && await repo.teacher.memberCount(db, cls.id) === 1, 'joining twice at once adds one member');
  await teacher.join(db, U('l-b'), cls.code);

  console.log('-- assignments');
  ok(await code(() => teacher.addAssignment(db, U('l-a'), cls.id, {title: 'Do this', kind: 'custom'}), 403) && await code(() => teacher.addAssignment(db, U('t-two'), cls.id, {title: 'Do this', kind: 'custom'}), 404), 'a learner or another teacher cannot add assignments');
  ok(await code(() => teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Bad kind', kind: 'virus'}), 400) && await code(() => teacher.addAssignment(db, U('t-one'), cls.id, {title: 'No ref', kind: 'scene'}), 400) && await code(() => teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Odd ref', kind: 'scene', ref: '../x'}), 400) && await code(() => teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Far', kind: 'custom', dueAt: NOW + 900 * DAY}), 400), 'kind, ref and due date are checked');
  ok(cleanAssignment({title: 'Half a day', kind: 'custom', dueAt: NOW + DAY + 0.5}).dueAt === Math.trunc(NOW + DAY + 0.5), 'a fractional due date is made a whole number instead of failing in the database');
  ok(cleanAssignment({title: ' Café <i>order</i> ', kind: 'scene', ref: 'cafe-order', note: 'Try it twice'}).title === 'Café order', 'titles lose markup');
  const a1 = await teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Order at the cafe', kind: 'scene', ref: 'cafe-order', dueAt: NOW + 3 * DAY});
  const a2 = await teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Read the story', kind: 'custom'});
  const mine = (await teacher.status(db, U('l-a'))).joined[0];
  ok(mine.assignments.length === 2 && mine.teacher === 'Tina T.' && mine.assignments.every(a => a.done === false), 'a member sees the class assignments and the teacher short name');
  ok(await code(() => teacher.complete(db, U('t-two'), cls.id, a1.id), 404) && await code(() => teacher.complete(db, U('l-a'), cls.id, randomUUID()), 404), 'a non-member or a made-up assignment cannot be completed');
  ok((await teacher.complete(db, U('l-a'), cls.id, a1.id)).recorded === true && (await teacher.complete(db, U('l-a'), cls.id, a1.id)).recorded === false, 'a learner completes an assignment once');
  const other = await teacher.createClass(db, U('t-two'), {name: 'Other class'});
  ok(await code(() => teacher.complete(db, U('l-a'), other.id, a1.id), 404), 'an assignment cannot be completed through another class');

  console.log('-- what the teacher sees');
  await db.tx(q => repo.learning.insertActivity(q, activity('l-a', 25, NOW - DAY)));
  await db.tx(q => repo.learning.insertActivity(q, activity('l-a', 40, NOW - 20 * DAY)));
  const view = await teacher.classView(db, U('t-one'), cls.id, NOW);
  const alice = view.members.find(m => m.name === 'Alice E.');
  ok(view.assignments.length === 2 && alice && alice.done === 1 && alice.weekXp === 25 && view.totalAssignments === 2, 'the roster shows completions and only the last 7 days of XP');
  ok(!JSON.stringify(view).includes('@example.com') && !JSON.stringify(view).includes('Alice Example') && !JSON.stringify(view).includes('password'), 'no email, full name or other private field is shown to the teacher');
  ok(await code(() => teacher.classView(db, U('t-two'), cls.id), 404) && await code(() => teacher.classView(db, U('l-a'), cls.id), 403), 'another teacher or a learner cannot open the class view');
  ok(await code(() => teacher.rotateCode(db, U('t-two'), cls.id), 404), 'another teacher cannot change the code');
  const rotated = await teacher.rotateCode(db, U('t-one'), cls.id);
  ok(rotated.code !== cls.code && await code(() => teacher.join(db, U('t-two'), cls.code), 404), 'a new class code replaces the old one');

  const many = [];
  for (let i = 0; i < LIMITS.assignments - 2; i++) many.push(await teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Filler ' + i, kind: 'custom'}));
  ok((await teacher.status(db, U('l-a'))).joined[0].assignments.length === LIMITS.assignments && await code(() => teacher.addAssignment(db, U('t-one'), cls.id, {title: 'Too many', kind: 'custom'}), 409), `a member sees all ${LIMITS.assignments} assignments, and the 51st is refused`);
  for (const a of many) await teacher.removeAssignment(db, U('t-one'), a.id);

  console.log('-- leaving, removing, deleting');
  ok(await code(() => teacher.removeMember(db, U('t-two'), cls.id, 'l-b'), 404) && (await teacher.removeMember(db, U('t-one'), cls.id, 'l-b')).ok, 'only the class teacher removes a member');
  ok((await teacher.leave(db, U('l-a'), cls.id)).ok && await code(() => teacher.leave(db, U('l-a'), cls.id), 404), 'a member can leave');
  ok(await code(() => teacher.removeAssignment(db, U('t-two'), a2.id), 404) && (await teacher.removeAssignment(db, U('t-one'), a2.id)).ok, 'only the owner removes an assignment');
  await teacher.join(db, U('l-a'), rotated.code);
  process.env.TEACHER_EMAILS = 't-two@example.com';
  ok(await code(() => teacher.join(db, U('l-b'), rotated.code), 404), 'a class whose teacher left the teacher list cannot take new members');
  process.env.TEACHER_EMAILS = 't-one@example.com, T-TWO@example.com';
  ok(await code(() => teacher.deleteClass(db, U('t-two'), cls.id), 404) && (await teacher.deleteClass(db, U('t-one'), cls.id)).ok, 'only the owner deletes a class');
  ok((await db.query('SELECT count(*) AS n FROM assignments WHERE class_id = $1', [cls.id])).rows[0].n == 0 && (await db.query('SELECT count(*) AS n FROM class_members WHERE class_id = $1', [cls.id])).rows[0].n == 0, 'deleting a class removes its assignments and members');

  console.log('-- member cap');
  const full = await teacher.createClass(db, U('t-two'), {name: 'Full class'});
  await db.tx(async q => { for (let i = 0; i < LIMITS.members; i++) { const id = 'cap-' + i; await repo.users.create(q, {id, email: id + '@example.com', name: 'Cap ' + i, password: 'x'}); await repo.teacher.join(q, full.id, id); } });
  ok(await code(() => teacher.join(db, U('l-b'), full.code), 409), `a class is full at ${LIMITS.members} members`);

  console.log('-- routes');
  const customer = await readFile(new URL('../server/customer.js', import.meta.url), 'utf8');
  ok(/customer\/classes\/join/.test(customer) && /customer\/classes\/:id\/assignments/.test(customer) && /class-join/.test(customer) && /classesTaught/.test(customer), 'the routes, their limits and the export are wired');
} finally {
  if (saved.mode === undefined) delete process.env.TEACHER_MODE; else process.env.TEACHER_MODE = saved.mode;
  if (saved.emails === undefined) delete process.env.TEACHER_EMAILS; else process.env.TEACHER_EMAILS = saved.emails;
  await db.close();
}

const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const names = async () => (await plain.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name);
  const up = await names();
  ok(['classes', 'class_members', 'assignments', 'assignment_completions'].every(t => up.includes(t)) && plain.applied.includes('025_teacher_mode.sql'), 'up: the four class tables and the migration record exist');
  await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/025_teacher_mode.down.sql', import.meta.url), 'utf8')));
  const down = await names();
  ok(['classes', 'class_members', 'assignments', 'assignment_completions'].every(t => !down.includes(t)) && (await plain.query("SELECT 1 FROM schema_migrations WHERE name='025_teacher_mode.sql'")).rows.length === 0, 'down: the class tables and the migration record are gone');
} finally { await plain.close(); }

if (failures) { console.error(`\nPack 14 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 14 tests passed.');
process.exit(0);