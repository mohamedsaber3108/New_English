// C15: teacher mode. Off unless TEACHER_MODE=on. A teacher is a signed-in learner with a verified email that is
// listed in TEACHER_EMAILS (comma separated). The owner decides who teaches; learners cannot make themselves teachers.
// A teacher creates a class and shares its 8-character code. Learners join with it and see the class assignments.
// The teacher sees each member's shortened name, completions, recent XP and last activity, and nothing else:
// no email, phone, review cards or private text.
import {randomInt, randomUUID} from 'node:crypto';
import {shortName, newCode, cleanCode} from './social.js';

export const KINDS = ['scene', 'reader', 'review', 'writing', 'custom'];
export const LIMITS = {classes: 10, members: 100, assignments: 50, title: 120, note: 500, name: 80};
const DAY = 86400000;
export const teacherModeOn = (env = process.env) => env.TEACHER_MODE === 'on';
export const teacherEmails = (env = process.env) => new Set(String(env.TEACHER_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
export const isTeacher = (user, env = process.env) => teacherModeOn(env) && !!user?.emailVerified && teacherEmails(env).has(String(user.email || '').toLowerCase());
const bad = (status, message) => Object.assign(Error(message), {status});
const clean = (v, max) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// Assignment input: a known kind, a short title and note, an optional ref (a scene id or reader text id) and due date.
export function cleanAssignment(body = {}, now = Date.now()) {
  const kind = KINDS.includes(body.kind) ? body.kind : null;
  if (!kind) throw bad(400, `kind must be one of ${KINDS.join(', ')}.`);
  const title = clean(body.title, LIMITS.title);
  if (title.length < 3) throw bad(400, 'Give the assignment a title (at least 3 characters).');
  const ref = body.ref == null || body.ref === '' ? null : clean(body.ref, 60);
  if (ref && !/^[A-Za-z0-9_-]{1,60}$/.test(ref)) throw bad(400, 'ref must be a scene or text id (letters, digits, - or _).');
  if (kind !== 'custom' && kind !== 'review' && kind !== 'writing' && !ref) throw bad(400, `A ${kind} assignment needs a ref.`);
  let dueAt = null;
  if (body.dueAt != null && body.dueAt !== '') {
    dueAt = Math.trunc(Number(body.dueAt));
    if (!Number.isFinite(dueAt) || dueAt < now - DAY || dueAt > now + 365 * DAY) throw bad(400, 'dueAt must be a date within the next year.');
  }
  return {title, kind, ref, note: clean(body.note, LIMITS.note), dueAt};
}

export function createTeacher(repo) {
  const T = repo.teacher;
  const assertTeacher = user => { if (!teacherModeOn()) throw bad(404, 'Classes are not switched on.'); if (!isTeacher(user)) throw bad(403, 'Only teachers can do this.'); };

  async function status(db, user) {
    if (!teacherModeOn()) return {enabled: false};
    const teacher = isTeacher(user);
    const joined = await T.classesFor(db, user.id);
    const out = {enabled: true, teacher, joined: []};
    for (const c of joined) {
      const assignments = await T.assignmentsOf(db, c.id, LIMITS.assignments);
      const done = await T.completedFor(db, user.id, assignments.map(a => a.id));
      out.joined.push({id: c.id, name: c.name, teacher: shortName(c.teacherName), assignments: assignments.map(a => ({id: a.id, title: a.title, kind: a.kind, ref: a.ref, note: a.note, dueAt: a.dueAt, done: done.has(a.id)}))});
    }
    if (teacher) out.classes = await T.classesOf(db, user.id);
    return out;
  }

  async function createClass(db, user, body) {
    assertTeacher(user);
    const name = clean(body?.name, LIMITS.name);
    if (name.length < 3) throw bad(400, 'Give the class a name (at least 3 characters).');
    // The class cap is checked in the same transaction as the insert, under the teacher's row lock.
    for (let i = 0; i < 6; i++) {
      const made = await db.tx(async q => {
        await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
        if (await T.classCount(q, user.id) >= LIMITS.classes) throw bad(409, `You can have up to ${LIMITS.classes} classes.`);
        return T.createClass(q, {id: randomUUID(), teacherId: user.id, name, code: newCode(randomInt)});
      });
      if (made) return made;
    }
    throw bad(503, 'Could not make a class code. Try again.');
  }

  async function rotateCode(db, user, classId) {
    assertTeacher(user);
    for (let i = 0; i < 6; i++) {
      const row = await T.rotateCode(db, String(classId), user.id, newCode(randomInt));
      if (row) return {code: row.code};
      if (!await T.classOwned(db, String(classId), user.id)) throw bad(404, 'Class not found.');
    }
    throw bad(503, 'Could not make a class code. Try again.');
  }

  async function deleteClass(db, user, classId) {
    assertTeacher(user);
    if (!await T.deleteClass(db, String(classId), user.id)) throw bad(404, 'Class not found.');
    return {ok: true};
  }

  async function join(db, user, rawCode) {
    if (!teacherModeOn()) throw bad(404, 'Classes are not switched on.');
    const code = cleanCode(rawCode);
    if (code.length !== 8) throw bad(400, 'Enter the 8-character class code.');
    const cls = await T.classByCode(db, code);
    if (!cls) throw bad(404, 'No class has that code.');
    if (cls.teacherId === user.id) throw bad(400, 'This is your own class.');
    // A class whose teacher is no longer on the teacher list cannot take new members.
    const owner = await repo.users.byId(db, cls.teacherId);
    if (!isTeacher(owner)) throw bad(404, 'No class has that code.');
    return db.tx(async q => {
      // serializes the member cap for this class; a class deleted since the lookup is a plain 404
      if (!(await q.query('SELECT 1 FROM classes WHERE id = $1 FOR UPDATE', [cls.id])).rows.length) throw bad(404, 'No class has that code.');
      if (await T.isMember(q, cls.id, user.id)) return {id: cls.id, name: cls.name, already: true};
      if (await T.memberCount(q, cls.id) >= LIMITS.members) throw bad(409, 'This class is full.');
      await T.join(q, cls.id, user.id);
      return {id: cls.id, name: cls.name};
    });
  }

  async function leave(db, user, classId) {
    if (!teacherModeOn()) throw bad(404, 'Classes are not switched on.');
    if (!await T.leave(db, String(classId), user.id)) throw bad(404, 'You are not in that class.');
    return {ok: true};
  }

  async function addAssignment(db, user, classId, body, now = Date.now()) {
    assertTeacher(user);
    const a = cleanAssignment(body, now);
    return db.tx(async q => {
      await q.query('SELECT 1 FROM classes WHERE id = $1 AND teacher_id = $2 FOR UPDATE', [String(classId), user.id]);
      if (!await T.classOwned(q, String(classId), user.id)) throw bad(404, 'Class not found.');
      if (await T.assignmentCount(q, String(classId)) >= LIMITS.assignments) throw bad(409, `A class can have up to ${LIMITS.assignments} assignments.`);
      return T.createAssignment(q, {id: randomUUID(), classId: String(classId), teacherId: user.id, ...a});
    });
  }

  async function removeAssignment(db, user, assignmentId) {
    assertTeacher(user);
    if (!await T.deleteAssignment(db, String(assignmentId), user.id)) throw bad(404, 'Assignment not found.');
    return {ok: true};
  }

  // The learner marks their own assignment done. Only a member of the assignment's class can; once only.
  async function complete(db, user, classId, assignmentId) {
    if (!teacherModeOn()) throw bad(404, 'Classes are not switched on.');
    if (!await T.isMember(db, String(classId), user.id)) throw bad(404, 'You are not in that class.');
    if (!await T.assignmentInClass(db, String(assignmentId), String(classId))) throw bad(404, 'Assignment not found.');
    return {ok: true, recorded: await T.complete(db, String(assignmentId), user.id)};
  }

  async function removeMember(db, user, classId, learnerId) {
    assertTeacher(user);
    if (!await T.removeMember(db, String(classId), user.id, String(learnerId))) throw bad(404, 'Member not found.');
    return {ok: true};
  }

  async function classView(db, user, classId, now = Date.now()) {
    assertTeacher(user);
    const cls = await T.classOwned(db, String(classId), user.id);
    if (!cls) throw bad(404, 'Class not found.');
    const [assignments, roster] = await Promise.all([T.assignmentsOf(db, cls.id), T.roster(db, cls.id, new Date(now - 7 * DAY).toISOString())]);
    return {
      id: cls.id, name: cls.name, code: cls.code,
      assignments: assignments.map(a => ({id: a.id, title: a.title, kind: a.kind, ref: a.ref, note: a.note, dueAt: a.dueAt, done: a.done})),
      members: roster.map(m => ({id: m.id, name: shortName(m.name), done: m.done, weekXp: m.xp, lastActive: m.lastActive})),
      totalAssignments: assignments.length,
    };
  }

  return {status, createClass, rotateCode, deleteClass, join, leave, addAssignment, removeAssignment, complete, removeMember, classView};
}