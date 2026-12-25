// Step 2.8: two small facts read from the learner's own rows, for the reason line and the session report.
export async function topMissed(q, userId, items) {
  const r = (await q.query("SELECT item_id, count(*) AS n FROM error_events WHERE user_id = $1 AND NOT was_right AND created_at > now() - interval '14 days' GROUP BY item_id HAVING count(*) >= 2 ORDER BY 2 DESC, item_id LIMIT 1", [userId])).rows[0], it = r && items.find(x => x.id === r.item_id);
  return it ? {id: it.id, right: it.right.replace(/[.]$/, ''), times: Number(r.n)} : null;
}
// The next review day with cards, in plain words.
export async function comesBack(q, userId, now = Date.now()) {
  const r = (await q.query('SELECT min(due) AS due FROM review_cards WHERE user_id = $1', [userId])).rows[0]; if (r?.due == null) return null;
  const from = Math.max(now, Number(r.due)), days = Math.round((from - now) / 86400000), count = Number((await q.query('SELECT count(*) AS n FROM review_cards WHERE user_id = $1 AND due <= $2', [userId, from + 43200000])).rows[0].n);
  return {count, when: days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`};
}
