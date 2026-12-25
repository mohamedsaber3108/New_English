// Graded reader (feature 6) and listening with a clickable transcript (feature 18). Short texts of our own writing,
// graded by our own estimate (A1, A2, B1), not calibrated. Each glossed word has an English and an Arabic meaning.
// A text is a list of sentences; tapping a glossed word shows its meaning, tapping a sentence reads it aloud.

const g = (en, ar) => ({en, ar});
export const READER_TEXTS = [
  {id: 'a1-morning', level: 'A1', title: 'My morning', minutes: 2,
    sentences: ['I get up at seven o\'clock.', 'I drink a cup of tea with milk.', 'Then I take the bus to work.', 'The bus is often late, so I read a book.', 'I like my quiet mornings.'],
    glossary: {'get up': g('leave your bed', 'ينهض من النوم'), cup: g('a small container for drinks', 'كوب'), take: g('use a bus, train or taxi', 'يركب'), often: g('many times', 'غالبًا'), late: g('after the right time', 'متأخر'), quiet: g('with little noise', 'هادئ')},
    questions: [{q: 'How does the writer go to work?', options: ['By bus', 'By car', 'On foot'], answer: 0}, {q: 'What does the writer do when the bus is late?', options: ['Calls a taxi', 'Reads a book', 'Goes home'], answer: 1}]},
  {id: 'a1-market', level: 'A1', title: 'At the market', minutes: 2,
    sentences: ['On Friday I go to the market.', 'I buy tomatoes, bread and cheese.', 'The seller is my neighbour.', 'He always gives me a good price.', 'I pay and say thank you.'],
    glossary: {market: g('a place where people sell food and things', 'سوق'), buy: g('get something for money', 'يشتري'), seller: g('a person who sells', 'بائع'), neighbour: g('a person who lives near you', 'جار'), price: g('how much something costs', 'سعر'), pay: g('give money for something', 'يدفع')},
    questions: [{q: 'When does the writer go to the market?', options: ['On Monday', 'On Friday', 'Every day'], answer: 1}, {q: 'Who is the seller?', options: ['A friend from work', 'The writer\'s neighbour', 'A teacher'], answer: 1}]},
  {id: 'a2-new-job', level: 'A2', title: 'A new job', minutes: 3,
    sentences: ['Last month Salma started a new job at a hotel.', 'She works at the reception desk.', 'Guests ask her many questions every day.', 'At first she was nervous, but now she feels confident.', 'Her manager says she is very helpful.', 'Next year she wants to learn French too.'],
    glossary: {started: g('began (past of start)', 'بدأ (بدأت)'), reception: g('the desk where guests arrive', 'الاستقبال'), guests: g('people who stay at a hotel', 'نزلاء'), nervous: g('a little afraid', 'متوتر (متوترة)'), confident: g('sure of yourself', 'واثق من نفسه (واثقة من نفسها)'), helpful: g('ready to help', 'متعاون (متعاونة)'), manager: g('the person in charge', 'المدير')},
    questions: [{q: 'Where does Salma work?', options: ['In a bank', 'At a hotel', 'In a school'], answer: 1}, {q: 'How does she feel now?', options: ['Nervous', 'Bored', 'Confident'], answer: 2}]},
  {id: 'a2-trip', level: 'A2', title: 'A trip to Alexandria', minutes: 3,
    sentences: ['In the summer we visited Alexandria for three days.', 'We stayed in a small hotel near the sea.', 'Every evening we walked along the Corniche.', 'We ate fresh fish and drank sugar cane juice.', 'On the last day it rained, so we visited the library.', 'It was a short but wonderful holiday.'],
    glossary: {visited: g('went to see a place', 'زرنا'), stayed: g('lived for a short time', 'أقمنا'), along: g('from one end towards the other', 'على امتداد'), fresh: g('new, not old', 'طازج'), rained: g('water fell from the sky', 'أمطرت'), wonderful: g('very good', 'رائع')},
    questions: [{q: 'How long was the trip?', options: ['One day', 'Three days', 'Two weeks'], answer: 1}, {q: 'Why did they visit the library?', options: ['It rained', 'It was closed', 'A friend asked'], answer: 0}]},
  {id: 'b1-remote', level: 'B1', title: 'Working from home', minutes: 4,
    sentences: ['More people now work from home for at least part of the week.', 'They save time because they do not travel to an office.', 'However, some workers say they feel lonely without colleagues.', 'Others find it hard to separate work from family life.', 'Experts suggest keeping a fixed schedule and a separate workspace.', 'For many companies, a mix of home and office work seems to be the best solution.'],
    glossary: {'at least': g('not less than', 'على الأقل'), save: g('use less of something', 'يوفّر'), however: g('used to add a contrasting idea', 'ومع ذلك'), lonely: g('sad because you are alone', 'وحيد'), colleagues: g('people you work with', 'زملاء العمل'), separate: g('keep apart', 'يفصل'), schedule: g('a plan of times', 'جدول مواعيد'), solution: g('a way to fix a problem', 'حل')},
    questions: [{q: 'What problem do some home workers have?', options: ['They feel lonely', 'They earn less money', 'They travel more'], answer: 0}, {q: 'What do experts suggest?', options: ['Working at night', 'A fixed schedule and a separate workspace', 'Changing jobs'], answer: 1}, {q: 'What does the writer think many companies will choose?', options: ['Only office work', 'Only home work', 'A mix of both'], answer: 2}]},
  {id: 'b1-apps', level: 'B1', title: 'Learning with apps', minutes: 4,
    sentences: ['Language apps have become very popular in recent years.', 'They let learners practise for a few minutes whenever they have time.', 'Short daily practice is often more effective than one long lesson a week.', 'On the other hand, apps cannot always correct pronunciation well.', 'That is why many learners combine an app with real conversations.', 'The key is to keep going, even on busy days.'],
    glossary: {popular: g('liked by many people', 'شائع'), recent: g('not long ago', 'حديث، أخير'), whenever: g('at any time that', 'كلما'), effective: g('working well', 'فعّال'), 'on the other hand': g('used to give the opposite side', 'من ناحية أخرى'), correct: g('fix mistakes', 'يصحح'), combine: g('use two things together', 'يجمع بين'), key: g('the most important thing', 'الأهم')},
    questions: [{q: 'What is often more effective, according to the text?', options: ['One long lesson a week', 'Short daily practice', 'No practice on busy days'], answer: 1}, {q: 'What can apps not always do well?', options: ['Correct pronunciation', 'Work on a phone', 'Fit into a busy day'], answer: 0}, {q: 'Why do many learners use real conversations too?', options: ['Apps are too expensive', 'Apps cannot always correct pronunciation', 'Conversations are faster to start'], answer: 1}]},
];
const EXTRA_READER_TEXTS = [
  ['a1-bus','A1','The bus stop','The bus stops near my home.','I wait with my neighbour.','We arrive at work on time.'],
  ['a1-family','A1','My family','My family eats dinner together.','We talk about our day.','Then we wash the dishes.'],
  ['a1-weekend','A1','A quiet weekend','On Saturday I clean my room.','In the afternoon I watch a film.','On Sunday I call my sister.'],
  ['a2-coffee','A2','A coffee meeting','Mina meets a colleague at a small cafe.','They discuss a new project.','She writes three useful notes before they leave.'],
  ['a2-flat','A2','Looking for a flat','Omar wants a flat near his office.','He asks about the rent and the bills.','The owner promises to send the details tomorrow.'],
  ['a2-message','A2','A useful message','Nour sends a short message to her manager.','She explains the delay and suggests a new time.','Her manager replies before lunch.'],
  ['b1-feedback','B1','Useful feedback','A team leader gives feedback after a presentation.','She names one strong point and one place to improve.','The speaker writes the advice down and tries again.'],
  ['b1-change','B1','A change at work','The company changes its booking system.','At first, several staff members make small mistakes.','A short guide helps everyone work faster.'],
  ['b1-neighbour','B1','A helpful neighbour','A neighbour notices water near the front door.','He tells the building manager before the problem grows.','The repair team arrives that afternoon.'],
  ['b1-train','B1','The missed train','Leila misses her train because the platform changes.','She checks the board and asks an employee for help.','The next train leaves twenty minutes later.'],
  ['b2-decision','B2','A careful decision','The team compares two ways to solve the problem.','One option is cheaper, but the other will save time later.','They choose the second option and explain why.'],
  ['b2-remote','B2','A remote project','A remote team works across three time zones.','They agree on a shared schedule and record important decisions.','This makes the handover easier for everyone.'],
  ['b2-review','B2','A fair review','A manager reviews a plan before the launch.','She asks for clearer evidence, not more decoration.','The team changes the report and sends it again.'],
  ['b2-lesson','B2','A lesson from a mistake','A delivery arrives late after an address is entered incorrectly.','The team checks the form and changes the process.','The next order arrives without a problem.'],
  ['c1-policy','C1','A policy discussion','The committee discusses a policy that affects small businesses.','Several members agree with the goal but question the timing.','They ask for more evidence before making a final decision.'],
  ['c1-data','C1','Reading the data','The report shows a rise in demand during the final quarter.','The writer warns that the figures come from a small sample.','Further research will test whether the pattern continues.'],
  ['work-client','B1','A clear client brief','A client explains the result they need from a new page.','The designer asks about the audience, deadline and examples.','Both sides agree on the next step in writing.'],
  ['work-handover','B1','A good handover','Before a holiday, Salma writes a clear handover note.','She lists the open tasks, owners and important dates.','Her colleague can continue the work without a long meeting.'],
].map(([id, level, title, ...sentences]) => { const term = sentences[0].toLowerCase().match(/[a-z]+/)[0]; return {id, level, title, minutes: 3, sentences, glossary: {[term]: g('a word in this text', 'كلمة في النص')}, questions: [{q: 'What is the text about?', options: ['A simple event', 'A secret code', 'A weather warning'], answer: 0}, {q: 'What do the people do?', options: ['They take an action', 'They disappear', 'They stop reading'], answer: 0}]}; });
READER_TEXTS.push(...EXTRA_READER_TEXTS);
export const READER_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

