// FEA-5: placement test v2. An adaptive test per skill (Listening, Reading, Grammar, Vocabulary) over our own item
// bank, graded on the server: the answer key never leaves this file. Behind PLACEMENT_V2=true; /api/assessment keeps
// v1 (server/engine.js) as before. See docs/PLACEMENT_V2.md.
//
// The item levels are OUR OWN ESTIMATES, not calibrated against learners (default taken, owner may change).
//
// Stop rule, per skill: start at A2; a right answer moves up one level, a wrong one down one level. Stop after 2 changes
// of direction, or after 6 items, or when the next level has no unused item (the learner is at the bottom or the top of
// the bank and has used both items there). The test is stateless: the client sends every answer so far and the server
// replays the walk, so the same answers always give the same next item and the same result.

export const SKILLS = ['Listening', 'Reading', 'Grammar', 'Vocabulary'];
export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const START_LEVEL = 'A2';
export const MAX_ITEMS = 6;
export const MAX_TURNS = 2;
export const VERSION = 2;

// Time limits (WCAG 2.2.1 Timing Adjustable): no item is timed by default. A deployment can turn limits on with
// PLACEMENT_TIME_LIMITS=on; the learner can still switch them off ('off') or extend them ten times ('extend').
// Only Listening items carry a limit (the time to answer after the audio), so the rest are never timed.
export const LISTENING_LIMIT_SEC = 90;
export const EXTEND_FACTOR = 10;
export const TIME_CHOICES = ['default', 'off', 'extend'];

const L = (id, level, audio, question, options, answer) => ({id, skill: 'Listening', level, audio, question, options, answer, timeLimitSec: LISTENING_LIMIT_SEC});
const R = (id, level, text, question, options, answer) => ({id, skill: 'Reading', level, text, question, options, answer});
const Q = skill => (id, level, question, options, answer) => ({id, skill, level, question, options, answer});
const G = Q('Grammar'), V = Q('Vocabulary');

