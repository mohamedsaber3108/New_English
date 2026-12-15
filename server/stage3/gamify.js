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
export const ACHIEVEMENTS = [
  {id: 'first-step', title: 'First step', desc: 'Finish your first activity.', icon: 'Sprout', test: s => s.sessions >= 1},
  {id: 'streak-3', title: 'Warming up', desc: 'Keep a 3-day streak.', icon: 'Flame', test: s => s.streak >= 3},
  {id: 'streak-7', title: 'One full week', desc: 'Keep a 7-day streak.', icon: 'Flame', test: s => s.streak >= 7},
  {id: 'streak-30', title: 'Unstoppable', desc: 'Keep a 30-day streak.', icon: 'Flame', test: s => s.streak >= 30},
  {id: 'xp-500', title: 'Five hundred', desc: 'Earn 500 XP.', icon: 'Zap', test: s => s.xp >= 500},
  {id: 'xp-2500', title: 'Powerhouse', desc: 'Earn 2,500 XP.', icon: 'Zap', test: s => s.xp >= 2500},
  {id: 'talker', title: 'Conversation starter', desc: 'Complete 3 situations.', icon: 'MessagesSquare', test: s => s.situationsDone >= 3},
  {id: 'role-master', title: 'Role-play master', desc: 'Get 3 stars in 5 situations.', icon: 'Award', test: s => s.situationStars3 >= 5},
  {id: 'clear-voice', title: 'Clear voice', desc: 'Score 90+ in pronunciation.', icon: 'AudioLines', test: s => s.pronunciationBest >= 90},
  {id: 'mic-regular', title: 'Mic regular', desc: 'Make 25 pronunciation attempts.', icon: 'Mic', test: s => s.pronunciationAttempts >= 25},
  {id: 'word-keeper', title: 'Word keeper', desc: 'Review 50 words.', icon: 'Layers3', test: s => s.reviewsDone >= 50},
  {id: 'challenger', title: 'Daily challenger', desc: 'Finish 5 daily challenges.', icon: 'Target', test: s => s.challengesDone >= 5},
];

const n = v => Math.max(0, Number(v) || 0);
export function achievements(stats = {}, config = {}) {
  const c = {...DEFAULT_GAMIFY_CONFIG, ...config};
  if (!c.achievementsOn) return [];
  const s = Object.fromEntries(['xp', 'streak', 'sessions', 'situationsDone', 'situationStars3', 'pronunciationBest', 'pronunciationAttempts', 'reviewsDone', 'challengesDone'].map(k => [k, n(stats[k])]));
  // Upgrade 16: the team can hide achievements (Control Center > Gamification).
  const hidden = new Set(Array.isArray(c.hiddenAchievements) ? c.hiddenAchievements : []);
  return ACHIEVEMENTS.filter(a => !hidden.has(a.id)).map(({test, ...a}) => ({...a, unlocked: !!test(s)}));
}

// Newly unlocked ids between two stat snapshots (for the celebration animation).
export const newlyUnlocked = (before, after, config) => { const was = new Set(achievements(before, config).filter(a => a.unlocked).map(a => a.id)); return achievements(after, config).filter(a => a.unlocked && !was.has(a.id)); };

export const LEAGUES = ['Bronze', 'Silver', 'Gold', 'Emerald', 'Diamond'];
// rows: [{id, name, weekXp}] -> sorted with rank and zone ('promote' | 'stay' | 'demote').
export function leagueTable(rows, config = {}) {
  const c = {...DEFAULT_GAMIFY_CONFIG, ...config};
  const sorted = [...rows].sort((a, b) => n(b.weekXp) - n(a.weekXp) || String(a.name).localeCompare(String(b.name))).slice(0, c.leagueSize);
  return sorted.map((r, i) => ({...r, rank: i + 1, zone: i < c.promote ? 'promote' : i >= sorted.length - c.demote && sorted.length > c.promote + c.demote ? 'demote' : 'stay'}));
}

export function dailyRing(todayXp, config = {}) { const c = {...DEFAULT_GAMIFY_CONFIG, ...config}; return {goal: c.dailyGoalXp, xp: n(todayXp), percent: Math.min(100, Math.round(n(todayXp) / c.dailyGoalXp * 100)), done: n(todayXp) >= c.dailyGoalXp}; }
