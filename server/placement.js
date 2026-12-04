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
  L('p2-l-a2-2', 'A2', 'The bus to the airport leaves from platform four, not platform two.', 'Which platform does the airport bus leave from?', ['Two', 'Three', 'Four'], 2),
  L('p2-l-b1-1', 'B1', 'I would have called you, but my phone ran out of battery on the way home.', 'Why did the speaker not call?', ['The phone battery was empty', 'The phone was lost', 'They forgot the number'], 0),
  L('p2-l-b1-2', 'B1', 'The meeting has been moved to next week, so please keep Friday free for the training instead.', 'What happens on Friday?', ['The meeting', 'The training', 'Nothing'], 1),
  L('p2-l-b2-1', 'B2', 'Although sales rose slightly, the rise was mostly due to higher prices rather than more customers.', 'Why did sales rise?', ['Prices went up', 'More customers came', 'A new shop opened'], 0),
  L('p2-l-b2-2', 'B2', 'I am not against the plan as such; I just think we are rushing it without enough testing.', 'What does the speaker think?', ['The plan is bad', 'The plan should be cancelled', 'The plan needs more time and testing'], 2),
  L('p2-l-c1-1', 'C1', 'Far from settling the matter, the report has only raised further questions about how the figures were collected.', 'What did the report do?', ['It answered every question', 'It raised new doubts about the data', 'It changed the figures'], 1),
  L('p2-l-c1-2', 'C1', 'She was hardly the first to suggest it, but she was the one who saw it through.', 'What is said about her?', ['She had the idea first', 'She made the idea happen', 'She opposed the idea'], 1),
  L('p2-l-c2-1', 'C2', 'His apology, such as it was, did little to placate those who had borne the brunt of the decision.', 'How was the apology received?', ['It calmed everyone', 'It was never given', 'It was weak and did not satisfy those most affected'], 2),
  L('p2-l-c2-2', 'C2', 'To call the results encouraging would be stretching it, though they are not without merit.', 'How does the speaker judge the results?', ['Somewhat useful but not encouraging', 'Of no value at all', 'Very good'], 0),

  R('p2-r-a1-1', 'A1', 'Tom has a cat. The cat is black.', 'What colour is the cat?', ['White', 'Brown', 'Black'], 2),
  R('p2-r-a1-2', 'A1', 'Open: Monday to Friday. Closed: Saturday and Sunday.', 'Is it open on Sunday?', ['Yes', 'No', 'Only in the morning'], 1),
  R('p2-r-a2-1', 'A2', 'The train leaves at 8:30. Please arrive 15 minutes early.', 'When should you arrive?', ['8:15', '8:30', '8:45'], 0),
  R('p2-r-a2-2', 'A2', 'Dear Ali, I cannot come to dinner on Friday because I am working late. Can we meet on Saturday? Mona', 'Why is Mona writing?', ['To change the day', 'To cancel for ever', 'To invite Ali to work'], 0),
  R('p2-r-b1-1', 'B1', 'Guests must leave their rooms by 11 a.m. on the day they leave. Late check-out is possible for a small charge if the hotel is not full.', 'What can a guest do to stay after 11 a.m.?', ['Nothing', 'Ask for a free night', 'Pay a little extra, if rooms are free'], 2),
  R('p2-r-b1-2', 'B1', 'The course is free, but places are limited, so we will accept people in the order their forms arrive.', 'How are people chosen?', ['By a test', 'By who sends the form first', 'By age'], 1),
  R('p2-r-b2-1', 'B2', 'Remote work saves commuting time, yet several studies suggest it can make it harder for new staff to learn from colleagues.', 'What drawback of remote work is mentioned?', ['It costs more', 'New staff learn less from others', 'It takes more time to travel'], 1),
  R('p2-r-b2-2', 'B2', 'The warranty covers faults in manufacture but not damage caused by misuse, which must be repaired at the owner’s expense.', 'Who pays to repair a phone the owner dropped?', ['The owner', 'The shop', 'The maker'], 0),
  R('p2-r-c1-1', 'C1', 'Critics argue the policy treats the symptoms of the housing shortage while leaving its underlying causes largely untouched.', 'What do critics say?', ['The policy fixes the root problem', 'There is no housing shortage', 'The policy deals only with surface effects'], 2),
  R('p2-r-c1-2', 'C1', 'The novel’s appeal lies less in its plot, which is fairly conventional, than in the precision of its observations.', 'What makes the novel attractive?', ['Its unusual plot', 'Its length', 'Its careful detail'], 2),
  R('p2-r-c2-1', 'C2', 'Notwithstanding its avowed neutrality, the commission’s report reads in places like a brief for the very interests it was meant to scrutinise.', 'What is implied about the report?', ['It sometimes seems to favour those it was examining', 'It is fully neutral', 'It was never published'], 0),
  R('p2-r-c2-2', 'C2', 'That the experiment failed is less telling than the fact that nobody had thought to question its premise beforehand.', 'What does the writer find most significant?', ['The failure itself', 'That nobody questioned the basic idea earlier', 'The cost of the experiment'], 1),

  G('p2-g-a1-1', 'A1', 'Choose the correct sentence.', ['She is a teacher.', 'She are a teacher.', 'She am a teacher.'], 0),
  G('p2-g-a1-2', 'A1', 'Complete: “There ___ two books on the table.”', ['is', 'be', 'are'], 2),
  G('p2-g-a2-1', 'A2', 'Choose the correct sentence.', ['She go to work yesterday.', 'She went to work yesterday.', 'She gone to work yesterday.'], 1),
  G('p2-g-a2-2', 'A2', 'Complete: “I have lived here ___ 2019.”', ['for', 'since', 'from'], 1),
  G('p2-g-b1-1', 'B1', 'Complete: “If I had more time, I ___ another language.”', ['would learn', 'learn', 'will learned'], 0),
  G('p2-g-b1-2', 'B1', 'Complete: “The letter ___ yesterday.”', ['sent', 'has sent', 'was sent'], 2),
  G('p2-g-b2-1', 'B2', 'Complete: “By the time we arrived, the film ___.”', ['already started', 'has already started', 'had already started'], 2),
  G('p2-g-b2-2', 'B2', 'Choose the correct sentence.', ['I wish I have told her earlier.', 'I wish I had told her earlier.', 'I wish I told her earlier.'], 1),
  G('p2-g-c1-1', 'C1', 'Complete: “Not until the end of the meeting ___ the real problem.”', ['did we realise', 'we realised', 'we did realise'], 0),
  G('p2-g-c1-2', 'C1', 'Complete: “Had I known about the delay, I ___ a later train.”', ['would have taken', 'would take', 'had taken'], 0),
  G('p2-g-c2-1', 'C2', 'Complete: “___ the circumstances, her decision was understandable.”', ['Giving', 'Given', 'To give'], 1),
  G('p2-g-c2-2', 'C2', 'Complete: “It is high time the council ___ the problem seriously.”', ['takes', 'will take', 'took'], 2),

  V('p2-v-a1-1', 'A1', 'Which one is a fruit?', ['Bus', 'Chair', 'Apple'], 2),
  V('p2-v-a1-2', 'A1', 'What is the opposite of “hot”?', ['Cold', 'Big', 'Fast'], 0),
  V('p2-v-a2-1', 'A2', 'What does “departure” mean?', ['Arriving home', 'Leaving a place', 'A type of ticket'], 1),
  V('p2-v-a2-2', 'A2', '“I need to book a table.” Here “book” means…', ['Reserve', 'Read', 'Write'], 0),
  V('p2-v-b1-1', 'B1', '“A deadline” is…', ['A job interview', 'A final date to finish something', 'A company meeting'], 1),
  V('p2-v-b1-2', 'B1', 'Choose the best word: “The price ___ breakfast.”', ['consists', 'explains', 'includes'], 2),
  V('p2-v-b2-1', 'B2', '“The plan was put on hold.” This means it was…', ['Cancelled for ever', 'Delayed for a time', 'Finished early'], 1),
  V('p2-v-b2-2', 'B2', 'Which word means “easy to see or understand”?', ['Odd', 'Obscure', 'Obvious'], 2),
  V('p2-v-c1-1', 'C1', '“Her argument was compelling.” This means it was…', ['Very convincing', 'Confusing', 'Too long'], 0),
  V('p2-v-c1-2', 'C1', 'Choose the best word: “The new rules will ___ the process.”', ['mainstream', 'streamside', 'streamline'], 2),
  V('p2-v-c2-1', 'C2', '“His remarks were rather disingenuous.” This means they were…', ['Not sincere, pretending to know less', 'Honest and open', 'Very clever'], 0),
  V('p2-v-c2-2', 'C2', 'Which word means “to make a bad situation less severe”?', ['Exacerbate', 'Mitigate', 'Instigate'], 1),
];
Object.freeze(BANK).forEach(Object.freeze);
export {BANK}; // server-only: it holds the answer key
const BY_ID = new Map(BANK.map(i => [i.id, i]));
const itemsAt = (skill, level) => BANK.filter(i => i.skill === skill && i.level === level);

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
export function walk(skill, answers = {}) {
  const asked = [];
  let level = LEVELS.indexOf(START_LEVEL), dir = 0, turns = 0;
  for (;;) {
    if (asked.length >= MAX_ITEMS || turns >= MAX_TURNS) return {asked, next: null, done: true};
    const item = itemsAt(skill, LEVELS[level]).find(i => !asked.some(a => a.id === i.id));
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

// Default taken, owner may change: a skill's level is the highest level where the learner got more items right than
// wrong; with none, A1 (the bottom of the bank). The overall level is the lower middle of the four skill levels.
export function skillLevel(asked) {
  let best = 0;
  LEVELS.forEach((lv, i) => {
    const at = asked.filter(a => a.level === lv), right = at.filter(a => a.correct).length;
    if (right > at.length - right) best = Math.max(best, i);
  });
  return LEVELS[best];
}
export const overallLevel = levels => LEVELS[levels.map(l => LEVELS.indexOf(l)).sort((a, b) => a - b)[Math.floor((levels.length - 1) / 2)]];

// The 0..100 score per skill that the app and the learner model read (the v1 result shape). Default taken: the level
// index mapped to 35..90. Speaking, Writing, Pronunciation and Fluency keep the v1 starting values (no evidence here).
const SCORE = lv => 35 + 11 * LEVELS.indexOf(lv);

// One step of the test: the answers so far in, the next item per unfinished skill out, or the result when all four
// skills are done. The result keeps the v1 shape (correct, total, level, skills, detail, confidence) and adds
// version, skillLevels and items.
export function placementStep(answers = {}, opts = {}) {
  const walks = Object.fromEntries(SKILLS.map(s => [s, walk(s, answers)]));
  const next = SKILLS.filter(s => !walks[s].done).map(s => ({...publicItem(walks[s].next), timeLimitSec: timeLimit(walks[s].next, opts)}));
  if (next.length) return {done: false, next, answered: SKILLS.reduce((n, s) => n + walks[s].asked.length, 0)};
  return {done: true, result: resultFrom(walks)};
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
  for (const [k, v] of Object.entries(raw).slice(0, 100)) if (BY_ID.has(k) && Number.isInteger(v) && v >= 0 && v < 10) out[k] = v;
  return out;
}

export const placementV2Enabled = (env = process.env) => env.PLACEMENT_V2 === 'true';
