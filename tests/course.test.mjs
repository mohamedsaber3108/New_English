// The course (client/src/course): data is complete and consistent, every lesson links to practice that exists, the free
// plan only names real content, locks and the "next lesson" follow the rules, and the quiz is stable and answerable.
// Run: node tests/course.test.mjs
import {COURSE, ALL_LESSONS, lessonById} from '../client/src/course/courseData.js';
import {lessonQuiz, lessonRef, doneLessons, lessonLocked, nextLesson, unitProgress, courseTotals} from '../client/src/course/course.js';
import {FREE_PLAN, isFree} from '../client/src/freePlan.js';
import {BUILTIN_COUNT} from '../client/src/course/counts.js';
import {READER_TEXTS} from '../client/src/readerTexts.js';
import {scenarios} from '../client/src/data.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

// data
const ids = ALL_LESSONS.map(l => l.id);
ok(new Set(ids).size === ids.length, `lesson ids are unique (${ids.length} lessons)`);
ok(COURSE.length === 5 && COURSE.map(u => u.level).join() === 'A1,A2,B1,B2,C1', 'five units, A1 to C1 in order');
const situationIds = new Set(BUILTIN_SITUATIONS.map(s => s.id)), readerIds = new Set(READER_TEXTS.map(r => r.id)), sceneIds = new Set(scenarios.map(s => s.id));
const known = {situation: situationIds, reader: readerIds, scenario: sceneIds};
const bad = [];
for (const l of ALL_LESSONS) {
  if (!l.title || !l.goal || !l.speak) bad.push(l.id + ': title/goal/speak');
  if (!Array.isArray(l.words) || l.words.length < 5 || l.words.some(w => !w.en || !w.ar || !w.ex)) bad.push(l.id + ': words');
  if (!l.pattern?.form || l.pattern.examples?.length < 2) bad.push(l.id + ': pattern');
  if (l.practice && !known[l.practice.kind]?.has(l.practice.id)) bad.push(l.id + ': practice ' + l.practice.kind + '/' + l.practice.id);
  if (/[\u0600-\u06FF]/.test(l.title + l.goal + l.speak + l.pattern.form)) bad.push(l.id + ': Arabic in an English field');
  if (l.words.some(w => !/[\u0600-\u06FF]/.test(w.ar))) bad.push(l.id + ': a word has no Arabic meaning');
}
ok(bad.length === 0, 'every lesson has a title, goal, 5+ words with Arabic meaning and an example, a pattern with 2 examples, and practice that exists' + (bad.length ? ' - ' + bad.slice(0, 6).join('; ') : ''));
ok(lessonById('f1')?.id === 'f1' && lessonById('nope') === null, 'lessonById finds a lesson and returns null for an unknown id');
const totals = courseTotals();
ok(totals.lessons === ALL_LESSONS.length && totals.words === ALL_LESSONS.reduce((n, l) => n + l.words.length, 0), `course totals add up (${totals.lessons} lessons, ${totals.words} words)`);
ok(BUILTIN_COUNT.situations === BUILTIN_SITUATIONS.length, `the landing page situation count matches the server (${BUILTIN_SITUATIONS.length})`);

// free plan
ok(FREE_PLAN.lessons.every(id => lessonById(id)), 'free lessons exist');
ok(FREE_PLAN.situations.every(id => situationIds.has(id)), 'free situations exist on the server');
ok(FREE_PLAN.reader.every(id => readerIds.has(id)), 'free reader texts exist');
ok(FREE_PLAN.scenarios.every(id => sceneIds.has(id)), 'free scenes exist');
ok(isFree('lessons', 'f1') && !isFree('lessons', 'm6') && !isFree('nothing', 'f1'), 'isFree answers per kind');
ok(FREE_PLAN.lessons.every(id => {const p = lessonById(id).practice; return !p || isFree(p.kind === 'situation' ? 'situations' : p.kind === 'reader' ? 'reader' : 'scenarios', p.id);}), 'the practice linked from a free lesson is free too');

// progress, locks, next lesson (the profile keeps finished activity refs in completed[] and recent ones in sessions[])
const prof = (...lessonIds) => ({completed: lessonIds.map(lessonRef)});
ok(lessonRef('f1') === 'lesson-f1', 'lesson progress is saved under lesson-<id>');
ok(doneLessons(prof('f1', 'f2')).has('f1') && doneLessons(prof('f1')).size === 1 && doneLessons({completed: ['cafe-order']}).size === 0 && doneLessons(undefined).size === 0, 'doneLessons reads only lesson activities, and copes with no profile');
ok(doneLessons({sessions: [{id: 'lesson-f3'}]}).has('f3'), 'a lesson in recent sessions counts as done');
ok(!lessonLocked('f1', true) && lessonLocked('e1', true) && !lessonLocked('e1', false), 'free plan: lessons outside it are locked; subscribers see none locked');
ok(nextLesson({})?.id === 'f1' && nextLesson(prof('f1'))?.id === 'f2', 'the next lesson is the first one not done');
ok(nextLesson(prof('f1', 'f2', 'f3'), true) === null && nextLesson(prof('f1', 'f2', 'f3'), false)?.id === 'f4', 'free plan: after the free lessons there is no next lesson (the upgrade card shows instead)');
ok(nextLesson(prof(...ids)) === null, 'when every lesson is done there is no next lesson');
const up = unitProgress(COURSE[0], doneLessons(prof('f1', 'f2')));
ok(up.done === 2 && up.total === COURSE[0].lessons.length, `unit progress counts done lessons (${up.done}/${up.total})`);

// quiz
const qa = lessonQuiz(lessonById('f1')), qb = lessonQuiz(lessonById('f1'));
ok(JSON.stringify(qa) === JSON.stringify(qb), 'the quiz is the same every time for the same lesson (seeded)');
ok(qa.length >= 4 && qa.length <= 6, `the quiz has 4-6 questions (${qa.length})`);
ok(ALL_LESSONS.every(l => lessonQuiz(l).every(q => q.options.includes(q.answer) && new Set(q.options).size === q.options.length && q.options.length >= 3)), 'every question in every lesson has 3+ distinct options including the answer');

if (failures) { console.error(`\nCourse tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCourse tests passed.');