// Two items per skill and level. Ids are new (p2-...) so they never mix with the v1 ids (v1, g1, ...).
const BANK = [
  L('p2-l-a1-1', 'A1', 'Hello, my name is Sara. I am from Egypt.', 'Where is Sara from?', ['Spain', 'Egypt', 'Japan'], 1),
  L('p2-l-a1-2', 'A1', 'The shop opens at nine.', 'When does the shop open?', ['At nine', 'At five', 'At noon'], 0),
  L('p2-l-a2-1', 'A2', 'Your appointment is on Thursday at three in the afternoon.', 'When is the appointment?', ['Thursday at 3 a.m.', 'Tuesday at 3 p.m.', 'Thursday at 3 p.m.'], 2),
  L('p2-l-a2-2', 'A2', 'The bus to the airport leaves from platform four, not platform two.', 'Which platform does the airport bus leave from?', ['Two', 'Four', 'Three'], 1),
  L('p2-l-b1-1', 'B1', 'I would have called you, but my phone ran out of battery on the way home.', 'Why did the speaker not call?', ['The phone battery was empty', 'The phone was lost', 'They forgot the number'], 0),
  L('p2-l-b1-2', 'B1', 'The meeting has been moved to next week, so please keep Friday free for the training instead.', 'What happens on Friday?', ['The meeting', 'The training', 'Nothing'], 1),
  L('p2-l-b2-1', 'B2', 'Although sales rose slightly, the rise was mostly due to higher prices rather than more customers.', 'Why did sales rise?', ['Prices went up', 'More customers came', 'A new shop opened'], 0),
  L('p2-l-b2-2', 'B2', 'I am not against the plan as such; I just think we are rushing it without enough testing.', 'What does the speaker think?', ['The plan is wrong and must stop now', 'The plan is ready to start right away', 'The plan needs more time and testing'], 2),
  L('p2-l-c1-1', 'C1', 'Far from settling the matter, the report has only raised further questions about how the figures were collected.', 'What did the report do?', ['It answered every open question fully', 'It raised new doubts about the data', 'It corrected all the earlier figures'], 1),
  L('p2-l-c1-2', 'C1', 'She was hardly the first to suggest it, but she was the one who saw it through.', 'What is said about her?', ['She had the idea first', 'She opposed the idea', 'She made the idea happen'], 2),
  L('p2-l-c2-1', 'C2', 'His apology, such as it was, did little to placate those who had borne the brunt of the decision.', 'How was the apology received?', ['It was sincere and calmed everyone who was affected', 'It was never given to the people who were affected', 'It was weak and did not satisfy those most affected'], 2),
  L('p2-l-c2-2', 'C2', 'To call the results encouraging would be stretching it, though they are not without merit.', 'How does the speaker judge the results?', ['Somewhat useful but not encouraging', 'Of no value or use to anyone', 'Very good and clearly encouraging'], 0),

  R('p2-r-a1-1', 'A1', 'Tom has a cat. The cat is black.', 'What colour is the cat?', ['White', 'Brown', 'Black'], 2),
  R('p2-r-a1-2', 'A1', 'Open: Monday to Friday. Closed: Saturday and Sunday.', 'Is it open on Sunday?', ['Yes', 'No', 'Only in the morning'], 1),
  R('p2-r-a2-1', 'A2', 'The train leaves at 8:30. Please arrive 15 minutes early.', 'When should you arrive?', ['8:15', '8:30', '8:45'], 0),
  R('p2-r-a2-2', 'A2', 'Dear Ali, I cannot come to dinner on Friday because I am working late. Can we meet on Saturday? Mona', 'Why is Mona writing?', ['To invite Ali to work', 'To cancel for ever', 'To change the day'], 2),
  R('p2-r-b1-1', 'B1', 'Guests must leave their rooms by 11 a.m. on the day they leave. Late check-out is possible for a small charge if the hotel is not full.', 'What can a guest do to stay after 11 a.m.?', ['Nothing; everyone leaves by 11 a.m.', 'Ask the hotel for a free extra night', 'Pay a little extra, if rooms are free'], 2),
  R('p2-r-b1-2', 'B1', 'The course is free, but places are limited, so we will accept people in the order their forms arrive.', 'How are people chosen?', ['By a short entry test', 'By who sends the form first', 'By age, oldest people first'], 1),
  R('p2-r-b2-1', 'B2', 'Remote work saves commuting time, yet several studies suggest it can make it harder for new staff to learn from colleagues.', 'What drawback of remote work is mentioned?', ['It costs more', 'New staff learn less from others', 'It takes more time to travel'], 1),
  R('p2-r-b2-2', 'B2', 'The warranty covers faults in manufacture but not damage caused by misuse, which must be repaired at the owner’s expense.', 'Who pays to repair a phone the owner dropped?', ['The owner', 'The shop', 'The maker'], 0),
  R('p2-r-c1-1', 'C1', 'Critics argue the policy treats the symptoms of the housing shortage while leaving its underlying causes largely untouched.', 'What do critics say?', ['The policy fixes the root problem', 'There is no housing shortage', 'The policy deals only with surface effects'], 2),
  R('p2-r-c1-2', 'C1', 'The novel’s appeal lies less in its plot, which is fairly conventional, than in the precision of its observations.', 'What makes the novel attractive?', ['Its careful detail', 'Its length', 'Its unusual plot'], 0),
  R('p2-r-c2-1', 'C2', 'Notwithstanding its avowed neutrality, the commission’s report reads in places like a brief for the very interests it was meant to scrutinise.', 'What is implied about the report?', ['It sometimes seems to favour those it was examining', 'It is fully neutral towards everyone it examined', 'It was never published or shared with the public'], 0),
  R('p2-r-c2-2', 'C2', 'That the experiment failed is less telling than the fact that nobody had thought to question its premise beforehand.', 'What does the writer find most significant?', ['That the experiment failed in the end', 'That nobody questioned the basic idea earlier', 'How much the experiment cost to run'], 1),

  G('p2-g-a1-1', 'A1', 'Choose the correct sentence.', ['She is a teacher.', 'She are a teacher.', 'She am a teacher.'], 0),
  G('p2-g-a1-2', 'A1', 'Complete: “There ___ two books on the table.”', ['is', 'be', 'are'], 2),
  G('p2-g-a2-1', 'A2', 'Choose the correct sentence.', ['She go to work yesterday.', 'She went to work yesterday.', 'She gone to work yesterday.'], 1),
  G('p2-g-a2-2', 'A2', 'Complete: “I have lived here ___ 2019.”', ['since', 'for', 'from'], 0),
  G('p2-g-b1-1', 'B1', 'Complete: “If I had more time, I ___ another language.”', ['would learn', 'learn', 'will learned'], 0),
  G('p2-g-b1-2', 'B1', 'Complete: “The letter ___ yesterday.”', ['sent', 'has sent', 'was sent'], 2),
  G('p2-g-b2-1', 'B2', 'Complete: “By the time we arrived, the film ___.”', ['already started', 'has already started', 'had already started'], 2),
  G('p2-g-b2-2', 'B2', 'Choose the correct sentence.', ['I wish I have told her earlier.', 'I wish I had told her earlier.', 'I wish I told her earlier.'], 1),
  G('p2-g-c1-1', 'C1', 'Complete: “Not until the end of the meeting ___ the real problem.”', ['did we realise', 'we realised', 'we did realise'], 0),
  G('p2-g-c1-2', 'C1', 'Complete: “Had I known about the delay, I ___ a later train.”', ['will have taken', 'would have taken', 'would had taken'], 1),
  G('p2-g-c2-1', 'C2', 'Complete: “___ the circumstances, her decision was understandable.”', ['Giving', 'Given', 'To give'], 1),
  G('p2-g-c2-2', 'C2', 'Complete: “It is high time the council ___ the problem seriously.”', ['takes', 'will take', 'took'], 2),

  V('p2-v-a1-1', 'A1', 'Which one is a fruit?', ['Bus', 'Chair', 'Apple'], 2),
  V('p2-v-a1-2', 'A1', 'What is the opposite of “hot”?', ['Cold', 'Big', 'Fast'], 0),
  V('p2-v-a2-1', 'A2', 'What does “departure” mean?', ['Arriving home', 'Leaving a place', 'A type of ticket'], 1),
  V('p2-v-a2-2', 'A2', '“I need to book a table.” Here “book” means…', ['Reserve', 'Read', 'Write'], 0),
  V('p2-v-b1-1', 'B1', '“A deadline” is…', ['A long and formal job interview', 'A final date to finish something', 'A regular company team meeting'], 1),
  V('p2-v-b1-2', 'B1', 'Choose the best word: “The price ___ breakfast.”', ['consists', 'explains', 'includes'], 2),
  V('p2-v-b2-1', 'B2', '“The plan was put on hold.” This means it was…', ['Cancelled for ever', 'Delayed for a time', 'Finished early'], 1),
  V('p2-v-b2-2', 'B2', 'Which word means “easy to see or understand”?', ['Odd', 'Obscure', 'Obvious'], 2),
  V('p2-v-c1-1', 'C1', '“Her argument was compelling.” This means it was…', ['Very convincing', 'Rather confusing', 'Far too long'], 0),
  V('p2-v-c1-2', 'C1', 'Choose the best word: “The new rules will ___ the process.”', ['mainstream', 'downstream', 'streamline'], 2),
  V('p2-v-c2-1', 'C2', '“His remarks were rather disingenuous.” This means they were…', ['Not sincere, pretending to know less', 'Honest, open and easy to trust', 'Very clever and carefully argued'], 0),
  V('p2-v-c2-2', 'C2', 'Which word means “to make a bad situation less severe”?', ['Exacerbate', 'Mitigate', 'Instigate'], 1),
];
Object.freeze(BANK).forEach(i => { Object.freeze(i.options); Object.freeze(i); }); // deep: items and their options
export {BANK}; // server-only: it holds the answer key
const BY_ID = new Map(BANK.map(i => [i.id, i]));
// The two items of a level in bank order, or, with a seed, in an order that depends on the seed (FNV-1a of seed and
// id). The seed is fixed for one attempt (the server derives it from the learner and their attempt count), so the
// replay stays deterministic within an attempt and a retake can start each level on the other item.
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const itemsAt = (skill, level, seed = null) => {
  const items = BANK.filter(i => i.skill === skill && i.level === level);
  return seed === null ? items : items.slice().sort((a, b) => fnv(seed + ':' + a.id) - fnv(seed + ':' + b.id) || (a.id < b.id ? -1 : 1));
};

