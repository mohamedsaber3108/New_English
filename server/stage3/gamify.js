// Stage 3 gamification engine: levels from XP, achievements, weekly leagues and daily-goal rings. Pure.
// Inputs are plain numbers so the same rules run on the server (from stored records) and in the browser.

export const DEFAULT_GAMIFY_CONFIG = {levelBase: 120, levelGrowth: 1.18, dailyGoalXp: 50, leagueSize: 20, promote: 5, demote: 5, achievementsOn: true, confetti: true};

// XP needed to go from level n to n+1 grows geometrically. level(0 XP) = 1.
export function levelFromXp(xp, config = {}) {
  const c = {...DEFAULT_GAMIFY_CONFIG, ...config};
  let level = 1, need = c.levelBase, left = Math.max(0, Math.floor(Number(xp) || 0));
  while (left >= need && level < 200) { left -= need; level++; need = Math.round(need * c.levelGrowth); }
  return {level, into: left, need, progress: Math.round((left / need) * 100), title: levelTitle(level)};
}
export const levelTitle = level => level >= 40 ? 'Legend' : level >= 30 ? 'Master' : level >= 22 ? 'Expert' : level >= 15 ? 'Fluent speaker' : level >= 10 ? 'Confident speaker' : level >= 6 ? 'Explorer' : level >= 3 ? 'Rising learner' : 'Newcomer';

// stats: {xp, streak, sessions, situationsDone, situationStars3, pronunciationBest, pronunciationAttempts, reviewsDone, wordsKnown, challengesDone, perfectDays}
// Each achievement is "stat reaches target". The text may name the number as {n}. The team can change a title and a
// target (Control Center > Gamification > Achievements): `achievementEdits` is {id: {title?, target?}}. An achievement
// whose text names no number ("fixed") keeps its target. Targets stay inside [min, max] so a typo cannot make an
// achievement impossible or free.
export const ACHIEVEMENTS = [
  {id: 'first-step', title: 'First step', desc: 'Finish your first activity.', icon: 'Sprout', stat: 'sessions', target: 1, fixed: true},
  {id: 'streak-3', title: 'Warming up', desc: 'Keep a {n}-day streak.', icon: 'Flame', stat: 'streak', target: 3, min: 2, max: 365},
  {id: 'streak-7', title: 'One full week', desc: 'Keep a {n}-day streak.', icon: 'Flame', stat: 'streak', target: 7, min: 2, max: 365},
  {id: 'streak-30', title: 'Unstoppable', desc: 'Keep a {n}-day streak.', icon: 'Flame', stat: 'streak', target: 30, min: 2, max: 365},
  {id: 'xp-500', title: 'Five hundred', desc: 'Earn {n} XP.', icon: 'Zap', stat: 'xp', target: 500, min: 50, max: 1000000},
  {id: 'xp-2500', title: 'Powerhouse', desc: 'Earn {n} XP.', icon: 'Zap', stat: 'xp', target: 2500, min: 50, max: 1000000},
  {id: 'talker', title: 'Conversation starter', desc: 'Complete {n} situations.', icon: 'MessagesSquare', stat: 'situationsDone', target: 3, min: 1, max: 1000},
  {id: 'role-master', title: 'Role-play master', desc: 'Get 3 stars in {n} situations.', icon: 'Award', stat: 'situationStars3', target: 5, min: 1, max: 1000},
  {id: 'clear-voice', title: 'Clear voice', desc: 'Score {n}+ in pronunciation.', icon: 'AudioLines', stat: 'pronunciationBest', target: 90, min: 50, max: 100},
  {id: 'mic-regular', title: 'Mic regular', desc: 'Make {n} pronunciation attempts.', icon: 'Mic', stat: 'pronunciationAttempts', target: 25, min: 1, max: 10000},
  {id: 'word-keeper', title: 'Word keeper', desc: 'Review {n} words.', icon: 'Layers3', stat: 'reviewsDone', target: 50, min: 1, max: 100000},
  {id: 'challenger', title: 'Daily challenger', desc: 'Finish {n} daily challenges.', icon: 'Target', stat: 'challengesDone', target: 5, min: 1, max: 1000},
];
export const ACHIEVEMENT_EDIT_MAX_TITLE = 40;
const fmtN = x => Number(x).toLocaleString('en-US');
const achievementById = id => (typeof id === 'string' ? ACHIEVEMENTS.find(a => a.id === id) : null);

// What the Control Center shows: the built-in definition with its limits.
export const ACHIEVEMENT_CATALOG = ACHIEVEMENTS.map(({id, title, desc, icon, stat, target, fixed, min, max}) => ({id, title, desc, icon, stat, target, fixed: !!fixed, min: fixed ? target : min, max: fixed ? target : max}));

