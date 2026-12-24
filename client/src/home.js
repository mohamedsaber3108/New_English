// FE-12 learner home: true numbers only. Pure, so tests/home.test.mjs can run it in Node.
//   sessionsToday  - activities finished today in the learner's own local time (the browser day), from the saved
//                    session list. Streaks use the Cairo day; the screen says "your local time" so the two are not mixed.
//   continueTarget - the one Continue card: where the most recent finished activity lives
//   skillStates    - every skill with what is known about it: not measured, a first estimate, or a number (0-100)
//   focusSkill     - the measured skill to work on, or null when nothing is measured yet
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

// From 4 pieces of evidence a skill shows its number; with fewer it says "First estimate"; with none it is not measured.
export const ENOUGH_EVIDENCE = 4;
export const SKILL_NAMES = ['Speaking', 'Listening', 'Reading', 'Writing', 'Grammar', 'Vocabulary', 'Pronunciation', 'Fluency'];
const MEASURED_BY = {Speaking: 'situations', Listening: 'course', Reading: 'reader', Writing: 'writing', Grammar: 'placement', Vocabulary: 'placement', Pronunciation: 'pronunciation', Fluency: 'situations'};
const PLACEMENT_ITEMS = {Grammar: 2, Vocabulary: 2, Reading: 1, Listening: 1}; // the six questions of the first check
const LOCAL = {Speaking: ['Speaking', 'Conversation', 'Functional English'], Reading: ['Reading'], Writing: ['Writing'], Pronunciation: ['Pronunciation']};

// The server sends skillEvidence with the progress; a guest's own counts are used without it.
export function skillStates(p) {
  return SKILL_NAMES.map(name => {
    const server = p?.skillEvidence?.[name];
    const evidence = server ? Number(server.evidence) || 0 : (p?.assessmentDone ? PLACEMENT_ITEMS[name] || 0 : 0) + (LOCAL[name] || []).reduce((n, k) => n + (Number(p?.evidence?.[k]) || 0), 0);
    const raw = server ? server.value : p?.skills?.[name], known = evidence > 0 && Number.isFinite(raw);
    return {name, state: !known ? 'none' : evidence < ENOUGH_EVIDENCE ? 'first' : 'measured', value: known ? Math.max(0, Math.min(100, Math.round(raw))) : null, measure: MEASURED_BY[name]};
  });
}
export function focusSkill(p) {
  const known = skillStates(p).filter(s => s.state !== 'none').sort((a, b) => a.value - b.value);
  return known[0]?.name || null;
}