// What the client may see of an item: never the answer.
export const publicItem = ({answer, ...item}) => item;

// The effective time limit in seconds, or null (untimed). env.PLACEMENT_TIME_LIMITS=on turns limits on; the learner's
// choice 'off' removes them and 'extend' multiplies them by ten.
export function timeLimit(item, {env = process.env, time = 'default'} = {}) {
  if (!item.timeLimitSec || env.PLACEMENT_TIME_LIMITS !== 'on' || time === 'off') return null;
  return time === 'extend' ? item.timeLimitSec * EXTEND_FACTOR : item.timeLimitSec;
}

// Replays one skill's walk over the answers given so far. answers: {itemId: optionIndex}.
// Returns {asked: [{id, level, correct}], next: item or null, done}.
export function walk(skill, answers = {}, seed = null) {
  const asked = [];
  let level = LEVELS.indexOf(START_LEVEL), dir = 0, turns = 0;
  for (;;) {
    if (asked.length >= MAX_ITEMS || turns >= MAX_TURNS) return {asked, next: null, done: true};
    const item = itemsAt(skill, LEVELS[level], seed).find(i => !asked.some(a => a.id === i.id));
    if (!item) return {asked, next: null, done: true};
    if (!Object.hasOwn(answers, item.id)) return {asked, next: item, done: false};
    const correct = Number(answers[item.id]) === item.answer;
    asked.push({id: item.id, level: LEVELS[level], correct});
    const step = correct ? 1 : -1;
    if (dir !== 0 && step !== dir) turns++;
    dir = step;
    level = Math.min(LEVELS.length - 1, Math.max(0, level + step));
  }
}

