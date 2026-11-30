// FE-12 learner home: true numbers only. Pure, so tests/home.test.mjs can run it in Node.
//   sessionsToday  - activities finished today in the learner's own local time (the browser day), from the saved
//                    session list. Streaks use the Cairo day; the screen says "your local time" so the two are not mixed.
//   continueTarget - the one Continue card: where the most recent finished activity lives
//   skillLevels    - every skill estimate (0-100), the same values the Progress page shows
// Practice minutes are not measured anywhere; the home shows the learner's own daily plan, labelled as a plan.

const ROUTE = {coach: 'coach', pronunciation: 'pronunciation', writing: 'writing', story: 'story'};

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function sessionsToday(sessions, now = new Date()) {
  if (!Array.isArray(sessions)) return 0;
  return sessions.filter(s => { const d = validDate(s?.date); return d && sameDay(d, now); }).length;
}

// A Date for a stored value, or null when it cannot be read (never an "Invalid Date" on screen).
export function validDate(v) {
  if (v == null || v === '') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Sessions are saved newest first. The card opens the newest session that still resolves to a page or a scene;
// rows with an unknown id (for example a removed scene) are skipped. Null when none resolves.
export function continueTarget(sessions, scenarios = []) {
  if (!Array.isArray(sessions)) return null;
  for (const s of sessions) {
    if (!s || typeof s.id !== 'string') continue;
    const date = validDate(s.date);
    if (ROUTE[s.id]) return {route: ROUTE[s.id], title: s.title || '', date};
    const scenario = scenarios.find(x => x.id === s.id);
    if (scenario) return {route: 'world', scenario, title: s.title || scenario.title, date};
  }
  return null;
}

// Skill bars only after the placement: before it, the profile holds starting defaults, not estimates of this learner.
export const showSkillEstimates = p => !!p?.assessmentDone;

export function skillLevels(skills) {
  return Object.entries(skills || {}).filter(([, v]) => Number.isFinite(v)).map(([name, v]) => ({name, value: Math.max(0, Math.min(100, Math.round(v)))}));
}
