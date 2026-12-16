// C15: teacher mode. All SQL for classes, members, assignments and completions.
// A class is visible only to its teacher and its members. Every function names the caller, so ownership is checked in SQL.
const iso = v => (v ? new Date(v).toISOString() : null);
const num = v => (v === null || v === undefined ? null : Number(v));
const toClass = r => r && {id: r.id, teacherId: r.teacher_id, name: r.name, code: r.code, createdAt: iso(r.created_at)};
const toAssignment = r => r && {id: r.id, classId: r.class_id, teacherId: r.teacher_id, title: r.title, kind: r.kind, ref: r.ref, note: r.note, dueAt: num(r.due_at), createdAt: iso(r.created_at)};

export const teacher = {
  async classCount(q, teacherId) { return Number((await q.query('SELECT count(*) AS n FROM classes WHERE teacher_id = $1', [teacherId])).rows[0].n); },
  async createClass(q, c) {
    const r = await q.query('INSERT INTO classes (id, teacher_id, name, code) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING *', [c.id, c.teacherId, c.name, c.code]);
    return toClass(r.rows[0]);
  },
  async classesOf(q, teacherId) {
    const r = await q.query('SELECT c.*, (SELECT count(*) FROM class_members m WHERE m.class_id = c.id) AS members FROM classes c WHERE c.teacher_id = $1 ORDER BY c.created_at DESC LIMIT 50', [teacherId]);
    return r.rows.map(x => ({...toClass(x), members: Number(x.members)}));
  },
  async classOwned(q, classId, teacherId) { return toClass((await q.query('SELECT * FROM classes WHERE id = $1 AND teacher_id = $2', [classId, teacherId])).rows[0]); },
  async classByCode(q, code) { return toClass((await q.query('SELECT * FROM classes WHERE code = $1', [code])).rows[0]); },
  async rotateCode(q, classId, teacherId, code) {
    const r = await q.query('UPDATE classes SET code = $3 WHERE id = $1 AND teacher_id = $2 AND NOT EXISTS (SELECT 1 FROM classes WHERE code = $3) RETURNING *', [classId, teacherId, code]);
    return toClass(r.rows[0]);
  },
  async deleteClass(q, classId, teacherId) { return (await q.query('DELETE FROM classes WHERE id = $1 AND teacher_id = $2', [classId, teacherId])).rowCount > 0; },
  async memberCount(q, classId) { return Number((await q.query('SELECT count(*) AS n FROM class_members WHERE class_id = $1', [classId])).rows[0].n); },
  async join(q, classId, learnerId) {
    const r = await q.query('INSERT INTO class_members (class_id, learner_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING class_id', [classId, learnerId]);
    return r.rowCount > 0;
  },
  async leave(q, classId, learnerId) { return (await q.query('DELETE FROM class_members WHERE class_id = $1 AND learner_id = $2', [classId, learnerId])).rowCount > 0; },
  async removeMember(q, classId, teacherId, learnerId) {
    const r = await q.query('DELETE FROM class_members WHERE class_id = $1 AND learner_id = $3 AND EXISTS (SELECT 1 FROM classes c WHERE c.id = $1 AND c.teacher_id = $2)', [classId, teacherId, learnerId]);
    return r.rowCount > 0;
  },
  async classesFor(q, learnerId) {
    const r = await q.query('SELECT c.id, c.name, u.name AS teacher_name FROM class_members m JOIN classes c ON c.id = m.class_id JOIN users u ON u.id = c.teacher_id WHERE m.learner_id = $1 ORDER BY m.joined_at DESC LIMIT 20', [learnerId]);
    return r.rows.map(x => ({id: x.id, name: x.name, teacherName: x.teacher_name}));
  },
  async completionsOf(q, learnerId) {
    const r = await q.query('SELECT c.assignment_id, c.completed_at FROM assignment_completions c WHERE c.learner_id = $1 ORDER BY c.completed_at DESC LIMIT 500', [learnerId]);
    return r.rows.map(x => ({assignmentId: x.assignment_id, completedAt: iso(x.completed_at)}));
  },
  async isMember(q, classId, learnerId) { return (await q.query('SELECT 1 FROM class_members WHERE class_id = $1 AND learner_id = $2', [classId, learnerId])).rows.length > 0; },
  async assignmentCount(q, classId) { return Number((await q.query('SELECT count(*) AS n FROM assignments WHERE class_id = $1', [classId])).rows[0].n); },
  async createAssignment(q, a) {
    await q.query('INSERT INTO assignments (id, class_id, teacher_id, title, kind, ref, note, due_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [a.id, a.classId, a.teacherId, a.title, a.kind, a.ref, a.note, a.dueAt]);
    return a;
  },
  async assignmentsOf(q, classId, limit = 50) {
    const r = await q.query('SELECT a.*, (SELECT count(*) FROM assignment_completions c WHERE c.assignment_id = a.id) AS done FROM assignments a WHERE a.class_id = $1 ORDER BY a.created_at DESC LIMIT $2', [classId, Math.min(100, Math.max(1, limit))]);
    return r.rows.map(x => ({...toAssignment(x), done: Number(x.done)}));
  },
  async assignmentInClass(q, assignmentId, classId) { return toAssignment((await q.query('SELECT * FROM assignments WHERE id = $1 AND class_id = $2', [assignmentId, classId])).rows[0]); },
  async deleteAssignment(q, assignmentId, teacherId) { return (await q.query('DELETE FROM assignments WHERE id = $1 AND teacher_id = $2', [assignmentId, teacherId])).rowCount > 0; },
  async complete(q, assignmentId, learnerId) {
    const r = await q.query('INSERT INTO assignment_completions (assignment_id, learner_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING assignment_id', [assignmentId, learnerId]);
    return r.rowCount > 0;
  },
  async completedFor(q, learnerId, assignmentIds) {
    if (!assignmentIds.length) return new Set();
    const r = await q.query(`SELECT assignment_id FROM assignment_completions WHERE learner_id = $1 AND assignment_id IN (${assignmentIds.map((_, i) => '$' + (i + 2)).join(',')})`, [learnerId, ...assignmentIds]);
    return new Set(r.rows.map(x => x.assignment_id));
  },
  // Teacher's progress view: one row per member, with their completions for the class's assignments and the XP the
  // server recorded since `sinceIso` (the service passes 7 days ago; first name plus initial is applied there).
  async roster(q, classId, sinceIso) {
    const r = await q.query(`SELECT u.id, u.name, m.joined_at,
        (SELECT count(*) FROM assignment_completions c JOIN assignments a ON a.id = c.assignment_id WHERE a.class_id = $1 AND c.learner_id = u.id) AS done,
        (SELECT COALESCE(sum(l.xp), 0) FROM learning_activities l WHERE l.user_id = u.id AND l.kind <> 'legacy' AND l.created_at >= $2::timestamptz) AS xp,
        (SELECT max(l.created_at) FROM learning_activities l WHERE l.user_id = u.id AND l.kind <> 'legacy') AS last_at
      FROM class_members m JOIN users u ON u.id = m.learner_id WHERE m.class_id = $1 ORDER BY u.name LIMIT 200`, [classId, sinceIso]);
    return r.rows.map(x => ({id: x.id, name: x.name, joinedAt: iso(x.joined_at), done: Number(x.done), xp: Number(x.xp), lastActive: iso(x.last_at)}));
  },
};