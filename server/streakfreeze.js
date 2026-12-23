// STATUS 4.7: a streak freeze the learner uses on purpose (one per week) and a daily goal in minutes. Off unless STREAK_FREEZE=on.
// Leaf module: it imports nothing from the learning code, so learning.js and stage3/service.js can use it without a cycle.
// State is one meta row per learner: {days: [frozen day, ...newest first, at most 30], goal: minutes | null}.
export const streakFreezeEnabled = (env = process.env) => String(env.STREAK_FREEZE || '').toLowerCase() === 'on';
export const freezeKey = userId => `streak-freeze:${userId}`;
export const MIN_GOAL = 5, MAX_GOAL = 120;

const DAY = 86400000;
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const prevDay = d => new Date(Date.parse(d + 'T12:00:00Z') - DAY).toISOString().slice(0, 10);
// Monday to Sunday containing this day (the league and duel week). Returns {start, end} with end exclusive.
export function weekOf(day) {
  const t = Date.parse(day + 'T12:00:00Z'), dow = (new Date(t).getUTCDay() + 6) % 7;
  return {start: new Date(t - dow * DAY).toISOString().slice(0, 10), end: new Date(t - dow * DAY + 7 * DAY).toISOString().slice(0, 10)};
}

export const cleanState = v => ({
  days: Array.isArray(v?.days) ? [...new Set(v.days.filter(isDay))].sort().reverse().slice(0, 30) : [],
  goal: Number.isInteger(v?.goal) && v.goal >= MIN_GOAL && v.goal <= MAX_GOAL ? v.goal : null
});
export async function readState(q, userId) {
  return cleanState((await q.query('SELECT value FROM meta WHERE key = $1', [freezeKey(userId)])).rows[0]?.value);
}
// Frozen days, newest first. Never throws: a failed read must not break the learner's progress.
export async function readFrozen(q, userId) {
  try { return (await readState(q, userId)).days; } catch { return []; }
}
// The learner's active days (newest first) plus the days they froze.
export const mergeDays = (daysDesc, frozen) => frozen?.length ? [...new Set([...daysDesc, ...frozen])].sort().reverse() : daysDesc;

// Can the learner freeze yesterday? {ok, day} or {ok: false, reason}. activeDays: a Set of days with learning activity.
export function freezeCheck(state, activeDays, today) {
  const day = prevDay(today);
  if (activeDays.has(day) || state.days.includes(day)) return {ok: false, reason: 'not_missed'};
  if (!activeDays.has(prevDay(day)) && !state.days.includes(prevDay(day))) return {ok: false, reason: 'no_streak'};
  const w = weekOf(day);
  if (state.days.some(d => d >= w.start && d < w.end)) return {ok: false, reason: 'used_this_week'};
  return {ok: true, day};
}
