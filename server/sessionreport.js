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
  newWordsScope: {en: 'New means the word did not appear in your earlier sessions (we compare up to your last 500).', ar: 'الكلمة الجديدة هي التي لم تظهر في جلساتك السابقة (نقارن بآخر 500 جلسة).'},
  repeated: {en: 'Mistakes to keep working on', ar: 'أخطاء نواصل العمل عليها'},
  noRepeated: {en: 'No mistakes from earlier sessions came up in this session.', ar: 'لم تظهر في هذه الجلسة أخطاء من جلسات سابقة.'},
  pronunciation: {en: 'Words to practise saying', ar: 'كلمات تتدرب على نطقها'},
  noPronunciation: {en: 'No pronunciation targets from this session.', ar: 'لا توجد أهداف للنطق من هذه الجلسة.'},
  pronunciationMarked: {en: 'These words were marked for practice in this session.', ar: 'حُدِّدت هذه الكلمات للتدريب في هذه الجلسة.'},
  pronunciationLow: {en: 'These words come from this session\'s pronunciation practice, which scored under 70%.', ar: 'هذه الكلمات من تدريب النطق في هذه الجلسة، وكانت نتيجته أقل من 70%.'},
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
// Words compare after normalising: NFKC, lower case, and for Arabic no short vowels (tashkeel) or tatweel, one form of
// alef (أ إ آ ٱ -> ا) and ى -> ي, so the same word written two ways is not "new".
const cleanWord = w => String(w ?? '').normalize('NFKC').trim().toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627').replace(/\u0649/g, '\u064A').slice(0, 40);
export {cleanWord};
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
    ...(pronunciationTargets.length ? {pronunciationReasons: [...(own.length ? [TEXT.pronunciationMarked] : []), ...(weak.length ? [TEXT.pronunciationLow] : [])]} : {pronunciation: TEXT.noPronunciation}),
  };
  return {
    session: {id: activity.id, kind: activity.kind, kindName: TEXT.kindNames[activity.kind] || null, ref: activity.ref, title: activity.title, createdAt: activity.createdAt},
    skills, newWords, repeatedErrors, pronunciationTargets,
    next: next ? {kind: next.kind, kindName: TEXT.kindNames[next.kind] || null, minutes: next.minutes, reason: next.reason} : null,
    text: {title: TEXT.title, note: TEXT.note, headings: {skills: TEXT.skills, newWords: TEXT.newWords, repeatedErrors: TEXT.repeated, pronunciation: TEXT.pronunciation, next: TEXT.next}, lines},
  };
}

// Step 2.8: the report in three lines: what went well, one thing to fix (with where to do it), what comes back and when.
export function shortReport({report, missed = null, back = null}) {
  const s = report.skills[0], score = s?.score;
  const well = score >= 80 ? `You scored ${score} of 100. That is clear, confident work.` : report.newWords.length ? `You used ${report.newWords.length} new word${report.newWords.length === 1 ? '' : 's'}.` : score != null ? `You finished it, with ${score} of 100.` : `You finished "${report.session.title}".`;
  const fix = missed ? {text: `Say "${missed.right}".`, go: 'mistakes'} : report.repeatedErrors[0] ? {text: `${report.repeatedErrors[0].name.en} again.`, go: 'writing'} : report.pronunciationTargets[0] ? {text: `Say "${report.pronunciationTargets[0]}" once more.`, go: 'voice'} : score != null && score < 80 ? {text: 'Do it once more. The second try is usually better.', go: report.session.kind === 'pronunciation' ? 'voice' : report.session.kind === 'writing' ? 'writing' : 'situations'} : null;
  return {well, fix, back: back?.count ? {text: `${back.count} word${back.count === 1 ? '' : 's'} come${back.count === 1 ? 's' : ''} back ${back.when}.`} : null};
}

export const sessionReportEnabled = (env = process.env) => env.SESSION_REPORT === 'true';
