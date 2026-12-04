// FEA-10: the session report. One stored practice session (a learning_activities row) of one learner, reported from
// what was stored: the skills it is evidence for (with its score, if any), new words, errors seen before, pronunciation
// targets and the next session (server/nextactivity.js). Pure functions: the route reads the rows and writes nothing.
// Behind SESSION_REPORT=true (GET /api/customer/learning/sessions/:id/report). No learner screen yet.
// See docs/SESSION_REPORT.md. The rules marked "default taken" are owner defaults.
import {KIND_SKILLS, PATTERNS, scoreOf} from './learnermodel.js';

// Learner-facing text, English and Arabic (the judges review it). {score} is filled in with the percentage and its
// sign ("80%"); the screen wraps {score} in one left-to-right span.
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
export const TEXT = deepFreeze({
  title: {en: 'Session report', ar: 'تقرير الجلسة'},
  note: {en: 'This report shows what was recorded in this session. It is not a test result.', ar: 'يعرض هذا التقرير ما سُجِّل في هذه الجلسة، وليس نتيجة اختبار.'},
  skills: {en: 'Skills practised', ar: 'المهارات التي تدربت عليها'},
  scored: {en: 'Score in this session: {score}', ar: 'نتيجتك في هذه الجلسة: {score}'},
  unscored: {en: 'This session had no score; it counts as practice.', ar: 'لم تُسجَّل نتيجة لهذه الجلسة، وتُحتسب تدريبًا.'},
  newWords: {en: 'New words', ar: 'كلمات جديدة'},
  noNewWords: {en: 'No new words in this session.', ar: 'لا توجد كلمات جديدة في هذه الجلسة.'},
  newWordsScope: {en: 'New means not seen in your last 500 sessions or fewer.', ar: 'الكلمة الجديدة هي التي لم تظهر في آخر 500 جلسة لك أو أقل.'},
  repeated: {en: 'Errors seen before', ar: 'أخطاء تكررت من قبل'},
  noRepeated: {en: 'No repeated errors in this session.', ar: 'لا توجد أخطاء متكررة في هذه الجلسة.'},
  pronunciation: {en: 'Words to practise saying', ar: 'كلمات تتدرب على نطقها'},
  noPronunciation: {en: 'No pronunciation targets from this session.', ar: 'لا توجد أهداف للنطق من هذه الجلسة.'},
  next: {en: 'Next session', ar: 'الجلسة القادمة'},
  skillNames: {
    listening: {en: 'Listening', ar: 'الاستماع'}, reading: {en: 'Reading', ar: 'القراءة'},
    'spoken-interaction': {en: 'Spoken interaction', ar: 'الحوار مع الآخرين'}, 'spoken-production': {en: 'Spoken production', ar: 'التحدث'},
    writing: {en: 'Writing', ar: 'الكتابة'}, 'online-interaction': {en: 'Online interaction', ar: 'التواصل عبر الإنترنت'},
    mediation: {en: 'Mediation', ar: 'الوساطة اللغوية'}, strategies: {en: 'Communication strategies', ar: 'استراتيجيات التواصل'},
  },
  skillHints: {
    mediation: {en: 'explaining between people or languages', ar: 'الشرح بين الأشخاص أو اللغات'},
  },
  patternNames: {
    'verb-tense': {en: 'Verb tense', ar: 'زمن الفعل'}, 'subject-verb-agreement': {en: 'Subject and verb agreement', ar: 'توافق الفاعل والفعل'},
    articles: {en: 'Articles (a, an, the)', ar: 'أدوات التعريف والتنكير'}, prepositions: {en: 'Prepositions', ar: 'حروف الجر'},
    'word-order': {en: 'Word order', ar: 'ترتيب الكلمات'}, spelling: {en: 'Spelling', ar: 'الإملاء'},
    punctuation: {en: 'Punctuation', ar: 'علامات الترقيم'}, vocabulary: {en: 'Vocabulary', ar: 'المفردات'},
  },
  kindNames: {
    review: {en: 'Word review', ar: 'مراجعة الكلمات'}, simulation: {en: 'Role-play scene', ar: 'مشهد تمثيلي'},
    coach: {en: 'Chat with the coach', ar: 'محادثة مع المدرب'}, story: {en: 'Story reading', ar: 'قراءة قصة'},
    writing: {en: 'Writing task', ar: 'مهمة كتابة'}, pronunciation: {en: 'Pronunciation practice', ar: 'تدريب على النطق'},
  },
});
const fill = (t, vars) => ({en: t.en.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''), ar: t.ar.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')});

// Default taken, owner may change: a pronunciation session with a score under 70% makes its words targets; a session
// can also carry its own targets in metrics.pronunciationTargets (up to 10 words). The rule uses the same whole
// percentage that is shown, so a score shown as 70% never counts as under 70%.
export const PRONUNCIATION_TARGET_BELOW = 70;
// Only skills the session kind is real evidence for (weight 0.5 or more) are listed; lighter ones appear only inside
// the evidence (alsoPractised).
export const MIN_SKILL_WEIGHT = 0.5;
export const MAX_TARGETS = 10;
const cleanWord = w => String(w ?? '').trim().toLowerCase().slice(0, 40);
const patternsOf = a => [...new Set((Array.isArray(a?.metrics?.patterns) ? a.metrics.patterns : []).filter(p => PATTERNS.includes(p)))];

// activity: the stored session (toActivity shape); earlier: the same learner's sessions before it, newest first;
// model: learnerModel() output (for the current estimate per skill); next: nextBestActivity() output or null.
export function buildSessionReport({activity, earlier = [], model = null, next = null}) {
  const raw = scoreOf(activity.metrics), score = raw === null ? null : Math.round(raw * 100); // whole percent
  const weights = Object.entries(KIND_SKILLS[activity.kind] || {});
  const lighter = weights.filter(([, w]) => w < MIN_SKILL_WEIGHT).map(([s]) => s);
  const skills = weights.filter(([, w]) => w >= MIN_SKILL_WEIGHT).map(([skill, weight]) => ({
    skill, name: TEXT.skillNames[skill], ...(TEXT.skillHints[skill] ? {hint: TEXT.skillHints[skill]} : {}), weight, score,
    evidence: {activityId: activity.id, kind: activity.kind, ref: activity.ref, scored: score !== null, alsoPractised: lighter},
    estimate: model?.skills?.[skill] ? {value: model.skills[skill].estimate, confidence: model.skills[skill].confidence} : null,
  }));
  const seenWords = new Set(earlier.flatMap(a => (a.words || []).map(cleanWord)));
  const words = [...new Set((activity.words || []).map(cleanWord).filter(Boolean))];
  const newWords = words.filter(w => !seenWords.has(w));
  const repeatedErrors = patternsOf(activity).map(id => ({id, name: TEXT.patternNames[id], sessionsBefore: earlier.filter(a => patternsOf(a).includes(id)).length})).filter(e => e.sessionsBefore > 0);
  const own = Array.isArray(activity.metrics?.pronunciationTargets) ? activity.metrics.pronunciationTargets.map(cleanWord).filter(Boolean) : [];
  const weak = activity.kind === 'pronunciation' && score !== null && score < PRONUNCIATION_TARGET_BELOW ? words : [];
  const pronunciationTargets = [...new Set([...own, ...weak])].slice(0, MAX_TARGETS);
  const lines = {
    score: score === null ? TEXT.unscored : fill(TEXT.scored, {score: `${score}%`}),
    newWordsScope: TEXT.newWordsScope,
    ...(newWords.length ? {} : {newWords: TEXT.noNewWords}),
    ...(repeatedErrors.length ? {} : {repeatedErrors: TEXT.noRepeated}),
    ...(pronunciationTargets.length ? {} : {pronunciation: TEXT.noPronunciation}),
  };
  return {
    session: {id: activity.id, kind: activity.kind, kindName: TEXT.kindNames[activity.kind] || null, ref: activity.ref, title: activity.title, createdAt: activity.createdAt},
    skills, newWords, repeatedErrors, pronunciationTargets,
    next: next ? {kind: next.kind, kindName: TEXT.kindNames[next.kind] || null, minutes: next.minutes, reason: next.reason} : null,
    text: {title: TEXT.title, note: TEXT.note, headings: {skills: TEXT.skills, newWords: TEXT.newWords, repeatedErrors: TEXT.repeated, pronunciation: TEXT.pronunciation, next: TEXT.next}, lines},
  };
}

export const sessionReportEnabled = (env = process.env) => env.SESSION_REPORT === 'true';
