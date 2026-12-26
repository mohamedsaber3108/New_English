// Step 2.4 (SAY_AGAIN=on): the same task a second time. The browser marks an activity with its task key and attempt number
// (metrics.task, metrics.attempt, metrics.first); a week later the task comes back once as "your scene from last week".
import {learnerDay} from '../learning.js';

export const sayAgainOn = (env = process.env) => env.SAY_AGAIN === 'on';
export const TASK_RE = /^(situation|writing|voice|coach):[a-z0-9-]{1,60}$/;
export const AGAIN_AFTER = 7, AGAIN_UNTIL = 21;

// The newest task done 7 to 21 days ago and not done since.
export async function lastWeek(q, userId, now = Date.now()) {
  const day = n => new Date(now - n * 86400000).toISOString();
  const r = (await q.query(`SELECT metrics->>'task' AS task, max(title) AS title, max(created_at) AS at FROM learning_activities
      WHERE user_id = $1 AND created_at > $2 AND metrics->>'task' IS NOT NULL GROUP BY metrics->>'task' HAVING max(created_at) <= $3 ORDER BY max(created_at) DESC LIMIT 5`, [userId, day(AGAIN_UNTIL), day(AGAIN_AFTER)])).rows.find(x => TASK_RE.test(x.task));
  return r ? {task: r.task, title: r.title, day: learnerDay(new Date(r.at).getTime())} : null;
}
export function registerAgain(router, {customer, fail}) {
  router.get('/platform/again', customer.requireUser, async (req, res) => {
    if (!sayAgainOn()) return res.status(404).json({error: 'This part is not open yet.'});
    try { res.setHeader('Cache-Control', 'private, no-store'); res.json({again: await lastWeek(await customer.db(), req.customer.id)}); } catch (e) { fail(res, e); }
  });
}
