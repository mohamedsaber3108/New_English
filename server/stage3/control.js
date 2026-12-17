// Stage 3 Control Center: the one place every learning engine is switched and tuned from the admin dashboard.
// Pure (shared with the browser). The server stores the admin's values in the meta table (key CONTROL_KEY) and the
// learner app reads the public part from GET /api/platform/config, so a change applies without a deploy.
//
// Each engine lists its parameters with a type and limits. validateControl() rejects anything outside the limits,
// so a typo in the console can never break the learner app. Unknown keys are dropped.
import {DEFAULT_PRONUNCIATION_CONFIG} from './pronounce.js';
import {DEFAULT_ROLEPLAY_CONFIG} from './roleplay.js';
import {DEFAULT_GAMIFY_CONFIG, cleanAchievementEdits} from './gamify.js';
import {DEFAULT_CHALLENGE_CONFIG} from './challenges.js';

export const CONTROL_KEY = 'control_center';
export const CONTROL_HISTORY_KEY = 'control_center_history';
export const HISTORY_LIMIT = 25;

const num = (min, max, def, step = 1, label = '', help = '') => ({type: 'number', min, max, default: def, step, label, help});
const bool = (def, label = '', help = '') => ({type: 'boolean', default: def, label, help});
const choice = (options, def, label = '', help = '') => ({type: 'enum', options, default: def, label, help});
const multi = (options, def, label = '', help = '') => ({type: 'multi', options, default: def, label, help});
const text = (max, def, label = '', help = '') => ({type: 'text', max, default: def, label, help});