// Checks and normalises the edits (used by the Control Center). Throws an Error naming the problem. Values equal to the
// built-in ones are dropped, so an edit that changes nothing is not stored.
export function cleanAchievementEdits(value, path = 'achievementEdits') {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw Error(`${path} must be an object of {id: {title, target}}.`);
  const out = {}, entries = Object.entries(value);
  if (entries.length > ACHIEVEMENTS.length) throw Error(`${path} has too many entries.`);
  for (const [id, e] of entries) {
    const a = achievementById(id);
    if (!a || !Object.hasOwn(value, id)) throw Error(`${path}: "${id}" is not an achievement.`);
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw Error(`${path}.${id} must be {title, target}.`);
    const edit = {};
    if (e.title !== undefined) {
      if (typeof e.title !== 'string') throw Error(`${path}.${id}.title must be text.`);
      const t = e.title.replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim();
      if (t.length < 2 || t.length > ACHIEVEMENT_EDIT_MAX_TITLE) throw Error(`${path}.${id}.title must be 2 to ${ACHIEVEMENT_EDIT_MAX_TITLE} characters.`);
      if (t !== a.title) edit.title = t;
    }
    if (e.target !== undefined) {
      if (typeof e.target !== 'number') throw Error(`${path}.${id}.target must be a number.`);
      const x = e.target;
      if (a.fixed) { if (x !== a.target) throw Error(`${path}.${id}: this achievement has no number to change.`); }
      else {
        if (!Number.isInteger(x) || x < a.min || x > a.max) throw Error(`${path}.${id}.target must be a whole number from ${a.min} to ${a.max}.`);
        if (x !== a.target) edit.target = x;
      }
    }
    if (Object.keys(edit).length) out[id] = edit;
  }
  return out;
}

const n = v => Math.max(0, Number(v) || 0);
export function achievements(stats = {}, config = {}) {
  const c = {...DEFAULT_GAMIFY_CONFIG, ...config};
  if (!c.achievementsOn) return [];
  const s = Object.fromEntries(['xp', 'streak', 'sessions', 'situationsDone', 'situationStars3', 'pronunciationBest', 'pronunciationAttempts', 'reviewsDone', 'challengesDone'].map(k => [k, n(stats[k])]));
  // Upgrade 16: the team can hide achievements (Control Center > Gamification).
  const hidden = new Set(Array.isArray(c.hiddenAchievements) ? c.hiddenAchievements : []);
  // D16: and change a title or a target. A stored edit that is no longer valid is ignored, never trusted.
  let edits = {};
  try { edits = cleanAchievementEdits(c.achievementEdits); } catch { edits = {}; }
  return ACHIEVEMENTS.filter(a => !hidden.has(a.id)).map(a => {
    const e = edits[a.id] || {}, target = e.target ?? a.target;
    return {id: a.id, title: e.title ?? a.title, desc: a.desc.replace('{n}', fmtN(target)), icon: a.icon, target, unlocked: s[a.stat] >= target};
  });
}

// Newly unlocked ids between two stat snapshots (for the celebration animation).
export const newlyUnlocked = (before, after, config) => { const was = new Set(achievements(before, config).filter(a => a.unlocked).map(a => a.id)); return achievements(after, config).filter(a => a.unlocked && !was.has(a.id)); };

export const LEAGUES = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond'];
const TOP_TIER = LEAGUES.length - 1;
const tierOf = v => Math.min(TOP_TIER, Math.max(0, Math.trunc(Number(v)) || 0));
// Equal XP keeps the order the caller gave (the server lists equal XP by learner id), so the screen and the Monday move agree.
const byXp = (a, b) => n(b.weekXp) - n(a.weekXp);
// Where each place in one league ends up on Monday. The top `promote` places go up and the bottom `demote` places
// go down, but only when the league is big enough to have a middle (more than promote + demote people), the top
// league has nothing above it and the bottom league has nothing below it. One rule feeds the screen and the weekly
// move, so the colours a learner sees are exactly what happens.
export function leagueZones(count, tier, config = {}) {
  const c = {...DEFAULT_GAMIFY_CONFIG, ...config}, t = tier == null ? null : tierOf(tier); // no tier given: both zones
  const up = Math.max(0, Math.trunc(Number(c.promote)) || 0), down = Math.max(0, Math.trunc(Number(c.demote)) || 0), big = count > up + down;
  return rank => big && rank <= up && (t === null || t < TOP_TIER) ? 'promote' : big && rank > count - down && (t === null || t > 0) ? 'demote' : 'stay';
}
// rows: [{id, name, weekXp}] of ONE league -> sorted with rank and zone ('promote' | 'stay' | 'demote'). The zones
// use the whole league; only the first `leagueSize` places (and the caller, marked me) are returned.
export function leagueTable(rows, config = {}, tier) {
  const c = {...DEFAULT_GAMIFY_CONFIG, ...config}, sorted = [...rows].sort(byXp), zone = leagueZones(sorted.length, tier, c);
  return sorted.map((r, i) => ({...r, rank: i + 1, zone: zone(i + 1)})).filter(r => r.rank <= c.leagueSize || r.me);
}
// rows: [{id, tier, weekXp}] for the learners who earned XP in the finished week -> the moves to make.
// Learners with no XP that week are not in the table and stay where they are.
export function settleLeague(rows, config = {}) {
  const by = new Map(), moves = [];
  for (const r of rows) { if (!(n(r.weekXp) > 0)) continue; const t = tierOf(r.tier); if (!by.has(t)) by.set(t, []); by.get(t).push({...r, tier: t}); }
  for (const [t, list] of [...by].sort((a, b) => a[0] - b[0])) {
    const zone = leagueZones(list.length, t, config);
    list.sort(byXp).forEach((r, i) => {
      const z = zone(i + 1);
      if (z === 'promote') moves.push({id: r.id, from: t, to: t + 1});
      else if (z === 'demote') moves.push({id: r.id, from: t, to: t - 1});
    });
  }
  return moves;
}

export function dailyRing(todayXp, config = {}) { const c = {...DEFAULT_GAMIFY_CONFIG, ...config}; return {goal: c.dailyGoalXp, xp: n(todayXp), percent: Math.min(100, Math.round(n(todayXp) / c.dailyGoalXp * 100)), done: n(todayXp) >= c.dailyGoalXp}; }
