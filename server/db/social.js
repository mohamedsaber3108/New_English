// C14: friends and duels. All SQL for friend codes, requests and seven-day XP races.
// Friend codes are random and shareable; no email address is ever needed to add a friend.
const iso = v => (v ? new Date(v).toISOString() : null);
const num = v => (v === null || v === undefined ? null : Number(v));
const toFriendship = r => r && {id: Number(r.id), requesterId: r.requester_id, addresseeId: r.addressee_id, status: r.status, createdAt: iso(r.created_at), respondedAt: iso(r.responded_at)};
const toDuel = r => r && {id: r.id, challengerId: r.challenger_id, opponentId: r.opponent_id, startsAt: num(r.starts_at), endsAt: num(r.ends_at), createdAt: iso(r.created_at)};

export const social = {
  async code(q, userId) { return (await q.query('SELECT code FROM friend_codes WHERE user_id = $1', [userId])).rows[0]?.code || null; },
  // The code index is the last word on collisions. Replacing a code first frees the user's own row, so a clash can
  // only be with another learner's code; the service then tries a fresh one.
  async setCode(q, userId, code) {
    await q.query('DELETE FROM friend_codes WHERE user_id = $1', [userId]);
    const r = await q.query('INSERT INTO friend_codes (user_id, code) VALUES ($1,$2) ON CONFLICT (code) DO NOTHING RETURNING code', [userId, code]);
    return r.rows[0]?.code || null;
  },
  async userByCode(q, code) { return (await q.query('SELECT u.id, u.name FROM friend_codes c JOIN users u ON u.id = c.user_id WHERE c.code = $1', [code])).rows[0] || null; },
  async userName(q, userId) { return (await q.query('SELECT name FROM users WHERE id = $1', [userId])).rows[0]?.name || null; },
  async pair(q, a, b) {
    const r = await q.query('SELECT * FROM friendships WHERE LEAST(requester_id, addressee_id) = LEAST($1::text, $2::text) AND GREATEST(requester_id, addressee_id) = GREATEST($1::text, $2::text)', [a, b]);
    return toFriendship(r.rows[0]);
  },
  async insertRequest(q, a, b) {
    const r = await q.query("INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1,$2,'pending') ON CONFLICT DO NOTHING RETURNING *", [a, b]);
    return r.rows[0] ? toFriendship(r.rows[0]) : null;
  },
  // Locks the one row for a pair while a duel is created, so two clicks cannot start two races.
  async pairForUpdate(q, a, b) {
    const r = await q.query('SELECT * FROM friendships WHERE LEAST(requester_id, addressee_id) = LEAST($1::text, $2::text) AND GREATEST(requester_id, addressee_id) = GREATEST($1::text, $2::text) FOR UPDATE', [a, b]);
    return toFriendship(r.rows[0]);
  },
  async reopenRequest(q, id, a, b) {
    const r = await q.query("UPDATE friendships SET requester_id = $2, addressee_id = $3, status = 'pending', created_at = now(), responded_at = NULL WHERE id = $1 RETURNING *", [id, a, b]);
    return toFriendship(r.rows[0]);
  },
  async respond(q, id, userId, status) {
    const r = await q.query("UPDATE friendships SET status = $3, responded_at = now() WHERE id = $1 AND addressee_id = $2 AND status = 'pending' RETURNING *", [id, userId, status]);
    return toFriendship(r.rows[0]);
  },
  async friends(q, userId) {
    const r = await q.query("SELECT u.id, u.name FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END WHERE (f.requester_id = $1 OR f.addressee_id = $1) AND f.status = 'accepted' ORDER BY u.name LIMIT 200", [userId]);
    return r.rows.map(x => ({id: x.id, name: x.name}));
  },
  async incoming(q, userId) {
    const r = await q.query("SELECT f.*, u.name FROM friendships f JOIN users u ON u.id = f.requester_id WHERE f.addressee_id = $1 AND f.status = 'pending' ORDER BY f.created_at LIMIT 100", [userId]);
    return r.rows.map(x => ({...toFriendship(x), name: x.name}));
  },
  async outgoing(q, userId) {
    const r = await q.query("SELECT f.*, u.name FROM friendships f JOIN users u ON u.id = f.addressee_id WHERE f.requester_id = $1 AND f.status = 'pending' ORDER BY f.created_at LIMIT 100", [userId]);
    return r.rows.map(x => ({...toFriendship(x), name: x.name}));
  },
  async remove(q, userId, otherId) {
    const r = await q.query("DELETE FROM friendships WHERE (requester_id = $1 AND addressee_id = $2 OR requester_id = $2 AND addressee_id = $1) AND status = 'accepted'", [userId, otherId]);
    return r.rowCount > 0;
  },
  async duelById(q, id) {
    const r = await q.query('SELECT * FROM duels WHERE id = $1', [id]);
    return toDuel(r.rows[0]);
  },
  async activeDuel(q, a, b, now) {
    const r = await q.query('SELECT * FROM duels WHERE ((challenger_id = $1 AND opponent_id = $2) OR (challenger_id = $2 AND opponent_id = $1)) AND starts_at <= $3 AND ends_at > $3 ORDER BY starts_at DESC LIMIT 1', [a, b, now]);
    return toDuel(r.rows[0]);
  },
  async createDuel(q, d) {
    await q.query('INSERT INTO duels (id, challenger_id, opponent_id, starts_at, ends_at) VALUES ($1,$2,$3,$4,$5)', [d.id, d.challengerId, d.opponentId, d.startsAt, d.endsAt]);
    return d;
  },
  async duelsFor(q, userId, limit = 10) {
    const r = await q.query('SELECT * FROM duels WHERE challenger_id = $1 OR opponent_id = $1 ORDER BY starts_at DESC LIMIT $2', [userId, Math.min(50, Math.max(1, limit))]);
    return r.rows.map(toDuel);
  },
  async xpForDays(q, ids, startDay, endDay) {
    if (!ids.length) return {};
    const params = [...ids, startDay, endDay];
    const r = await q.query(`SELECT user_id, COALESCE(sum(xp), 0) AS xp FROM learning_activities WHERE user_id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')}) AND day >= $${ids.length + 1} AND day < $${ids.length + 2} AND kind <> 'legacy' GROUP BY user_id`, params);
    return Object.fromEntries(r.rows.map(x => [x.user_id, Number(x.xp)]));
  },
  async xpForUsers(q, ids, startIso, endIso) {
    if (!ids.length) return {};
    const params = [...ids, startIso, endIso];
    const r = await q.query(`SELECT user_id, COALESCE(sum(xp), 0) AS xp FROM learning_activities WHERE user_id IN (${ids.map((_, i) => '$' + (i + 1)).join(',')}) AND created_at >= $${ids.length + 1}::timestamptz AND created_at < $${ids.length + 2}::timestamptz AND kind <> 'legacy' GROUP BY user_id`, params);
    return Object.fromEntries(r.rows.map(x => [x.user_id, Number(x.xp)]));
  },
};