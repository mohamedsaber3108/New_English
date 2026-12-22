// Course helpers (plain module, no JSX): the lesson quiz, progress and the lock rule. Tested in tests/course.test.mjs.
import {COURSE, ALL_LESSONS} from './courseData.js';
import {isFree} from '../freePlan.js';

// A small seeded shuffle, so the same lesson shows the same quiz order on every visit (no surprise for the learner).
const seeded = seed => { let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32); };
const shuffle = (list, rnd) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Three "what does it mean" questions and up to three "fill the gap" questions, each with four options.
export function lessonQuiz(lesson) {
  const rnd = seeded(lesson.id), words = lesson.words;
  const meaning = shuffle(words, rnd).slice(0, 3).map(w => {
    const others = shuffle(words.filter(x => x.en !== w.en), rnd).slice(0, 3).map(x => x.ar);
    return {kind: 'meaning', prompt: w.en, answer: w.ar, options: shuffle([w.ar, ...others], rnd)};
  });
  const gaps = words.filter(w => new RegExp('\\b' + escape(w.en) + '\\b', 'i').test(w.ex)).slice(0, 3).map(w => {
    const others = shuffle(words.filter(x => x.en !== w.en), rnd).slice(0, 3).map(x => x.en);
    return {kind: 'gap', prompt: w.ex.replace(new RegExp('\\b' + escape(w.en) + '\\b', 'i'), '_____'), answer: w.en, options: shuffle([w.en, ...others], rnd)};
  });
  return [...meaning, ...gaps];
}

// The activity id a finished lesson is stored under (server activity ref and profile.completed).
export const lessonRef = id => 'lesson-' + id;

// Done lessons from the learner profile: completed refs and recent sessions both count.
export const doneLessons = profile => {
  const refs = new Set([...(profile?.completed || []), ...(profile?.sessions || []).map(s => s.id || s.ref)]);
  return new Set(ALL_LESSONS.filter(l => refs.has(lessonRef(l.id))).map(l => l.id));
};

// A lesson is locked only on the free plan, and only when it is not one of the free lessons.
export const lessonLocked = (id, freePlan) => !!freePlan && !isFree('lessons', id);

// The next lesson to open: the first one not done (skipping locked ones on the free plan).
export const nextLesson = (profile, freePlan) => ALL_LESSONS.find(l => !doneLessons(profile).has(l.id) && !lessonLocked(l.id, freePlan)) || null;

export const unitProgress = (unit, done) => ({done: unit.lessons.filter(l => done.has(l.id)).length, total: unit.lessons.length});

export const courseTotals = () => ({units: COURSE.length, lessons: ALL_LESSONS.length, words: ALL_LESSONS.reduce((n, l) => n + l.words.length, 0)});