export const ENGINE_CATALOG = [
  {id: 'voice', name: 'Voice & pronunciation engine', icon: 'AudioLines', color: 'blue', public: true,
    description: 'Text-to-speech, live speech recognition, word-by-word pronunciation scoring and shadowing.',
    params: {
      enabled: bool(true, 'Engine on', 'Turns the Voice Studio on or off for every learner.'),
      accent: choice(['en-US', 'en-GB', 'en-AU', 'en-IN'], 'en-US', 'Voice accent', 'Accent used for listening and recognition.'),
      ttsRate: num(0.5, 1.4, 0.95, 0.05, 'Default speaking speed'),
      slowRate: num(0.4, 1, 0.7, 0.05, 'Slow-mode speed'),
      passScore: num(40, 100, DEFAULT_PRONUNCIATION_CONFIG.passScore, 1, 'Pass score', 'Score a learner needs for an attempt to count as passed.'),
      shadowing: bool(true, 'Shadowing mode', 'Plays the model sentence, then records the learner straight after.'),
      listeningDrills: bool(true, 'Listen-and-type drills'),
      arabicSpeakerTips: bool(true, 'Tips for Arabic speakers', 'Names the sound an Arabic speaker most likely swapped (p/b, v/f, th, ch/sh, short vowels, clusters) and how to fix it.'),
    }},
  {id: 'situations', name: 'Situations role-play engine', icon: 'MessagesSquare', color: 'mint', public: true,
    description: 'Branching real-life conversations with goals, hints, mood and a scored summary.',
    params: {
      enabled: bool(true, 'Engine on'),
      maxTurns: num(4, 30, DEFAULT_ROLEPLAY_CONFIG.maxTurns, 1, 'Max learner turns'),
      strictness: choice(['relaxed', 'normal', 'strict'], DEFAULT_ROLEPLAY_CONFIG.strictness, 'Answer matching', 'How closely a reply must fit an expected intent.'),
      hintsAfterMisses: num(0, 5, DEFAULT_ROLEPLAY_CONFIG.hintsAfterMisses, 1, 'Show hint after misses', '0 shows the hint right away.'),
      xpPerGoal: num(0, 100, DEFAULT_ROLEPLAY_CONFIG.xpPerGoal, 1, 'Scene points per goal', 'Points shown during a scene and used for its score.'),
      xpFinish: num(0, 200, DEFAULT_ROLEPLAY_CONFIG.xpFinish, 1, 'Scene points for finishing'),
      adaptiveHints: bool(true, 'Adaptive hints', 'After 3 misses in a scene (counted over the whole scene), the next hint shows at once from then on.'),
      voiceReplies: bool(true, 'Partner speaks replies aloud'),
      showSuggestions: bool(true, 'Show reply suggestions'),
      disabledBuiltins: {type: 'list', max: 50, default: [], label: 'Hidden built-in situations'},
    }},
  {id: 'gamification', name: 'Gamification engine', icon: 'Award', color: 'gold', public: true,
    description: 'Levels, achievements, weekly leagues and the daily goal ring.',
    params: {
      enabled: bool(true, 'Engine on'),
      dailyGoalXp: num(10, 500, DEFAULT_GAMIFY_CONFIG.dailyGoalXp, 5, 'Daily goal (XP)'),
      levelBase: num(50, 1000, DEFAULT_GAMIFY_CONFIG.levelBase, 10, 'XP for level 2'),
      levelGrowth: num(1, 2, DEFAULT_GAMIFY_CONFIG.levelGrowth, 0.01, 'Level growth factor'),
      leagueSize: num(5, 100, DEFAULT_GAMIFY_CONFIG.leagueSize, 1, 'League size'),
      promote: num(0, 20, DEFAULT_GAMIFY_CONFIG.promote, 1, 'Promoted per week'),
      demote: num(0, 20, DEFAULT_GAMIFY_CONFIG.demote, 1, 'Demoted per week'),
      streakFreezes: num(0, 3, 1, 1, 'Streak freezes per 30 days', 'A missed day inside a streak is covered automatically. 0 turns freezes off.'),
      leaderboard: bool(true, 'Public weekly leaderboard', 'Shows first names and initials only.'),
      achievementsOn: bool(true, 'Achievements'),
      hiddenAchievements: {type: 'list', max: 30, default: [], label: 'Hidden achievements (ids)', help: 'Hide any achievement from learners, for example streak-30. Learners keep what they unlocked; it is just not shown.'},
      achievementEdits: {type: 'achievements', default: {}, label: 'Achievement titles and targets', help: 'Change the title or the number of an achievement. Edited in Control Center > Achievements.'},
      confetti: bool(true, 'Celebrations'),
    }},
  {id: 'challenges', name: 'Daily challenge engine', icon: 'Target', color: 'coral', public: true,
    description: 'One shared challenge per day, rotated across the kinds you choose.',
    params: {
      enabled: bool(true, 'Engine on'),
      kinds: multi(['speak', 'situation', 'listen', 'words', 'write'], DEFAULT_CHALLENGE_CONFIG.kinds, 'Rotating kinds'),
      rewardXp: num(0, 300, DEFAULT_CHALLENGE_CONFIG.rewardXp, 5, 'Reward (XP)', 'Real XP added once per learner per day when the challenge is completed.'),
    }},
  {id: 'motion', name: 'Motion & animation engine', icon: 'Sparkles', color: 'lilac', public: true,
    description: 'Platform-wide animation level. Learners who ask their device for reduced motion always get the calm version.',
    params: {
      level: choice(['full', 'subtle', 'off'], 'full', 'Animation level'),
      ambient: bool(true, 'Animated ambient background'),
      pageTransitions: bool(true, 'Page transitions'),
      microInteractions: bool(true, 'Button and card micro-interactions'),
      celebrate: bool(true, 'Celebration bursts'),
    }},
  {id: 'announcements', name: 'Announcements', icon: 'Info', color: 'gold', public: true,
    description: 'A banner every learner sees at the top of their space.',
    params: {
      enabled: bool(false, 'Show banner'),
      tone: choice(['info', 'success', 'warning'], 'info', 'Tone'),
      text: text(240, '', 'Message'),
      link: text(200, '', 'Link (optional, #page or https://)'),
    }},
  {id: 'automation', name: 'Automation engine', icon: 'Workflow', color: 'mint', public: false,
    description: 'Runs your automation rules on a schedule: win-back nudges, streak rewards, admin alerts.',
    params: {
      enabled: bool(true, 'Engine on'),
      intervalMinutes: num(5, 1440, 60, 5, 'Run every (minutes)'),
      maxActionsPerRun: num(1, 5000, 500, 1, 'Safety cap: actions per run'),
      maxMessagesPerWeek: num(0, 14, 3, 1, 'At most this many automatic messages per learner per 7 days (0 = no limit)'),
      messageRetentionDays: num(7, 730, 90, 1, 'Delete read inbox messages after (days); unread after twice that'),
    }},
];