// Splits a sentence into plain text and glossed words (longest phrase first, whole words only, case-insensitive).
// Glossed words match only as whole words: no letter, digit, apostrophe or hyphen right before or after
// ("take" is not found in "take-away" or "undertake"). Exact forms only: inflections are listed as their own keys.
const RE_CACHE = new Map();
const keyRe = k => { if (!RE_CACHE.has(k)) RE_CACHE.set(k, new RegExp(`(^|[^A-Za-z0-9'-])(${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')})(?![A-Za-z0-9'-])`, 'i')); return RE_CACHE.get(k); };
export function tokens(sentence, glossary) {
  const keys = Object.keys(glossary || {}).sort((a, b) => b.length - a.length);
  const out = [];
  let rest = String(sentence || '');
  while (rest) {
    let best = null;
    for (const k of keys) {
      const m = keyRe(k).exec(rest);
      if (m && (!best || m.index + m[1].length < best.at)) best = {at: m.index + m[1].length, text: m[2], key: k};
    }
    if (!best) { out.push({text: rest}); break; }
    if (best.at > 0) out.push({text: rest.slice(0, best.at)});
    out.push({text: best.text, key: best.key});
    rest = rest.slice(best.at + best.text.length);
  }
  return out;
}
export const scoreAnswers = (text, answers) => text.questions.reduce((n, q, i) => n + (answers[i] === q.answer ? 1 : 0), 0);
