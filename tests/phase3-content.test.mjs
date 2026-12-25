import {PRONUNCIATION_PROGRAMME} from '../server/content/pronunciation-programme.js';
import {WORK_WRITING} from '../server/content/work-writing.js';
import {PROFESSION_PACKS} from '../server/content/profession-packs.js';

let failures = 0;
const ok = (condition, message) => { if (condition) console.log('  PASS:', message); else { console.error('  FAIL:', message); failures++; } };
const ar = /[\u0600-\u06ff]/;
ok(PRONUNCIATION_PROGRAMME.length === 8, 'pronunciation programme has eight units');
ok(PRONUNCIATION_PROGRAMME.every(x => x.id && x.title && ar.test(x.titleAr) && ar.test(x.whyAr) && x.how && x.pairs.length >= 2 && x.sentences.length === 2), 'every pronunciation unit has Arabic help, pairs and two sentences');
ok(new Set(PRONUNCIATION_PROGRAMME.map(x => x.id)).size === 8, 'pronunciation unit ids are unique');
ok(WORK_WRITING.length === 6 && WORK_WRITING.every(x => x.id && x.situation && x.start && x.check.length >= 3 && x.minWords >= 20), 'six work writing tasks have guided checks');
ok(new Set(WORK_WRITING.map(x => x.id)).size === 6, 'work writing ids are unique');
ok(PROFESSION_PACKS.length === 5 && PROFESSION_PACKS.every(x => x.status === 'draft'), 'five profession packs stay drafts until job review');
const call = PROFESSION_PACKS.find(x => x.id === 'call-centre');
ok(call?.scenes.length === 5 && call.words.length === 20 && call.writing.length === 2 && call.listening && call.endCheck, 'call-centre pack has its required learning parts');
ok(PROFESSION_PACKS.find(x => x.id === 'nursing')?.medicalNotice === 'This teaches language, not medical practice.', 'nursing pack carries the safety notice');
if (failures) process.exit(1);
console.log('phase three content tests passed');
