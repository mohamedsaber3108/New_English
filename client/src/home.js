// FE-12 learner home: true numbers only. Pure, so tests/home.test.mjs can run it in Node.
//   sessionsToday  - activities finished today (local day), counted from the saved session list
//   continueTarget - the one Continue card: where the most recent finished activity lives
//   skillLevels    - every skill estimate (0-100), the same values the Progress page shows
// Practice minutes are not measured anywhere; the home shows the learner's own daily plan, labelled as a plan.

const ROUTE = {coach: 'coach', pronunciation: 'pronunciation', writing: 'writing', story: 'story'};

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function sessionsToday(sessions, now = new Date()) {
  if (!Array.isArray(sessions)) return 0;
  return sessions.filter(s => { const d = new Date(s?.date); return !Number.isNaN(d.getTime()) && sameDay(d, now); }).length;
}

// Sessions are saved newest first. Returns null when there is nothing to continue (the hero offers a first step).
export function continueTarget(sessions, scenarios = []) {
  const last = Array.isArray(sessions) ? sessions.find(s => s && typeof s.id === 'string') : null;
  if (!last) return null;
  if (ROUTE[last.id]) return {route: ROUTE[last.id], title: last.title || '', date: last.date || null};
  const scenario = scenarios.find(x => x.id === last.id);
  return scenario ? {route: 'world', scenario, title: last.title || scenario.title, date: last.date || null} : null;
}

export function skillLevels(skills) {
  return Object.entries(skills || {}).filter(([, v]) => Number.isFinite(v)).map(([name, v]) => ({name, value: Math.max(0, Math.min(100, Math.round(v)))}));
}
