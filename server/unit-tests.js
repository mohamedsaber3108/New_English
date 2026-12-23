// STATUS 4.6: a test at the end of each course unit, and a level certificate for passing it. Off unless UNIT_TESTS=on.
// The course is read-only data (client/src/course/courseData.js). A test has 12 questions built from the unit's own words
// (meaning and fill-the-gap, four options each). The questions come from a random seed stored on the server for the
// attempt, so the browser never gets the answers, and a finished attempt cannot be submitted twice. Pass mark: 80%.
// One certificate per unit (issueLevel in certificates.js), only when CERTIFICATES=true. No table: state is in meta.
import {randomUUID, randomBytes} from 'node:crypto';
import express from 'express';
import {COURSE} from '../client/src/course/courseData.js';
import {certificatesEnabled, issueLevel, learnerView} from './certificates.js';
import {learnerDay} from './learning.js';
import {lockMeta} from './db/repo.js';

export const unitTestsEnabled = (env = process.env) => String(env.UNIT_TESTS || '').toLowerCase() === 'on';
export const QUESTIONS = 12, MEANING = 8, PASS_PERCENT = 80, MAX_PER_DAY = 5;
export const passMark = (total = QUESTIONS) => Math.ceil(total * PASS_PERCENT / 100);
const metaKey = (userId, unitId) => `unit-test:${userId}:${unitId}`;

const rngFrom = seed => { let s = 0; for (const c of String(seed)) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1103515245 + 12345) >>> 0) / 2 ** 32); };
const shuffle = (list, rnd) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const unitOf = id => COURSE.find(u => u.id === id) || null;
export const unitWords = unit => unit.lessons.flatMap(l => l.words);

// The questions of one attempt, with the answers (server side only).
export function buildTest(unit, seed) {
  const rnd = rngFrom(unit.id + ':' + seed), words = unitWords(unit);
  const pick = (w, key) => shuffle(words.filter(x => x[key] !== w[key]), rnd);
  const meaning = shuffle(words, rnd).slice(0, MEANING).map(w => ({kind: 'meaning', prompt: w.en, answer: w.ar, options: shuffle([w.ar, ...pick(w, 'ar').slice(0, 3).map(x => x.ar)], rnd)}));
  const used = new Set(meaning.map(q => q.prompt));
  const gapPool = shuffle(words.filter(w => new RegExp('\\b' + esc(w.en) + '\\b', 'i').test(w.ex)), rnd);
  const gaps = [...gapPool.filter(w => !used.has(w.en)), ...gapPool.filter(w => used.has(w.en))].slice(0, QUESTIONS - meaning.length).map(w => ({kind: 'gap', prompt: w.ex.replace(new RegExp('\\b' + esc(w.en) + '\\b', 'i'), '_____'), answer: w.en, options: shuffle([w.en, ...pick(w, 'en').slice(0, 3).map(x => x.en)], rnd)}));
  return [...meaning, ...gaps].map((q, i) => ({id: i, ...q}));
}
export const publicQuestions = qs => qs.map(({id, kind, prompt, options}) => ({id, kind, prompt, options}));

// answers: an array with the chosen option text for each question (same order). Returns {score, total, passed, review}.
export function gradeTest(qs, answers) {
  const given = Array.isArray(answers) ? answers : [];
  const review = qs.map((q, i) => ({id: q.id, prompt: q.prompt, correct: given[i] === q.answer, answer: q.answer}));
  const score = review.filter(r => r.correct).length;
  return {score, total: qs.length, passed: score >= passMark(qs.length), review: review.filter(r => !r.correct)};
}

// Every lesson of the unit finished (a learning activity with ref lesson-<id>).
export async function unitReady(q, userId, unit) {
  const refs = unit.lessons.map(l => 'lesson-' + l.id);
  const r = await q.query(`SELECT count(DISTINCT ref) AS n FROM learning_activities WHERE user_id = $1 AND kind <> 'legacy' AND ref = ANY($2)`, [userId, refs]);
  return Number(r.rows[0].n) >= refs.length;
}

const bad = (status, message) => Object.assign(Error(message), {status});
const stateOf = v => (v && typeof v === 'object') ? v : {};
const view = (unit, s) => ({unit: unit.id, level: unit.level, title: unit.title, lessons: unit.lessons.length, best: s.best ?? null, passed: !!s.passedAt, certificate: s.certificate || null, attemptsToday: s.day === learnerDay() ? (s.n || 0) : 0, maxPerDay: MAX_PER_DAY, passPercent: PASS_PERCENT, questions: QUESTIONS});