export const engineById = id => ENGINE_CATALOG.find(e => e.id === id);
export const defaultControl = () => ({version: 0, engines: Object.fromEntries(ENGINE_CATALOG.map(e => [e.id, Object.fromEntries(Object.entries(e.params).map(([k, p]) => [k, JSON.parse(JSON.stringify(p.default))]))]))});

function coerce(p, v, path) {
  switch (p.type) {
    case 'boolean': if (typeof v !== 'boolean') throw Error(`${path} must be true or false.`); return v;
    case 'number': { const x = Number(v); if (!Number.isFinite(x) || x < p.min || x > p.max) throw Error(`${path} must be between ${p.min} and ${p.max}.`); return x; }
    case 'enum': if (!p.options.includes(v)) throw Error(`${path} must be one of ${p.options.join(', ')}.`); return v;
    case 'multi': if (!Array.isArray(v) || v.some(x => !p.options.includes(x))) throw Error(`${path} must be a list of ${p.options.join(', ')}.`); return [...new Set(v)];
    case 'list': if (!Array.isArray(v) || v.length > p.max || v.some(x => typeof x !== 'string' || x.length > 60)) throw Error(`${path} must be a list of up to ${p.max} short names.`); return [...new Set(v)];
    case 'achievements': return cleanAchievementEdits(v, path);
    case 'text': { const s = String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim(); if (s.length > p.max) throw Error(`${path} must be at most ${p.max} characters.`); return s; }
    default: throw Error(`${path}: unknown type.`);
  }
}

// patch: {engineId: {param: value}} (partial). Returns the full merged engines object. Throws {status: 400}.
export function validateControl(current, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Object.assign(Error('Send {engines: {engineId: {param: value}}}.'), {status: 400});
  const base = mergeControl(current).engines, out = JSON.parse(JSON.stringify(base));
  for (const [id, values] of Object.entries(patch)) {
    const e = engineById(id);
    if (!e) throw Object.assign(Error(`Unknown engine "${id}".`), {status: 400});
    if (!values || typeof values !== 'object') throw Object.assign(Error(`${id} must be an object.`), {status: 400});
    for (const [k, v] of Object.entries(values)) {
      if (!e.params[k]) throw Object.assign(Error(`Unknown setting "${id}.${k}".`), {status: 400});
      try { out[id][k] = coerce(e.params[k], v, `${id}.${k}`); } catch (err) { throw Object.assign(err, {status: 400}); }
    }
  }
  const a = out.announcements;
  if (a.link && !/^(#[a-z0-9-]{1,40}|https:\/\/[^\s<>"']{3,190})$/i.test(a.link)) throw Object.assign(Error('announcements.link must be #page or an https:// address.'), {status: 400});
  if (a.enabled && !a.text) throw Object.assign(Error('announcements.text is required when the banner is on.'), {status: 400});
  return out;
}

// Stored value (or null) -> complete config, defaults filled, invalid stored values replaced by defaults.
export function mergeControl(stored) {
  const d = defaultControl();
  if (!stored || typeof stored !== 'object') return d;
  for (const e of ENGINE_CATALOG) for (const [k, p] of Object.entries(e.params)) {
    const v = stored.engines?.[e.id]?.[k];
    if (v === undefined) continue;
    try { d.engines[e.id][k] = coerce(p, v, k); } catch {}
  }
  d.version = Number(stored.version) || 0; d.updatedAt = stored.updatedAt || null; d.updatedBy = stored.updatedBy || null;
  return d;
}

// What learners may read: the public engines only, without admin metadata.
export function publicControl(stored) {
  const c = mergeControl(stored);
  return {version: c.version, engines: Object.fromEntries(ENGINE_CATALOG.filter(e => e.public).map(e => [e.id, c.engines[e.id]]))};
}

export function diffControl(before, after) {
  const changes = [];
  for (const e of ENGINE_CATALOG) for (const k of Object.keys(e.params)) {
    const a = JSON.stringify(before?.[e.id]?.[k]), b = JSON.stringify(after?.[e.id]?.[k]);
    if (a !== b) changes.push({engine: e.id, key: k, from: before?.[e.id]?.[k] ?? null, to: after?.[e.id]?.[k] ?? null});
  }
  return changes;
}

export const catalogView = () => ENGINE_CATALOG.map(({params, ...e}) => ({...e, params: Object.entries(params).map(([key, p]) => ({key, ...p}))}));