// Default taken, owner may change: a skill's level is the highest level passed, with no failed level below it.
// Passed: at least as many right as wrong answers at that level (a 1-1 tie counts as passed). Failed: more wrong than
// right. The walk stops counting at the first failed level. With nothing passed, A1 (the bottom of the bank).
export function skillLevel(asked) {
  let best = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const at = asked.filter(a => a.level === LEVELS[i]), right = at.filter(a => a.correct).length, wrong = at.length - right;
    if (!at.length) continue;
    if (wrong > right) break;
    best = i;
  }
  return LEVELS[best];
}
export const overallLevel = levels => LEVELS[levels.map(l => LEVELS.indexOf(l)).sort((a, b) => a - b)[Math.floor((levels.length - 1) / 2)]];

// The 0..100 score per skill that the app and the learner model read (the v1 result shape). Default taken: the level
// index mapped to 35..90. Speaking, Writing, Pronunciation and Fluency keep the v1 starting values (no evidence here).
export const scoreFor = lv => 35 + 11 * LEVELS.indexOf(lv);
const SCORE = scoreFor;

// One step of the test: the answers so far in, the next item per unfinished skill out, or the result when all four
// skills are done. The result keeps the v1 shape (correct, total, level, skills, detail, confidence) and adds
// version, skillLevels and items.
export function placementStep(answers = {}, opts = {}) {
  const walks = Object.fromEntries(SKILLS.map(s => [s, walk(s, answers, opts.seed ?? null)]));
  const next = SKILLS.filter(s => !walks[s].done).map(s => ({...publicItem(walks[s].next), timeLimitSec: timeLimit(walks[s].next, opts), instruction: INSTRUCTIONS.skills[s]}));
  const answered = SKILLS.reduce((n, s) => n + walks[s].asked.length, 0);
  if (next.length) return {done: false, next, answered, ...(answered === 0 ? {intro: INSTRUCTIONS.intro, timing: INSTRUCTIONS.timing} : {})};
  const result = resultFrom(walks);
  return {done: true, result, message: fill(INSTRUCTIONS.result, {level: result.level})};
}

