// C19: SQL for A/B test exposures and outcomes. Outcomes are computed from server-recorded learning activities only.
export const experimentsDb = {
  // One row per learner per experiment; the first variant shown is kept.
  async expose(q, experimentId, userId, variant) {
    const r = await q.query('INSERT INTO experiment_exposures (experiment_id, user_id, variant) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id', [experimentId, userId, variant]);
    return r.rowCount > 0;
  },
  async exposureCount(q, experimentId) { return Number((await q.query('SELECT count(*) AS n FROM experiment_exposures WHERE experiment_id = $1', [experimentId])).rows[0].n); },
  // Per variant: everyone exposed (n) and their XP, and, among learners exposed at least a day before `endIso`, how
  // many came back (a practice activity at least 24 hours after their first exposure and before `endIso`).
  // Practice means real learning rows: imported (legacy) and bonus-XP rows, which automation can add for
  // inactive learners, are left out so a win-back message cannot look like a comeback. Only exposures before
  // `endIso` count, so a test that has stopped is not changed by a slower instance that exposed learners afterwards.
  async outcomes(q, experimentId, endIso) {
    const r = await q.query(`SELECT variant, count(*) AS n, COALESCE(sum(xp), 0) AS xp,
        count(*) FILTER (WHERE eligible) AS eligible, count(*) FILTER (WHERE eligible AND returned) AS returned
      FROM (SELECT e.variant, e.exposed_at <= $2::timestamptz - interval '1 day' AS eligible,
          EXISTS (SELECT 1 FROM learning_activities a WHERE a.user_id = e.user_id AND a.kind NOT IN ('legacy', 'bonus') AND a.created_at >= e.exposed_at + interval '1 day' AND a.created_at < $2::timestamptz) AS returned,
          (SELECT COALESCE(sum(a.xp), 0) FROM learning_activities a WHERE a.user_id = e.user_id AND a.kind NOT IN ('legacy', 'bonus') AND a.created_at >= e.exposed_at AND a.created_at < $2::timestamptz) AS xp
        FROM experiment_exposures e WHERE e.experiment_id = $1 AND e.exposed_at < $2::timestamptz) t GROUP BY variant`, [experimentId, endIso]);
    return Object.fromEntries(r.rows.map(x => [x.variant, {n: Number(x.n), xp: Number(x.xp), eligible: Number(x.eligible), returned: Number(x.returned)}]));
  },
};