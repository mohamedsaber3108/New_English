// K5: per-lesson numbers for the Control Center. Counts only, no learner is named.
// What the database knows: a finished lesson is a learning activity with ref "lesson-<id>" (see client/src/course/course.js).
// A "start" is not recorded per lesson, so "reached" is an estimate and the screen says so:
//   reached(first lesson) = learners with any learning activity;  reached(lesson n) = learners who finished lesson n-1 or n.
//   drop-off = reached - finished. Lessons can be opened in any order, so this is a guide, not an exact funnel.
import {ALL_LESSONS} from '../../client/src/course/courseData.js';
import {learnerDay} from '../learning.js';

const DAY = 86400000, PAIR_LIMIT = 300000;

export async function lessonStats(q, {lessons = ALL_LESSONS, now = Date.now()} = {}) {
  const since = learnerDay(now - 6 * DAY);
  const counts = (await q.query(`SELECT ref, count(*) AS attempts, count(DISTINCT user_id) AS learners,
      count(DISTINCT user_id) FILTER (WHERE day >= $1) AS learners7, max(day) AS last_day
    FROM learning_activities WHERE ref LIKE 'lesson-%' AND kind <> 'legacy' GROUP BY ref`, [since])).rows;
  const active = Number((await q.query("SELECT count(DISTINCT user_id) AS n FROM learning_activities WHERE kind <> 'legacy'")).rows[0]?.n || 0);
  const pairs = (await q.query(`SELECT DISTINCT user_id, ref FROM learning_activities WHERE ref LIKE 'lesson-%' AND kind <> 'legacy' LIMIT ${PAIR_LIMIT}`)).rows;
  const byRef = new Map(counts.map(r => [r.ref, r]));
  const done = new Map();
  for (const p of pairs) { if (!done.has(p.ref)) done.set(p.ref, new Set()); done.get(p.ref).add(p.user_id); }
  let prev = null;
  const out = lessons.map(l => {
    const ref = 'lesson-' + l.id, mine = done.get(ref) || new Set(), c = byRef.get(ref);
    const finished = mine.size;
    let reached;
    if (prev === null) reached = Math.max(active, finished);
    else { const u = new Set(prev); for (const x of mine) u.add(x); reached = u.size; }
    prev = mine;
    const dropOff = Math.max(0, reached - finished);
    return {id: l.id, unit: l.unit, level: l.level, index: l.index, title: l.title, reached, finished, dropOff,
      dropOffPct: reached ? Math.round(100 * dropOff / reached) : null,
      attempts: c ? Number(c.attempts) : 0, last7: c ? Number(c.learners7) : 0, lastDay: c?.last_day || null};
  });
  const known = new Set(lessons.map(l => 'lesson-' + l.id));
  return {lessons: out, totals: {activeLearners: active, lessonLearners: new Set(pairs.filter(p => known.has(p.ref)).map(p => p.user_id)).size, since}, truncated: pairs.length >= PAIR_LIMIT};
}