function resultFrom(walks) {
  const skillLevels = Object.fromEntries(SKILLS.map(s => [s, skillLevel(walks[s].asked)]));
  const detail = SKILLS.flatMap(s => walks[s].asked.map(a => ({id: a.id, skill: s, level: a.level, correct: a.correct})));
  const skills = {Speaking: 45, Listening: 45, Reading: 45, Writing: 42, Grammar: 45, Vocabulary: 45, Pronunciation: 42, Fluency: 42};
  for (const s of SKILLS) skills[s] = SCORE(skillLevels[s]);
  return {
    version: VERSION, correct: detail.filter(d => d.correct).length, total: detail.length,
    level: overallLevel(SKILLS.map(s => skillLevels[s])), skillLevels, skills, detail,
    confidence: 'Initial estimate from our own item levels · speaking and writing need live evidence',
  };
}

// Cleans the client's answers: only known item ids, integer option indexes, at most 4 skills x 6 items.
export function cleanAnswers(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  // filter first, then cap: junk keys sent first cannot push out real answers
  const good = Object.entries(raw).filter(([k, v]) => BY_ID.has(k) && Number.isInteger(v) && v >= 0 && v < 10);
  for (const [k, v] of good.slice(0, 100)) out[k] = v;
  return out;
}

// Retake rule (default taken, owner may change): one completed v2 attempt per learner per 7 days.
export const RETAKE_DAYS = 7;
// Rate limit on POST /api/assessment/v2, with its own key prefix: per learner when signed in, and a higher, separate
// count per address when signed out (a school behind one address must not be blocked).
export const RATE_LIMIT = {prefix: 'placement-v2', limit: 30, anonLimit: 120, windowMs: 10 * 60 * 1000};
// A limit from the environment counts only when it is a positive whole number; anything else (empty, text, 0, a
// negative or a fraction) uses the default, so a bad value can never switch the limit off.
// A very large value (past Number.MAX_SAFE_INTEGER, which could round to Infinity) also uses the default.
export const limitFrom = (raw, fallback) => /^\s*[1-9]\d*\s*$/.test(String(raw ?? '')) && Number.isSafeInteger(Number(raw)) ? Number(raw) : fallback;

// Why an admin overrides a level: a fixed list; a short note (up to 200 characters) only with 'other'.
export const OVERRIDE_REASONS = ['teacher-interview', 'retest-in-class', 'data-error', 'other'];
export const OVERRIDE_NOTE_MAX = 200;
export function overrideReasonFrom(body = {}) {
  const code = String(body?.reason ?? '').trim();
  if (!OVERRIDE_REASONS.includes(code)) return {error: `Choose a reason: ${OVERRIDE_REASONS.join(', ')}.`};
  // control characters (C0, DEL, C1) and bidi or invisible format characters (U+061C, U+200B-U+200F, U+202A-U+202E,
  // U+2060-U+206F, U+FEFF) become spaces, so the note shows as plain text in the audit list
  const note = body?.note == null ? '' : String(body.note).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  if (code !== 'other' && note) return {error: 'A note is only for the reason "other".'};
  if (code === 'other' && (note.length < 3 || note.length > OVERRIDE_NOTE_MAX)) return {error: `With "other", add a note of 3 to ${OVERRIDE_NOTE_MAX} characters.`};
  return {reason: code, ...(code === 'other' ? {note} : {})};
}