export function createUnitTests({certEnabled = certificatesEnabled, now = Date.now} = {}) {
  async function list(db, user) {
    const out = [];
    for (const unit of COURSE) {
      const s = stateOf((await db.query('SELECT value FROM meta WHERE key = $1', [metaKey(user.id, unit.id)])).rows[0]?.value);
      out.push({...view(unit, s), ready: await unitReady(db, user.id, unit)});
    }
    return out;
  }
  async function start(db, user, unitId) {
    const unit = unitOf(unitId);
    if (!unit) throw bad(404, 'No such unit.');
    return db.tx(async q => {
      if (!(await unitReady(q, user.id, unit))) throw bad(409, 'Finish every lesson of this unit first.');
      const key = metaKey(user.id, unit.id), s = stateOf(await lockMeta(q, key)), day = learnerDay(now());
      const n = s.day === day ? (s.n || 0) : 0;
      if (n >= MAX_PER_DAY) throw bad(429, 'You can take this test 5 times a day. Try again tomorrow.');
      const seed = randomBytes(9).toString('base64url'), attemptId = randomUUID();
      await q.query('UPDATE meta SET value = $2::jsonb WHERE key = $1', [key, JSON.stringify({...s, day, n: n + 1, active: {id: attemptId, seed, startedAt: now()}})]);
      return {attemptId, unit: unit.id, level: unit.level, passPercent: PASS_PERCENT, questions: publicQuestions(buildTest(unit, seed))};
    });
  }
  async function submit(db, user, unitId, {attemptId, answers}, {shareName = false} = {}) {
    const unit = unitOf(unitId);
    if (!unit) throw bad(404, 'No such unit.');
    const result = await db.tx(async q => {
      const key = metaKey(user.id, unit.id), s = stateOf(await lockMeta(q, key));
      if (!s.active || s.active.id !== attemptId) throw bad(409, 'This test attempt is finished or not yours. Start a new one.');
      const graded = gradeTest(buildTest(unit, s.active.seed), answers);
      const next = {...s, active: null, best: Math.max(s.best ?? 0, graded.score), ...(graded.passed && !s.passedAt ? {passedAt: new Date(now()).toISOString()} : {})};
      await q.query('UPDATE meta SET value = $2::jsonb WHERE key = $1', [key, JSON.stringify(next)]);
      return graded;
    });
    let certificate = null;
    if (result.passed && certEnabled()) {
      const made = await issueLevel(db, user, {level: unit.level, unitId: unit.id, shareName});
      if (made.certificate) {
        certificate = learnerView(made.certificate);
        await db.tx(async q => { const s = stateOf(await lockMeta(q, metaKey(user.id, unit.id))); await q.query('UPDATE meta SET value = $2::jsonb WHERE key = $1', [metaKey(user.id, unit.id), JSON.stringify({...s, certificate: made.certificate.number})]); });
      }
    }
    return {...result, passPercent: PASS_PERCENT, certificate, certificateOff: result.passed && !certificate};
  }
  return {list, start, submit};
}

export function unitTestsRouter(customer, {log = () => {}, env = process.env, service = createUnitTests()} = {}) {
  const router = express.Router();
  const gate = (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); return unitTestsEnabled(env) ? next() : res.status(404).json({error: 'Not found.'}); };
  const send = async (res, fn) => { try { res.json(await fn()); } catch (e) { if (!e.status) log('error', 'unit test failed', {error: String(e?.message || e).slice(0, 200)}); res.status(e.status || 503).json({error: e.status ? e.message : 'This service is not available right now. Please try again.'}); } };
  router.get('/customer/unit-tests', gate, customer.requireUser, (req, res) => send(res, async () => ({units: await service.list(await customer.db(), req.customer)})));
  router.post('/customer/unit-tests/:unit/start', gate, customer.requireUser, (req, res) => send(res, async () => service.start(await customer.db(), req.customer, String(req.params.unit).slice(0, 40))));
  router.post('/customer/unit-tests/:unit/submit', gate, customer.requireUser, (req, res) => send(res, async () => {
    const b = req.body || {};
    if (typeof b.attemptId !== 'string' || !Array.isArray(b.answers) || b.answers.length > 50 || b.answers.some(a => typeof a !== 'string' || a.length > 200)) throw bad(400, 'Send the attempt id and your answers.');
    return service.submit(await customer.db(), req.customer, String(req.params.unit).slice(0, 40), {attemptId: b.attemptId, answers: b.answers}, {shareName: b.shareName === true});
  }));
  return router;
}
