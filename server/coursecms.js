// STATUS 4.9: lessons an administrator adds or edits in the Control Center, stored in the database (meta key
// "course-lessons"). The built-in course (client/src/course/courseData.js) stays the default and is never changed.
// A new lesson starts as a draft. Only a published lesson is returned to learners (GET /api/customer/course-lessons).
// The learner course screen (client/src/course/**) is not changed here: it can read that route and show the lessons.
import express from 'express';
import {COURSE} from '../client/src/course/courseData.js';
import {lockMeta, meta} from './db/repo.js';

export const LESSONS_KEY = 'course-lessons';
export const MAX_LESSONS = 200;
export const PRACTICE_KINDS = ['situation', 'reader', 'scenario'];
const BUILTIN_IDS = new Set(COURSE.flatMap(u => u.lessons.map(l => l.id)));
const UNIT = new Map(COURSE.map(u => [u.id, u]));
export const unitList = () => COURSE.map(u => ({id: u.id, level: u.level, title: u.title, lessons: u.lessons.length}));
const bad = (status, message, errors) => Object.assign(Error(message), {status, errors});
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const ARABIC = /[\u0600-\u06FF]/;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Checks and cleans one lesson. Returns {lesson} or {errors}.
export function validateLesson(input) {
  const errors = [], x = input && typeof input === 'object' ? input : {};
  const id = clean(x.id, 40).toLowerCase();
  if (!/^custom-[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || id.length > 40) errors.push('The id must start with "custom-" and use lower-case letters, numbers and dashes (for example custom-at-the-bank).');
  if (BUILTIN_IDS.has(id)) errors.push('That id belongs to a built-in lesson.');
  const unit = clean(x.unit, 40);
  if (!UNIT.has(unit)) errors.push('Choose one of the course units.');
  const title = clean(x.title, 80), goal = clean(x.goal, 160), speak = clean(x.speak, 140);
  if (title.length < 3) errors.push('The title needs at least 3 characters.');
  if (goal.length < 5) errors.push('The goal needs at least 5 characters.');
  if (speak.length < 5) errors.push('The speaking line needs at least 5 characters.');
  const rawWords = Array.isArray(x.words) ? x.words : [];
  if (rawWords.length < 4 || rawWords.length > 8) errors.push('A lesson needs 4 to 8 words.');
  const words = rawWords.slice(0, 8).map(w => ({en: clean(w?.en, 40), ar: clean(w?.ar, 60), ex: clean(w?.ex, 140)}));
  words.forEach((w, i) => {
    if (!w.en || !/^[A-Za-z][A-Za-z' -]*$/.test(w.en)) errors.push(`Word ${i + 1}: the English word may have only letters, spaces, dashes and apostrophes.`);
    if (!ARABIC.test(w.ar)) errors.push(`Word ${i + 1}: write the Arabic meaning.`);
    if (w.ex.length < 5) errors.push(`Word ${i + 1}: write an example sentence.`);
  });
  if (new Set(words.map(w => w.en.toLowerCase())).size !== words.length) errors.push('Each English word may appear once.');
  if (words.filter(w => w.en && new RegExp('\\b' + esc(w.en) + '\\b', 'i').test(w.ex)).length < 3) errors.push('At least 3 example sentences must contain their word (the quiz uses them).');
  const form = clean(x.pattern?.form, 120), examples = (Array.isArray(x.pattern?.examples) ? x.pattern.examples : []).map(e => clean(e, 140)).filter(Boolean).slice(0, 4);
  if (form.length < 5) errors.push('Write the sentence pattern (for example "I would like ___.").');
  if (examples.length < 2) errors.push('Give 2 to 4 example sentences for the pattern.');
  const kind = clean(x.practice?.kind, 20), pid = clean(x.practice?.id, 40);
  if (!PRACTICE_KINDS.includes(kind) || !/^[A-Za-z0-9_-]{1,40}$/.test(pid)) errors.push('Choose the practice kind and write its id (letters, numbers, dashes).');
  if (/[<>]/.test(JSON.stringify([title, goal, speak, words, form, examples]))) errors.push('Remove the characters < and >.');
  if (errors.length) return {errors};
  return {lesson: {id, unit, title, goal, words, pattern: {form, examples}, speak, practice: {kind, id: pid}}};
}

const itemsOf = v => Array.isArray(v?.items) ? v.items : [];
export const listAll = async q => itemsOf(await meta.get(q, LESSONS_KEY));
export const listPublished = async q => (await listAll(q)).filter(l => l.status === 'published');

// What a learner gets: the built-in lesson shape plus the unit and level. No admin fields.
export function learnerLesson(l) {
  const u = UNIT.get(l.unit);
  return {id: l.id, unit: l.unit, level: u?.level || null, title: l.title, goal: l.goal, words: l.words, pattern: l.pattern, speak: l.speak, practice: l.practice, custom: true};
}

// Every write runs in one transaction with the row locked; onSaved(q, item, action) writes the audit row in the same transaction.
async function write(db, mutate, onSaved) {
  return db.tx(async q => {
    await lockMeta(q, LESSONS_KEY);
    const items = await listAll(q);
    const {items: next, item, action} = mutate(items);
    await meta.set(q, LESSONS_KEY, {items: next});
    if (onSaved) await onSaved(q, item, action);
    return item;
  });
}
export async function saveLesson(db, input, {by = null} = {}, onSaved) {
  const v = validateLesson(input);
  if (v.errors) throw bad(400, v.errors.slice(0, 5).join(' '), v.errors);
  const now = new Date().toISOString();
  return write(db, items => {
    const old = items.find(l => l.id === v.lesson.id);
    if (!old && items.length >= MAX_LESSONS) throw bad(400, `At most ${MAX_LESSONS} custom lessons.`);
    const item = {...v.lesson, status: old?.status || 'draft', version: (old?.version || 0) + 1, createdAt: old?.createdAt || now, updatedAt: now, updatedBy: by, publishedAt: old?.publishedAt || null};
    return {items: old ? items.map(l => l.id === item.id ? item : l) : [...items, item], item, action: old ? 'updated' : 'created'};
  }, onSaved);
}
export async function setStatus(db, id, status, {by = null} = {}, onSaved) {
  const now = new Date().toISOString();
  return write(db, items => {
    const old = items.find(l => l.id === id);
    if (!old) throw bad(404, 'No such lesson.');
    if (old.status === status) throw bad(409, status === 'published' ? 'This lesson is already published.' : 'This lesson is already a draft.');
    const item = {...old, status, updatedAt: now, updatedBy: by, publishedAt: status === 'published' ? now : old.publishedAt};
    return {items: items.map(l => l.id === id ? item : l), item, action: status};
  }, onSaved);
}
export async function removeLesson(db, id, onSaved) {
  return write(db, items => {
    const old = items.find(l => l.id === id);
    if (!old) throw bad(404, 'No such lesson.');
    if (old.status === 'published') throw bad(409, 'Unpublish the lesson before deleting it.');
    return {items: items.filter(l => l.id !== id), item: old, action: 'deleted'};
  }, onSaved);
}

// Signed-in learners: the published custom lessons (an empty list until an administrator publishes one).
export function lessonsRouter(customer) {
  const router = express.Router();
  router.get('/customer/course-lessons', customer.requireUser, async (req, res) => {
    try { res.setHeader('Cache-Control', 'private, max-age=60'); res.json({lessons: (await listPublished(await customer.db())).map(learnerLesson)}); }
    catch { res.status(503).json({error: 'This service is not available right now. Please try again.'}); }
  });
  return router;
}