// Learner-facing text for the screen PR, in English and Arabic (the judges review it). {level} and {date} are filled.
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
// {date} is the Cairo learner day (YYYY-MM-DD) of retryAt. The screen PR must wrap {date} and {level} in a
// left-to-right span (<bdi dir="ltr">) inside the Arabic text.
export const INSTRUCTIONS = deepFreeze({
  intro: {
    en: 'This test has four short parts: listening, reading, grammar and vocabulary. The questions get easier or harder based on your answers. There is no time limit unless this site has turned one on.',
    ar: 'يتكوّن هذا الاختبار من أربعة أجزاء قصيرة: الاستماع والقراءة والقواعد والمفردات. تصبح الأسئلة أسهل أو أصعب حسب إجاباتك. لا يوجد وقت محدد للإجابة إلا إذا فعّله الموقع.',
  },
  timing: {
    en: 'Some listening questions can have a time limit. You can turn time limits off, or make them ten times as long.',
    ar: 'قد يكون لبعض أسئلة الاستماع وقت محدد. يمكنك إيقاف الوقت المحدد، أو جعله عشرة أضعاف.',
    choices: {
      default: {en: 'Keep the default', ar: 'الإعداد الافتراضي'},
      off: {en: 'No time limits', ar: 'بدون وقت محدد'},
      extend: {en: 'More time (ten times as long)', ar: 'وقت أطول (عشرة أضعاف)'},
    },
  },
  result: {
    en: 'Your starting level is {level}. This is a first estimate from our own questions, not a certificate. Speaking and writing are not tested here. You can take the test again after 7 days.',
    ar: 'مستواك المبدئي هو {level}. هذا تقدير أولي من أسئلتنا، وليس شهادة. لا يقيس هذا الاختبار التحدث والكتابة. يمكنك إعادة الاختبار بعد 7 أيام.',
  },
  retake: {
    en: 'You can take the placement test again after {date}.',
    ar: 'يمكنك إعادة اختبار تحديد المستوى بعد {date}.',
  },
  skills: {
    Listening: {en: 'Listen, then choose the correct answer.', ar: 'استمع، ثم اختر الإجابة الصحيحة.'},
    Reading: {en: 'Read, then choose the correct answer.', ar: 'اقرأ، ثم اختر الإجابة الصحيحة.'},
    Grammar: {en: 'Choose the correct answer.', ar: 'اختر الإجابة الصحيحة.'},
    Vocabulary: {en: 'Choose the word or meaning that fits.', ar: 'اختر الكلمة أو المعنى المناسب.'},
  },
});
export const fill = (t, vars) => ({en: t.en.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ''), ar: t.ar.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')});

export const placementV2Enabled = (env = process.env) => env.PLACEMENT_V2 === 'true';

// Step 2.7: the two optional samples at the start. By rules only: how many words, how many different ones, the pace and known
// mistakes. The result is a word, never a CEFR level: one short sample cannot show a level. The text itself is not stored.
export const SAMPLES = {
  speak: ['Tell me about yourself.', 'What did you do yesterday?', 'Describe the place where you live.'],
  write: ['Write to a friend and cancel tonight\'s dinner. Say why.', 'Write two or three sentences about your work or study.'],
};
export const BANDS = ['starting', 'building', 'comfortable'];
export function sampleBand({kind, text, seconds = 0, mistakes = 0}) {
  if (!Object.hasOwn(SAMPLES, kind)) return null;
  const words = String(text || '').toLowerCase().match(/[a-z]+(?:'[a-z]+)*/g) || [], different = new Set(words).size;
  if (words.length < 4) return null; // too little to say anything about
  const pace = kind === 'speak' && seconds >= 5 ? Math.round(words.length / seconds * 60) : null;
  let points = (words.length >= 15) + (words.length >= 40) + (different >= 12) + (different >= 28);
  if (pace !== null) points += (pace >= 50) + (pace >= 90) - 1;
  points -= mistakes >= 3 ? 2 : mistakes >= 1 ? 1 : 0;
  return {band: BANDS[points >= 4 ? 2 : points >= 2 ? 1 : 0], words: words.length, different, ...(pace === null ? {} : {pace})};
}
