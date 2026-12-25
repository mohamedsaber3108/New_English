// The sets of practice content the team can edit (contentset.js), with the fields the editor shows for each.
import {DAILY_MISSIONS, WEEKLY_GOALS, REAL_LIFE} from '../content/missions.js';
import {SEASONS} from '../content/seasons.js';
import {ALL_ITEMS, validateErrorItem, TYPES} from '../errorbank.js';
import {validateMission} from './missions.js';
import {validateSeason, AUDIENCES} from './seasons.js';

const text = (key, label, more = {}) => ({key, label, type: 'text', ...more}), json = (key, label, help) => ({key, label, type: 'json', help});
const level = levels => ({key: 'level', label: 'Level', type: 'select', options: levels}), ar = {dir: 'rtl'};
const str = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const GOALS = ['situation', 'retry', 'voice', 'review', 'error-bank', 'spoken-minutes', 'kinds', 'missions-together'];

export const CONTENT_SETS = {
  missions: {name: 'Daily missions', builtin: DAILY_MISSIONS, validate: validateMission, note: 'The server checks every mission. Kinds of check: voice, situation, listen, write, review, retry.',
    fields: [text('title', 'Title'), text('titleAr', 'Arabic title', ar), text('do', 'What to do'), level(['A1', 'A2', 'B1', 'B2']), {key: 'minutes', label: 'Minutes', type: 'number'}, json('check', 'Check', '{"type": "situation", "id": "cafe-order", "minStars": 2}')],
    blank: {id: 'new-mission', title: '', titleAr: '', do: '', level: 'A2', minutes: 5, check: {type: 'write', minWords: 20, include: []}}},
  weekly: {name: 'Weekly goals', builtin: WEEKLY_GOALS, note: 'The learner picks one of two each week.',
    validate: g => [...(str(g?.title, 120) && str(g?.titleAr, 120) ? [] : ['title and titleAr are needed.']), ...(Number.isInteger(g?.goal?.count) && g.goal.count > 0 && g.goal.count <= 500 && GOALS.includes(g.goal.of) && (g.goal.of !== 'kinds' || Array.isArray(g.goal.kinds)) ? [] : [`goal: count, and of (${GOALS.join(', ')}).`])],
    fields: [text('title', 'Title'), text('titleAr', 'Arabic title', ar), json('goal', 'Goal', '{"count": 10, "of": "voice", "minScore": 75}')], blank: {id: 'new-goal', title: '', titleAr: '', goal: {count: 3, of: 'situation'}}},
  'real-life': {name: 'Real-life tasks', builtin: REAL_LIFE, note: 'One a week. A badge, no XP, because nobody can check it.',
    validate: r => [...['task', 'taskAr', 'question'].filter(k => !str(r?.[k], 200)).map(k => `${k}: text, up to 200 characters.`), ...(['A1', 'A2', 'B1', 'B2'].includes(r?.level) ? [] : ['level: A1 to B2.'])],
    fields: [text('task', 'Task'), text('taskAr', 'Arabic', ar), text('question', 'Question'), level(['A1', 'A2', 'B1', 'B2'])], blank: {id: 'new-task', level: 'A2', task: '', taskAr: '', question: ''}},
  seasons: {name: 'Seasons', builtin: SEASONS, validate: validateSeason, note: 'A season is shown two weeks before its first day. Ramadan 2027 is expected on 8 February: check the day, then set "Shown to learners" to yes.',
    fields: [text('title', 'Title'), text('titleAr', 'Arabic title', ar), text('about', 'About'), text('aboutAr', 'About in Arabic', ar), text('start', 'First day (2027-02-08, or first-sunday for every month)'), {key: 'finish', label: 'Tasks needed for the certificate', type: 'number'}, {key: 'live', label: 'Shown to learners', type: 'bool'}, {key: 'freeWeek', label: 'A free week for finishing', type: 'bool'}, {key: 'audience', label: 'Who', type: 'select', options: AUDIENCES}, json('days', 'Tasks, one for each day', '[{"kind": "speak", "title": "...", "titleAr": "...", "minWords": 15}]')],
    blank: {id: 'new-season', title: '', titleAr: '', about: '', aboutAr: '', start: '2027-06-01', finish: 5, live: false, freeWeek: false, audience: 'all', days: [{kind: 'scene', ref: 'cafe-order', title: 'Order at the café', titleAr: ''}]}},
  errors: {name: 'Mistakes from Arabic', builtin: ALL_ITEMS, validate: validateErrorItem, note: 'Patterns: words with spaces, a|b for either word, # a number, * any word, ^ the start and $ the end of a sentence, ? only in a question. An item without patterns is only in the drill.',
    fields: [text('ar', 'Arabic', ar), text('wrong', 'Wrong'), text('right', 'Right'), level(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']), {key: 'type', label: 'Type', type: 'select', options: TYPES}, json('why', 'Why', '{"en": "...", "ar": "..."}'), json('match', 'Patterns', '["depends|depend of"]')],
    blank: {id: 'new-mistake', level: 'A2', type: 'grammar', ar: '', wrong: '', right: '', why: {en: '', ar: ''}, match: []}},
};
